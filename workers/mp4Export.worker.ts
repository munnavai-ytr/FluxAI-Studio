/// <reference lib="webworker" />

import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import type { SceneDocument } from '@/lib/sceneSchema';
import type { ExportPhase } from '@/lib/types';
import {
  AnyImageSource,
  createRendererCache,
  RENDERER_FONTS_CSS_URL,
  renderFrame,
  WORKER_FONT_CACHE_NAME,
} from '@/src/lib/renderer';

export interface WorkerStartMessage {
  type: 'start';
  sceneDoc: SceneDocument;
  width: number;
  height: number;
  fps: number;
  lowEndMode: boolean;
  codecConfig: VideoEncoderConfig;
  imageEntries: { id: string; bitmap: ImageBitmap }[];
}

export interface WorkerCancelMessage {
  type: 'cancel';
}

export type WorkerInboundMessage = WorkerStartMessage | WorkerCancelMessage;

export type WorkerOutboundMessage =
  | {
      type: 'progress';
      currentFrame: number;
      totalFrames: number;
      etaSec: number;
    }
  | {
      type: 'done';
      buffer: ArrayBuffer;
    }
  | {
      type: 'cancelled';
    }
  | {
      type: 'error';
      phase: ExportPhase;
      frameIndex: number;
      errorName: string;
      message: string;
    }
  | {
      type: 'warning';
      code: 'font-load-failed';
      title: string;
      message: string;
      failedFamilies: string[];
    };

class WorkerPhaseError extends Error {
  phase: ExportPhase;
  frameIndex: number;
  errorName: string;

  constructor(phase: ExportPhase, frameIndex: number, errorName: string, message: string) {
    super(message);
    this.name = errorName;
    this.phase = phase;
    this.frameIndex = frameIndex;
    this.errorName = errorName;
  }
}

function toWorkerPhaseError(
  phase: ExportPhase,
  frameIndex: number,
  err: unknown
): WorkerPhaseError {
  if (err instanceof WorkerPhaseError) return err;
  if (err instanceof Error) {
    return new WorkerPhaseError(phase, frameIndex, err.name || 'Error', err.message || String(err));
  }
  return new WorkerPhaseError(phase, frameIndex, 'Error', String(err || 'Unknown worker error'));
}

let cancelled = false;
let activeReject: ((err: Error) => void) | null = null;

interface WorkerFontLoadResult {
  loadedFamilies: Set<string>;
  failedFamilies: string[];
  errorMessage?: string;
}

function collectRequiredFontFamilies(sceneDoc: SceneDocument): Set<string> {
  const required = new Set<string>(['Inter']);
  if (sceneDoc.meta.fontFamily) {
    required.add(sceneDoc.meta.fontFamily.trim());
  }

  let hasBengali = false;
  let hasDevanagari = false;
  let hasArabic = false;

  for (const scene of sceneDoc.scenes) {
    const checkText = (txt?: string) => {
      if (!txt) return;
      if (/[\u0980-\u09FF]/.test(txt)) hasBengali = true;
      if (/[\u0900-\u097F]/.test(txt)) hasDevanagari = true;
      if (/[\u0600-\u06FF]/.test(txt)) hasArabic = true;
    };
    for (const layer of scene.layers) {
      if (layer.fontFamily) required.add(layer.fontFamily.trim());
      checkText(layer.text);
      if (layer.runs) {
        for (const run of layer.runs) checkText(run.text);
      }
    }
  }

  if (hasBengali || sceneDoc.meta.language === 'bn') {
    required.add('Noto Sans Bengali');
    required.add('Hind Siliguri');
  }
  if (hasDevanagari || sceneDoc.meta.language === 'hi') {
    required.add('Noto Sans Devanagari');
  }
  if (hasArabic || sceneDoc.meta.language === 'ar') {
    required.add('Noto Naskh Arabic');
  }

  return required;
}

