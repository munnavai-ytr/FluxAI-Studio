'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Download,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Repeat,
  RotateCcw,
} from 'lucide-react';
import { SceneDocument } from '@/lib/sceneSchema';
import type { AspectRatio, GenerationMode } from '@/lib/types';
import { instrumentCodeHtmlForPreview } from '@/services/codeVideoGenerator';
import {
  AnyImageSource,
  createRendererCache,
  ensureRendererFontsLoaded,
  preloadSceneImages,
  renderFrame,
} from '@/src/lib/renderer';
import { useAppStore } from '@/store/useAppStore';
import { ExportModal } from './ExportModal';

interface PreviewPlayerProps {
  projectId?: string;
  generationMode?: GenerationMode;
  sceneDoc?: SceneDocument | null;
  codeHtml?: string | null;
  codeTitle?: string;
  codeAspect?: AspectRatio;
  codeDurationSec?: number;
  currentTime: number;
  onTimeChange: (timeSec: number) => void;
  onExportSaved?: () => void;
  onSwitchToJsonMode?: () => void;
}

function formatTime(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function PreviewPlayer({
  projectId,
  generationMode = 'json',
  sceneDoc,
  codeHtml,
  codeTitle = 'Visual Story',
  codeAspect = '9:16',
  codeDurationSec = 30,
  currentTime,
  onTimeChange,
  onExportSaved,
  onSwitchToJsonMode,
}: PreviewPlayerProps) {
  const isCodeMode = generationMode === 'code';
  const lowEndMode = useAppStore((s) => s.settings.lowEndMode);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const cacheRef = useRef(createRendererCache());
  const imagesRef = useRef<Map<string, AnyImageSource>>(new Map());
  const codeElapsedRef = useRef(0);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isCodePlaying, setIsCodePlaying] = useState(true);
  const [iframeRunKey, setIframeRunKey] = useState(0);
  const [codeElapsedSec, setCodeElapsedSec] = useState(0);
  const [codeRuntimeError, setCodeRuntimeError] = useState<string | null>(null);
  const [loop, setLoop] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [assetsReady, setAssetsReady] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  const timeRef = useRef(currentTime);
  useEffect(() => {
    timeRef.current = currentTime;
  }, [currentTime]);

  const safeCodeDuration = useMemo(
    () => Math.max(4, Math.min(180, Math.round(codeDurationSec || 30))),
    [codeDurationSec]
  );

  const instrumentedCodeHtml = useMemo(() => {
    if (!isCodeMode || !codeHtml) return '';
    return instrumentCodeHtmlForPreview(codeHtml, {
      title: codeTitle,
      durationSec: safeCodeDuration,
    });
  }, [isCodeMode, codeHtml, codeTitle, safeCodeDuration]);

  const totalDuration = useMemo(() => {
    if (isCodeMode) return safeCodeDuration;
    if (!sceneDoc || sceneDoc.scenes.length === 0) return 0.5;
    return Math.max(
      0.5,
      sceneDoc.scenes.reduce((acc, s) => acc + s.duration, 0)
    );
  }, [isCodeMode, safeCodeDuration, sceneDoc]);

  // Load Google fonts & IndexedDB scene images before drawing JSON scenes
  useEffect(() => {
    if (isCodeMode || !sceneDoc) return;
    let active = true;
    Promise.all([
      ensureRendererFontsLoaded(),
      preloadSceneImages(sceneDoc, imagesRef.current),
    ]).then(() => {
      if (active) setAssetsReady(true);
    });
    return () => {
      active = false;
    };
  }, [isCodeMode, sceneDoc]);

  const drawAtTime = useCallback(
    (t: number) => {
      if (isCodeMode || !sceneDoc) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Cap effective pixel density / scale for low-end devices
      const dprCap =
        typeof window !== 'undefined'
          ? Math.min(lowEndMode ? 1 : 2, window.devicePixelRatio || 1)
          : 1;
      const scale = lowEndMode ? 0.65 * dprCap : Math.min(1, 0.85 * dprCap);
      const targetW = Math.max(2, Math.round((sceneDoc.meta.width * scale) / 2) * 2);
      const targetH = Math.max(2, Math.round((sceneDoc.meta.height * scale) / 2) * 2);

      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      renderFrame(ctx, sceneDoc, t, targetW, targetH, {
        images: imagesRef.current,
        cache: cacheRef.current,
        lowEndMode,
      });
    },
    [isCodeMode, sceneDoc, lowEndMode]
  );

  // Instant redraw whenever sceneDoc, currentTime, or assetsReady updates while paused
  useEffect(() => {
    if (isCodeMode || !assetsReady || !sceneDoc) return;
    if (!isPlaying) {
      drawAtTime(currentTime);
    }
  }, [isCodeMode, assetsReady, sceneDoc, isPlaying, currentTime, drawAtTime]);

  // Pause preview automatically when tab is hidden
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        setIsPlaying(false);
        if (isCodeMode) {
          iframeRef.current?.contentWindow?.postMessage(
            { type: 'jexra-control', action: 'pause' },
            '*'
          );
          setIsCodePlaying(false);
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [isCodeMode]);

  // Listen for runtime errors reported by sandboxed Code Mode iframe
  useEffect(() => {
    if (!isCodeMode) return;
    const onMessage = (ev: MessageEvent) => {
      if (ev.source !== iframeRef.current?.contentWindow) return;
      const data = ev.data as { type?: string; message?: string } | undefined;
      if (data?.type === 'jexra-runtime-error') {
        setCodeRuntimeError(data.message || 'Visual motion playback hit an error.');
        setIsCodePlaying(false);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [isCodeMode]);

  // Code Mode elapsed clock ticker
  useEffect(() => {
    if (!isCodeMode || !isCodePlaying || codeRuntimeError || !instrumentedCodeHtml) {
      return;
    }
    let lastTs = performance.now();
    const timer = setInterval(() => {
      if (document.visibilityState === 'hidden') {
        iframeRef.current?.contentWindow?.postMessage(
          { type: 'jexra-control', action: 'pause' },
          '*'
        );
        setIsCodePlaying(false);
        return;
      }
      const now = performance.now();
      const dt = Math.min(0.25, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;
      codeElapsedRef.current += dt;

      if (codeElapsedRef.current >= safeCodeDuration) {
        if (loop) {
          codeElapsedRef.current = codeElapsedRef.current % safeCodeDuration;
        } else {
          codeElapsedRef.current = safeCodeDuration;
          iframeRef.current?.contentWindow?.postMessage(
            { type: 'jexra-control', action: 'pause' },
            '*'
          );
          setIsCodePlaying(false);
        }
      }
      setCodeElapsedSec(codeElapsedRef.current);
    }, 100);

    return () => clearInterval(timer);
  }, [isCodeMode, isCodePlaying, codeRuntimeError, instrumentedCodeHtml, safeCodeDuration, loop]);

  // JSON Mode playback RAF loop driven by renderFrame
  useEffect(() => {
    if (isCodeMode || !isPlaying || !assetsReady || !sceneDoc) return;

    let rafId = 0;
    let lastTs = performance.now();
    let lastRenderTs = 0;
    let localCursor = timeRef.current;
    const minFrameGapMs = lowEndMode ? 1000 / 24 : 0;

    const tick = (now: number) => {
      if (document.visibilityState === 'hidden') {
        setIsPlaying(false);
        return;
      }

      const dt = Math.min(0.1, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;
      localCursor += dt;

      if (localCursor >= totalDuration) {
        if (loop) {
          localCursor = localCursor % totalDuration;
        } else {
          localCursor = totalDuration;
          drawAtTime(localCursor);
          onTimeChange(localCursor);
          setIsPlaying(false);
          return;
        }
      }

      if (now - lastRenderTs >= minFrameGapMs) {
        lastRenderTs = now;
        drawAtTime(localCursor);
        onTimeChange(localCursor);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isCodeMode, isPlaying, assetsReady, sceneDoc, totalDuration, loop, lowEndMode, drawAtTime, onTimeChange]);

  // Sync fullscreen state
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const handleCodeRestart = () => {
    codeElapsedRef.current = 0;
    setCodeElapsedSec(0);
    setCodeRuntimeError(null);
    setIsCodePlaying(true);
    setIframeRunKey((k) => k + 1);
  };

  const togglePlay = () => {
    if (isCodeMode) {
      if (codeRuntimeError || !instrumentedCodeHtml) return;
      if (!isCodePlaying && codeElapsedRef.current >= safeCodeDuration - 0.1) {
        handleCodeRestart();
        return;
      }
      const nextPlaying = !isCodePlaying;
      iframeRef.current?.contentWindow?.postMessage(
        { type: 'jexra-control', action: nextPlaying ? 'play' : 'pause' },
        '*'
      );
      setIsCodePlaying(nextPlaying);
      return;
    }

    if (!isPlaying && currentTime >= totalDuration - 0.05) {
      onTimeChange(0);
    }
    setIsPlaying((p) => !p);
  };

  const handleRestart = () => {
    if (isCodeMode) {
      handleCodeRestart();
      return;
    }
    setIsPlaying(false);
    onTimeChange(0);
  };

  const toggleFullscreen = async () => {
    const el = containerRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await el.requestFullscreen();
      }
    } catch {
      // Ignore fullscreen denial on restricted iOS Safari/iframes
    }
  };

  const resolvedAspect = isCodeMode ? codeAspect : (sceneDoc?.meta.aspect ?? '9:16');

  const canvasAspectClass = useMemo(() => {
    switch (resolvedAspect) {
      case '9:16':
        return 'aspect-[9/16] max-h-[540px]';
      case '16:9':
        return 'aspect-video w-full';
      case '1:1':
        return 'aspect-square max-h-[480px]';
      case '4:5':
        return 'aspect-[4/5] max-h-[520px]';
    }
  }, [resolvedAspect]);

  const iframeFrameClass = useMemo(() => {
    switch (resolvedAspect) {
      case '9:16':
        return 'w-full max-w-[304px] aspect-[9/16] max-h-[540px]';
      case '16:9':
        return 'w-full aspect-video';
      case '1:1':
        return 'w-full max-w-[480px] aspect-square max-h-[480px]';
      case '4:5':
        return 'w-full max-w-[416px] aspect-[4/5] max-h-[520px]';
    }
  }, [resolvedAspect]);

  const activePlaying = isCodeMode ? isCodePlaying : isPlaying;
  const activeTime = isCodeMode ? codeElapsedSec : currentTime;
  const displayTitle = isCodeMode ? codeTitle : (sceneDoc?.meta.title ?? 'Untitled Video');

  return (
    <div
      ref={containerRef}
      className="rounded-[20px] bg-white dark:bg-[#13141a] border border-zinc-200 dark:border-white/[0.08] p-4 sm:p-5 space-y-4 shadow-sm"
    >
      {/* Header row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base sm:text-lg font-display font-semibold text-zinc-900 dark:text-zinc-50 truncate">
            {displayTitle}
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 font-mono tabular-nums">
            {isCodeMode
              ? `${resolvedAspect} · Live Motion · ${safeCodeDuration}s`
              : sceneDoc
                ? `${sceneDoc.meta.aspect} · ${sceneDoc.meta.width}×${sceneDoc.meta.height} · ${sceneDoc.scenes.length} ${sceneDoc.scenes.length === 1 ? 'scene' : 'scenes'}`
                : `${resolvedAspect}`}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setIsPlaying(false);
            if (isCodeMode) {
              iframeRef.current?.contentWindow?.postMessage(
                { type: 'jexra-control', action: 'pause' },
                '*'
              );
              setIsCodePlaying(false);
            }
            setExportOpen(true);
          }}
          className="min-h-[44px] px-4 py-2 rounded-xl jexra-gradient text-zinc-950 text-xs sm:text-sm font-semibold inline-flex items-center gap-2 hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" />
          <span>{isCodeMode ? 'Export Video' : 'Export MP4'}</span>
        </button>
      </div>

      {/* Viewport */}
      <div className="w-full rounded-2xl bg-[#060608] border border-zinc-200 dark:border-white/[0.06] p-2 sm:p-4 flex items-center justify-center overflow-hidden">
        {isCodeMode ? (
          instrumentedCodeHtml && !codeRuntimeError ? (
            <div
              className={`${iframeFrameClass} relative rounded-xl overflow-hidden shadow-2xl bg-[#09090b] mx-auto`}
            >
              <iframe
                ref={iframeRef}
                key={`${iframeRunKey}:${codeHtml?.length ?? 0}`}
                srcDoc={instrumentedCodeHtml}
                sandbox="allow-scripts"
                title={codeTitle || 'Motion Preview'}
                onLoad={() => {
                  codeElapsedRef.current = 0;
                  setCodeElapsedSec(0);
                  setCodeRuntimeError(null);
                  setIsCodePlaying(true);
                }}
                className="w-full h-full border-0 block bg-[#09090b]"
              />
            </div>
          ) : (
            <div
              className={`${iframeFrameClass} rounded-xl border border-white/[0.08] bg-[#0d0e13] p-5 flex flex-col items-center justify-center text-center gap-3 mx-auto`}
            >
              <AlertCircle className="w-6 h-6 text-[#F5C451]" />
              <p className="text-xs sm:text-sm text-zinc-300 max-w-xs leading-relaxed">
                {codeRuntimeError
                  ? 'This live motion preview could not finish playing smoothly.'
                  : 'No visual motion preview is loaded yet.'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {instrumentedCodeHtml && (
                  <button
                    type="button"
                    onClick={handleCodeRestart}
                    className="min-h-[40px] px-3.5 rounded-xl jexra-gradient text-zinc-950 text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reload Preview</span>
                  </button>
                )}
                {onSwitchToJsonMode && (
                  <button
                    type="button"
                    onClick={onSwitchToJsonMode}
                    className="min-h-[40px] px-3.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-zinc-100 text-xs font-medium transition-colors"
                  >
                    Switch to JSON Mode
                  </button>
                )}
              </div>
            </div>
          )
        ) : sceneDoc ? (
          <canvas
            ref={canvasRef}
            onClick={togglePlay}
            className={`${canvasAspectClass} w-auto max-w-full rounded-xl shadow-2xl cursor-pointer bg-[#09090b]`}
          />
        ) : (
          <div className="py-12 px-4 text-center text-xs text-zinc-400">
            No scenes ready to preview yet.
          </div>
        )}
      </div>

      {/* Scrubber / Progress */}
      <div className="space-y-2">
        {isCodeMode ? (
          <div
            aria-label="Playback progress"
            className="w-full h-2 rounded-lg bg-zinc-200 dark:bg-white/[0.1] overflow-hidden"
          >
            <div
              className="h-full jexra-gradient transition-[width] duration-100"
              style={{
                width: `${Math.min(100, Math.max(0, (activeTime / totalDuration) * 100))}%`,
              }}
            />
          </div>
        ) : (
          <input
            type="range"
            min={0}
            max={totalDuration}
            step={0.033}
            aria-label="Timeline scrubber"
            value={Math.min(currentTime, totalDuration)}
            onChange={(e) => {
              setIsPlaying(false);
              onTimeChange(Number(e.target.value));
            }}
            className="w-full h-2 rounded-lg appearance-none bg-zinc-200 dark:bg-white/[0.1] accent-[#F5C451] cursor-pointer"
          />
        )}

        {/* Controls */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={togglePlay}
              aria-label={activePlaying ? 'Pause preview' : 'Play preview'}
              className="min-h-[44px] min-w-[44px] px-3.5 rounded-xl jexra-gradient text-zinc-950 font-semibold text-xs inline-flex items-center justify-center gap-1.5 hover:opacity-90 transition-opacity"
            >
              {activePlaying ? (
                <Pause className="w-4 h-4 fill-zinc-950" />
              ) : (
                <Play className="w-4 h-4 fill-zinc-950" />
              )}
              <span>{activePlaying ? 'Pause' : 'Play'}</span>
            </button>

            <button
              type="button"
              onClick={handleRestart}
              aria-label="Restart from beginning"
              className="min-h-[44px] min-w-[44px] rounded-xl bg-zinc-100 dark:bg-white/[0.06] hover:bg-zinc-200 dark:hover:bg-white/[0.1] text-zinc-700 dark:text-zinc-200 flex items-center justify-center transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
            </button>

            <span className="ml-1 text-xs font-mono tabular-nums text-zinc-600 dark:text-zinc-300 whitespace-nowrap">
              {formatTime(activeTime)} / {formatTime(totalDuration)}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setLoop((l) => !l)}
              aria-label={loop ? 'Disable loop' : 'Enable loop'}
              aria-pressed={loop}
              className={`min-h-[44px] min-w-[44px] px-3 rounded-xl text-xs font-medium inline-flex items-center justify-center gap-1.5 border transition-colors ${
                loop
                  ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 border-zinc-900 dark:border-white'
                  : 'bg-zinc-100 dark:bg-white/[0.05] text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-white/[0.08]'
              }`}
            >
              <Repeat className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Loop</span>
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              className="min-h-[44px] min-w-[44px] rounded-xl bg-zinc-100 dark:bg-white/[0.06] hover:bg-zinc-200 dark:hover:bg-white/[0.1] text-zinc-700 dark:text-zinc-200 flex items-center justify-center transition-colors"
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>
      </div>

      <ExportModal
        open={exportOpen}
        projectId={projectId}
        generationMode={generationMode}
        sceneDoc={sceneDoc}
        codeHtml={codeHtml}
        codeTitle={codeTitle}
        codeAspect={codeAspect}
        codeDurationSec={safeCodeDuration}
        onClose={() => setExportOpen(false)}
        onExportSaved={() => onExportSaved?.()}
        onSwitchToJsonMode={() => {
          setExportOpen(false);
          onSwitchToJsonMode?.();
        }}
      />
    </div>
  );
}