async function fetchWithRetry(
  url: string,
  firstTimeoutMs = 8000,
  retryTimeoutMs = 15000
): Promise<Response> {
  const attemptFetch = async (timeoutMs: number): Promise<Response> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText}`.trim());
      }
      return res;
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    return await attemptFetch(firstTimeoutMs);
  } catch (firstErr) {
    console.warn(
      `[JEXRA Export Worker] Font fetch attempt 1 failed for ${url}; retrying with ${retryTimeoutMs}ms timeout:`,
      firstErr
    );
    return await attemptFetch(retryTimeoutMs);
  }
}

async function tryLoadWorkerFonts(sceneDoc: SceneDocument): Promise<WorkerFontLoadResult> {
  const fontSet = (self as unknown as { fonts?: FontFaceSet }).fonts;
  if (!fontSet || typeof FontFace === 'undefined') {
    return {
      loadedFamilies: new Set<string>(),
      failedFamilies: ['FontFace API unavailable'],
      errorMessage: 'Web Worker FontFace API is unavailable in this browser.',
    };
  }

  const requiredFamilies = collectRequiredFontFamilies(sceneDoc);
  const loadedFamilies = new Set<string>();
  const failedFamilySet = new Set<string>();

  let cache: Cache | null = null;
  if (typeof caches !== 'undefined') {
    try {
      cache = await caches.open(WORKER_FONT_CACHE_NAME);
    } catch (err) {
      console.warn('[JEXRA Export Worker] Could not open font CacheStorage:', err);
    }
  }

  const cssUrl = RENDERER_FONTS_CSS_URL;
  let css = '';

  try {
    const cachedCss = cache ? await cache.match(cssUrl) : undefined;
    if (cachedCss && cachedCss.ok) {
      css = await cachedCss.text();
    } else {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        throw new Error('Browser is offline and font stylesheet is not yet cached.');
      }
      const res = await fetchWithRetry(cssUrl, 8000, 15000);
      css = await res.clone().text();
      if (cache) {
        await cache.put(cssUrl, res).catch((putErr) => {
          console.warn('[JEXRA Export Worker] Failed to cache font CSS:', putErr);
        });
      }
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[JEXRA Export Worker] Failed to load Google Fonts CSS after retry:', err);
    return {
      loadedFamilies,
      failedFamilies: Array.from(requiredFamilies),
      errorMessage: msg,
    };
  }

  const blocks = css.matchAll(/@font-face\s*\{([^}]+)\}/g);
  interface FontFaceTask {
    family: string;
    url: string;
    weight: string;
    style: string;
    unicodeRange?: string;
  }

  const tasks: FontFaceTask[] = [];
  for (const match of blocks) {
    const body = match[1];
    const familyMatch = body.match(/font-family:\s*['"]?([^;'"]+)['"]?/i);
    const weightMatch = body.match(/font-weight:\s*(\d+)/i);
    const styleMatch = body.match(/font-style:\s*([a-z]+)/i);
    const rangeMatch = body.match(/unicode-range:\s*([^;]+)/i);
    const urlMatch = body.match(/url\((https:\/\/[^)]+\.woff2)\)/i);
    if (familyMatch && urlMatch) {
      tasks.push({
        family: familyMatch[1].trim(),
        url: urlMatch[1],
        weight: weightMatch ? weightMatch[1] : '400',
        style: styleMatch ? styleMatch[1] : 'normal',
        unicodeRange: rangeMatch ? rangeMatch[1].trim() : undefined,
      });
    }
    if (tasks.length >= 240) break;
  }

  const batchSize = 16;
  for (let i = 0; i < tasks.length; i += batchSize) {
    const batch = tasks.slice(i, i + batchSize);
    await Promise.all(
      batch.map(async (task) => {
        try {
          let fontBuffer: ArrayBuffer;
          const cachedFont = cache ? await cache.match(task.url) : undefined;
          if (cachedFont && cachedFont.ok) {
            fontBuffer = await cachedFont.arrayBuffer();
          } else {
            if (typeof navigator !== 'undefined' && !navigator.onLine) {
              throw new Error(`Offline with uncached font file (${task.family})`);
            }
            const res = await fetchWithRetry(task.url, 8000, 15000);
            if (cache) {
              await cache.put(task.url, res.clone()).catch(() => undefined);
            }
            fontBuffer = await res.arrayBuffer();
          }

          const ff = new FontFace(task.family, fontBuffer, {
            weight: task.weight,
            style: task.style,
            ...(task.unicodeRange ? { unicodeRange: task.unicodeRange } : {}),
          });
          fontSet.add(ff);
          await ff.load();
          loadedFamilies.add(task.family);
        } catch (err) {
          console.error(
            `[JEXRA Export Worker] FontFace load failed for "${task.family}" (${task.url}):`,
            err
          );
          failedFamilySet.add(task.family);
        }
      })
    );
  }

  if ('ready' in fontSet) {
    await fontSet.ready.catch((err) => {
      console.warn('[JEXRA Export Worker] fontSet.ready rejected:', err);
    });
  }

  const missingRequired = Array.from(requiredFamilies).filter(
    (fam) => !loadedFamilies.has(fam)
  );
  for (const fam of failedFamilySet) {
    if (requiredFamilies.has(fam) && !missingRequired.includes(fam)) {
      missingRequired.push(fam);
    }
  }

  return {
    loadedFamilies,
    failedFamilies: missingRequired,
  };
}

function waitInterruptible(ms: number): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      if (activeReject === onInterrupt) activeReject = null;
      resolve();
    }, ms);
    const onInterrupt = (err: Error) => {
      clearTimeout(timer);
      if (activeReject === onInterrupt) activeReject = null;
      reject(err);
    };
    activeReject = onInterrupt;
  });
}

self.onmessage = async (event: MessageEvent<WorkerInboundMessage>) => {
  const msg = event.data;
  if (msg.type === 'cancel') {
    cancelled = true;
    activeReject?.(new DOMException('Export cancelled', 'AbortError'));
    activeReject = null;
    return;
  }

  if (msg.type !== 'start') return;
  cancelled = false;
  activeReject = null;

  const { sceneDoc, width, height, fps, lowEndMode, codecConfig, imageEntries } = msg;
  const imageMap = new Map<string, AnyImageSource>();
  for (const entry of imageEntries) {
    imageMap.set(entry.id, entry.bitmap);
  }

  let encoder: VideoEncoder | null = null;
  let currentPhase: ExportPhase = 'configure';
  let currentFrameIndex = -1;
  let encoderError: Error | null = null;

  try {
    currentPhase = 'configure';
    const fontReport = await tryLoadWorkerFonts(sceneDoc);
    if (fontReport.failedFamilies.length > 0 || fontReport.errorMessage) {
      const famList = fontReport.failedFamilies.join(', ') || 'Custom fonts';
      const detail = fontReport.errorMessage
        ? ` (${fontReport.errorMessage})`
        : '';
      self.postMessage({
        type: 'warning',
        code: 'font-load-failed',
        title: 'Export fonts could not be fully loaded',
        message: `Could not load ${famList} inside the export worker${detail}. Exported video may fall back to system fonts.`,
        failedFamilies: fontReport.failedFamilies,
      } satisfies WorkerOutboundMessage);
    }

    if (cancelled) {
      self.postMessage({ type: 'cancelled' } satisfies WorkerOutboundMessage);
      return;
    }

    if (typeof OffscreenCanvas === 'undefined') {
      throw new WorkerPhaseError(
        'configure',
        -1,
        'UnsupportedError',
        'OffscreenCanvas is not supported in this browser worker.'
      );
    }
    if (typeof VideoEncoder === 'undefined') {
      throw new WorkerPhaseError(
        'configure',
        -1,
        'UnsupportedError',
        'VideoEncoder is not available in this browser worker.'
      );
    }

    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      throw new WorkerPhaseError(
        'configure',
        -1,
        'CanvasError',
        'Could not acquire 2D context on OffscreenCanvas.'
      );
    }

    const totalDuration = Math.max(
      0.5,
      sceneDoc.scenes.reduce((acc, s) => acc + s.duration, 0)
    );
    const totalFrames = Math.max(1, Math.ceil(totalDuration * fps));
    const frameDurationUs = Math.max(1, Math.round(1_000_000 / fps));
    const keyframeInterval = Math.max(1, Math.round(fps * 2));
    const maxQueueSize = lowEndMode ? 2 : 4;

    const muxer = new Muxer({
      target: new ArrayBufferTarget(),
      video: {
        codec: 'avc',
        width,
        height,
        frameRate: fps,
      },
      fastStart: 'in-memory',
      firstTimestampBehavior: 'offset',
    });

    const failFromCallback = (err: unknown) => {
      const wrapped = toWorkerPhaseError(currentPhase, currentFrameIndex, err);
      if (!encoderError) {
        encoderError = wrapped;
      }
      activeReject?.(wrapped);
      activeReject = null;
    };

    encoder = new VideoEncoder({
      output: (chunk, meta) => {
        try {
          muxer.addVideoChunk(chunk, meta);
        } catch (err) {
          failFromCallback(err);
        }
      },
      error: (err) => {
        failFromCallback(err);
      },
    });

    try {
      encoder.configure(codecConfig);
    } catch (err) {
      throw toWorkerPhaseError('configure', -1, err);
    }

    if (encoderError) {
      throw encoderError;
    }

    currentPhase = 'encode';
    const cache = createRendererCache();
    const startMs = performance.now();
    let lastProgressReportMs = 0;

    for (let i = 0; i < totalFrames; i++) {
      currentFrameIndex = i;

      if (cancelled) {
        self.postMessage({ type: 'cancelled' } satisfies WorkerOutboundMessage);
        return;
      }

      if (encoderError) {
        throw encoderError;
      }

      // Respect VideoEncoder backpressure (tighter queue threshold in low-end mode)
      while (encoder.encodeQueueSize >= maxQueueSize) {
        if (cancelled) {
          self.postMessage({ type: 'cancelled' } satisfies WorkerOutboundMessage);
          return;
        }
        if (encoderError) {
          throw encoderError;
        }
        await waitInterruptible(4);
      }

      if (cancelled) {
        self.postMessage({ type: 'cancelled' } satisfies WorkerOutboundMessage);
        return;
      }
      if (encoderError) {
        throw encoderError;
      }

      const timeSec = i / fps;
      renderFrame(ctx, sceneDoc, timeSec, width, height, {
        images: imageMap,
        cache,
        lowEndMode,
      });

      const timestampUs = Math.trunc((i * 1_000_000) / fps);
      const isKeyFrame = i % keyframeInterval === 0;
      const frame = new VideoFrame(canvas, {
        timestamp: timestampUs,
        duration: frameDurationUs,
      });

      try {
        encoder.encode(frame, { keyFrame: isKeyFrame });
      } finally {
        try {
          frame.close();
        } catch {
          // Ignore frame close errors
        }
      }

      if (encoderError) {
        throw encoderError;
      }

      const now = performance.now();
      if (now - lastProgressReportMs >= 60 || i === totalFrames - 1) {
        lastProgressReportMs = now;
        const elapsedSec = (now - startMs) / 1000;
        const framesDone = i + 1;
        const rate = framesDone / Math.max(0.05, elapsedSec);
        const remainingFrames = totalFrames - framesDone;
        const etaSec = remainingFrames > 0 ? Math.max(0, remainingFrames / rate) : 0;

        self.postMessage({
          type: 'progress',
          currentFrame: framesDone,
          totalFrames,
          etaSec,
        } satisfies WorkerOutboundMessage);
      }
    }

    currentPhase = 'flush';
    currentFrameIndex = totalFrames - 1;

    if (cancelled) {
      self.postMessage({ type: 'cancelled' } satisfies WorkerOutboundMessage);
      return;
    }
    if (encoderError) {
      throw encoderError;
    }

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const flushTimer = setTimeout(() => {
        if (settled) return;
        settled = true;
        if (activeReject === onInterrupt) activeReject = null;
        reject(
          new WorkerPhaseError(
            'flush',
            currentFrameIndex,
            'TimeoutError',
            'VideoEncoder.flush() timed out after 30 seconds.'
          )
        );
      }, 30_000);

      const onInterrupt = (err: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(flushTimer);
        if (activeReject === onInterrupt) activeReject = null;
        reject(err);
      };
      activeReject = onInterrupt;

      encoder!
        .flush()
        .then(() => {
          if (settled) return;
          settled = true;
          clearTimeout(flushTimer);
          if (activeReject === onInterrupt) activeReject = null;
          resolve();
        })
        .catch((err) => {
          if (settled) return;
          settled = true;
          clearTimeout(flushTimer);
          if (activeReject === onInterrupt) activeReject = null;
          reject(toWorkerPhaseError('flush', currentFrameIndex, err));
        });
    });

    if (cancelled) {
      self.postMessage({ type: 'cancelled' } satisfies WorkerOutboundMessage);
      return;
    }
    if (encoderError) {
      throw encoderError;
    }

    try {
      encoder.close();
    } catch {
      // Ignore close error after flush
    }
    encoder = null;

    let buffer: ArrayBuffer;
    try {
      currentPhase = 'finalize';
      muxer.finalize();
      buffer = muxer.target.buffer;
    } catch (err) {
      throw toWorkerPhaseError('finalize', currentFrameIndex, err);
    }

    try {
      currentPhase = 'transfer';
      self.postMessage(
        { type: 'done', buffer } satisfies WorkerOutboundMessage,
        [buffer]
      );
    } catch (err) {
      throw toWorkerPhaseError('transfer', currentFrameIndex, err);
    }
  } catch (err) {
    if (cancelled || (err instanceof DOMException && err.name === 'AbortError')) {
      self.postMessage({ type: 'cancelled' } satisfies WorkerOutboundMessage);
      return;
    }

    const wrapped = toWorkerPhaseError(currentPhase, currentFrameIndex, err);
    self.postMessage({
      type: 'error',
      phase: wrapped.phase,
      frameIndex: wrapped.frameIndex,
      errorName: wrapped.errorName,
      message: wrapped.message,
    } satisfies WorkerOutboundMessage);
  } finally {
    activeReject = null;
    if (encoder) {
      try {
        encoder.close();
      } catch {
        // Ignore cleanup error
      }
      encoder = null;
    }
    for (const entry of imageEntries) {
      try {
        entry.bitmap.close();
      } catch {
        // Ignore bitmap cleanup error
      }
    }
  }
};
