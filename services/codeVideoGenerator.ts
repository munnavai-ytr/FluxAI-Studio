import { callGemini } from './gemini';
import { analyzeInput, detectLanguageCode, GenerateDirectorInput, GenerationProgress } from './director';
import { AspectRatio } from '@/lib/types';

export interface GenerateCodeVideoResult {
  html: string;
  title: string;
  durationSec: number;
  modelUsed: string;
  usedFallback: boolean;
}

function escapeHtmlAttr(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function stripCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:html|htm)?\s*([\s\S]*?)\s*```/i);
  if (fenced && fenced[1]) {
    return fenced[1].trim();
  }
  return trimmed.replace(/^```(?:html|htm)?/i, '').replace(/```$/i, '').trim();
}

export function sanitizeAndExtractCodeHtml(rawOutput: string): string | null {
  const cleaned = stripCodeFences(rawOutput);
  if (!cleaned) return null;

  let html = cleaned;
  const doctypeIdx = html.search(/<!doctype\s+html/i);
  const htmlOpenIdx = html.search(/<html\b/i);

  if (doctypeIdx !== -1) {
    html = html.slice(doctypeIdx);
  } else if (htmlOpenIdx !== -1) {
    html = `<!DOCTYPE html>\n${html.slice(htmlOpenIdx)}`;
  } else if (/<(canvas|div|svg|section|main|style|script)\b/i.test(html)) {
    html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<style>html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:#09090b;}</style>
</head>
<body>
${html}
</body>
</html>`;
  } else {
    return null;
  }

  const htmlCloseIdx = html.toLowerCase().lastIndexOf('</html>');
  if (htmlCloseIdx !== -1) {
    html = html.slice(0, htmlCloseIdx + 7);
  }

  // Ensure any script tag is properly closed (reject truncated output)
  const openScripts = (html.match(/<script\b/gi) || []).length;
  const closeScripts = (html.match(/<\/script>/gi) || []).length;
  if (openScripts > 0 && openScripts !== closeScripts) {
    return null;
  }

  // Strip potentially unsafe external script references, embedded frames, or redirects
  html = html
    .replace(/<script\b[^>]*\bsrc\s*=[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<(iframe|object|embed|applet)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<(iframe|object|embed|applet)\b[^>]*\/?>/gi, '')
    .replace(/<meta\b[^>]*http-equiv\s*=\s*['"]?refresh['"]?[^>]*>/gi, '')
    .replace(/\b(window\.top|top\.location|parent\.location|window\.open)\b/g, 'void(0)');

  const hasVisualElement =
    /<canvas\b/i.test(html) ||
    /<svg\b/i.test(html) ||
    (/<body\b/i.test(html) && (/<style\b/i.test(html) || /<script\b/i.test(html)));

  if (!hasVisualElement || html.length < 180) {
    return null;
  }

  return html;
}

export function buildFallbackCodeHtml(params: {
  title: string;
  sourceText: string;
  styleDirection?: string;
  aspect: AspectRatio;
  durationSec: number;
}): string {
  const cleanTitle = (params.title || 'Visual Story').trim().slice(0, 64);
  const rawLines = params.sourceText
    .split(/[.!?।؟\n]+/)
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter((s) => s.length >= 4);

  const beats =
    rawLines.length > 0
      ? rawLines.slice(0, 5).map((line) => line.slice(0, 120))
      : ['Every big idea starts with one clear story.', 'Crafted cleanly inside JEXRA Studio.'];

  const isInvestigative = /investigat|case|dossier|file|mystery|crime|secret|stamp/i.test(
    `${params.sourceText} ${params.styleDirection ?? ''}`
  );
  const isMap = /map|route|journey|travel|war|history|empire|trade|flight/i.test(
    `${params.sourceText} ${params.styleDirection ?? ''}`
  );

  const payload = JSON.stringify({
    title: cleanTitle,
    beats,
    durationSec: Math.max(8, Math.min(180, Math.round(params.durationSec || 25))),
    mode: isInvestigative ? 'dossier' : isMap ? 'route' : 'editorial',
  }).replace(/</g, '\\u003c');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escapeHtmlAttr(cleanTitle)}</title>
<style>
  html, body {
    margin: 0;
    padding: 0;
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: #09090b;
    font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  }
  canvas {
    display: block;
    width: 100%;
    height: 100%;
  }
</style>
</head>
<body>
<canvas id="stage"></canvas>
<script>
(function() {
  const DATA = ${payload};
  const canvas = document.getElementById('stage');
  const ctx = canvas.getContext('2d');
  const start = performance.now();

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(2, Math.floor(window.innerWidth * dpr));
    const h = Math.max(2, Math.floor(window.innerHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  }
  window.addEventListener('resize', resize);
  resize();

  function easeOut(t) {
    const x = Math.max(0, Math.min(1, t));
    return 1 - Math.pow(1 - x, 3);
  }

  function wrapLines(text, maxW, fontPx, weight) {
    ctx.font = weight + ' ' + fontPx + 'px system-ui, -apple-system, sans-serif';
    const words = String(text || '').split(/\\s+/);
    const lines = [];
    let cur = '';
    for (let i = 0; i < words.length; i++) {
      const next = cur ? cur + ' ' + words[i] : words[i];
      if (ctx.measureText(next).width <= maxW || !cur) {
        cur = next;
      } else {
        lines.push(cur);
        cur = words[i];
      }
    }
    if (cur) lines.push(cur);
    return lines;
  }

  function frame(now) {
    resize();
    const w = canvas.width;
    const h = canvas.height;
    const shortSide = Math.min(w, h);
    const elapsed = ((now - start) / 1000) % DATA.durationSec;
    const progress = elapsed / DATA.durationSec;
    const beatCount = DATA.beats.length;
    const beatDur = DATA.durationSec / beatCount;
    const beatIdx = Math.min(beatCount - 1, Math.floor(elapsed / beatDur));
    const beatT = (elapsed - beatIdx * beatDur) / beatDur;
    const enter = easeOut(Math.min(1, beatT * 3.2));

    // Background gradient
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#09090b');
    bg.addColorStop(1, '#141720');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle animated grid
    ctx.strokeStyle = 'rgba(255,255,255,0.04)';
    ctx.lineWidth = 1;
    const step = Math.max(24, Math.round(shortSide * 0.065));
    const shift = (elapsed * 12) % step;
    for (let x = shift; x < w; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = shift; y < h; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Ambient accent glow
    const glow = ctx.createRadialGradient(
      w * (0.3 + 0.4 * Math.sin(progress * Math.PI * 2)),
      h * 0.35,
      shortSide * 0.04,
      w * 0.5,
      h * 0.45,
      shortSide * 0.72
    );
    glow.addColorStop(0, 'rgba(245, 196, 81, 0.16)');
    glow.addColorStop(1, 'rgba(245, 196, 81, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    const pad = w * 0.1;
    // Chapter header
    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = '#F5C451';
    const labelPx = Math.max(12, Math.round(shortSide * 0.032));
    ctx.font = '700 ' + labelPx + 'px system-ui, -apple-system, sans-serif';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    const tag = (DATA.mode === 'dossier' ? 'CASE FILE · ' : DATA.mode === 'route' ? 'DISPATCH · ' : 'CHAPTER ') + '0' + (beatIdx + 1);
    ctx.fillText(tag, pad, h * 0.12);

    ctx.fillStyle = 'rgba(244,244,245,0.65)';
    ctx.fillText(DATA.title.toUpperCase(), pad, h * 0.12 + labelPx * 1.6);
    ctx.restore();

    // Decorative route / timeline dots
    const dotY = h * 0.25;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = Math.max(2, shortSide * 0.004);
    ctx.beginPath();
    ctx.moveTo(pad, dotY);
    ctx.lineTo(w - pad, dotY);
    ctx.stroke();
    for (let i = 0; i < beatCount; i++) {
      const bx = pad + ((w - pad * 2) * (beatCount === 1 ? 0.5 : i / (beatCount - 1)));
      const active = i <= beatIdx;
      ctx.beginPath();
      ctx.arc(bx, dotY, i === beatIdx ? shortSide * 0.015 : shortSide * 0.009, 0, Math.PI * 2);
      ctx.fillStyle = active ? '#F5C451' : 'rgba(255,255,255,0.2)';
      ctx.fill();
    }
    ctx.restore();

    // Main animated beat text
    const maxTextW = w - pad * 2;
    const textPx = Math.max(20, Math.round(shortSide * 0.068));
    const lines = wrapLines(DATA.beats[beatIdx], maxTextW, textPx, '700');
    const lineH = textPx * 1.28;
    const blockTop = h * 0.48 - (lines.length * lineH) / 2 + (1 - enter) * (shortSide * 0.05);

    ctx.save();
    ctx.globalAlpha = enter;
    ctx.fillStyle = '#F8FAFC';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.font = '700 ' + textPx + 'px system-ui, -apple-system, sans-serif';
    for (let li = 0; li < lines.length; li++) {
      ctx.fillText(lines[li], pad, blockTop + li * lineH);
    }
    ctx.restore();

    // Stamp on last beat or dossier mode
    if (DATA.mode === 'dossier' && beatIdx === beatCount - 1) {
      ctx.save();
      ctx.translate(w * 0.72, h * 0.72);
      ctx.rotate(-0.14);
      ctx.globalAlpha = 0.85 * enter;
      ctx.strokeStyle = '#F5C451';
      ctx.lineWidth = Math.max(2, shortSide * 0.006);
      const sw = shortSide * 0.34;
      const sh = shortSide * 0.11;
      ctx.strokeRect(-sw / 2, -sh / 2, sw, sh);
      ctx.fillStyle = '#F5C451';
      ctx.font = '800 ' + Math.round(shortSide * 0.036) + 'px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('VERIFIED', 0, 0);
      ctx.restore();
    }

    // Bottom progress bar
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.fillRect(pad, h * 0.88, w - pad * 2, Math.max(3, shortSide * 0.006));
    ctx.fillStyle = '#F5C451';
    ctx.fillRect(pad, h * 0.88, (w - pad * 2) * progress, Math.max(3, shortSide * 0.006));

    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
})();
</script>
</body>
</html>`;
}

/**
 * Injects deterministic Play/Pause/Clock control, CSS animation pausing,
 * runtime error fallback rendering, and optional Canvas MediaRecorder capture
 * into a self-contained Code Mode HTML document for sandboxed iframe playback.
 */
export function instrumentCodeHtmlForPreview(
  rawHtml: string,
  options?: {
    title?: string;
    durationSec?: number;
    autoRecord?: boolean;
    recordFps?: number;
  }
): string {
  const safeBase = sanitizeAndExtractCodeHtml(rawHtml) ?? buildFallbackCodeHtml({
    title: options?.title || 'Visual Story',
    sourceText: options?.title || 'Visual Story',
    aspect: '9:16',
    durationSec: options?.durationSec ?? 30,
  });

  const recordDurationMs = Math.max(2000, Math.round((options?.durationSec ?? 25) * 1000));
  const recordFps = options?.recordFps ?? 30;
  const autoRecord = Boolean(options?.autoRecord);

  const injectedHead = `<style data-jexra-control="true">
html, body { margin: 0 !important; padding: 0 !important; width: 100% !important; height: 100% !important; overflow: hidden !important; }
html.jexra-paused *, html.jexra-paused *::before, html.jexra-paused *::after {
  animation-play-state: paused !important;
  transition-duration: 0s !important;
}
</style>
<script data-jexra-control="true">
(function() {
  var paused = false;
  var realPerfNow = performance.now.bind(performance);
  var realDateNow = Date.now.bind(Date);
  var realRAF = window.requestAnimationFrame.bind(window);
  var perfOffset = 0;
  var pauseStartedAt = 0;
  var pendingRafs = [];
  var rafCounter = 1;
  var cancelledIds = new Set();

  function getVirtualPerfNow() {
    return paused ? (pauseStartedAt - perfOffset) : (realPerfNow() - perfOffset);
  }

  try {
    Object.defineProperty(performance, 'now', {
      configurable: true,
      value: function() { return getVirtualPerfNow(); }
    });
  } catch (e) {}

  Date.now = function() {
    var delta = paused ? (pauseStartedAt - perfOffset) : (realPerfNow() - perfOffset);
    return Math.round(realDateNow() - (realPerfNow() - delta));
  };

  window.requestAnimationFrame = function(cb) {
    var id = rafCounter++;
    if (paused) {
      pendingRafs.push({ id: id, cb: cb });
      return id;
    }
    realRAF(function() {
      if (cancelledIds.has(id)) return;
      if (paused) {
        pendingRafs.push({ id: id, cb: cb });
        return;
      }
      cb(getVirtualPerfNow());
    });
    return id;
  };

  window.cancelAnimationFrame = function(id) {
    cancelledIds.add(id);
  };

  function setPaused(nextPaused) {
    if (nextPaused === paused) return;
    if (nextPaused) {
      paused = true;
      pauseStartedAt = realPerfNow();
      document.documentElement.classList.add('jexra-paused');
    } else {
      perfOffset += (realPerfNow() - pauseStartedAt);
      paused = false;
      document.documentElement.classList.remove('jexra-paused');
      var queue = pendingRafs.splice(0, pendingRafs.length);
      for (var i = 0; i < queue.length; i++) {
        (function(item) {
          realRAF(function() {
            if (!cancelledIds.has(item.id) && !paused) {
              item.cb(getVirtualPerfNow());
            }
          });
        })(queue[i]);
      }
    }
  }

  window.addEventListener('message', function(ev) {
    var data = ev && ev.data;
    if (!data || data.type !== 'jexra-control') return;
    if (data.action === 'pause') setPaused(true);
    if (data.action === 'play') setPaused(false);
  });

  var reportedError = false;
  function handleRuntimeFailure(errMsg) {
    if (reportedError) return;
    reportedError = true;
    try {
      window.parent.postMessage({ type: 'jexra-runtime-error', message: String(errMsg || 'Visual scene runtime error') }, '*');
    } catch (e) {}
  }

  window.addEventListener('error', function(e) {
    handleRuntimeFailure(e && e.message ? e.message : 'Animation script error');
  });
  window.addEventListener('unhandledrejection', function(e) {
    var reason = e && e.reason ? (e.reason.message || String(e.reason)) : 'Unhandled rejection';
    handleRuntimeFailure(reason);
  });

  if (${autoRecord ? 'true' : 'false'}) {
    window.addEventListener('load', function() {
      setTimeout(function() {
        try {
          var canvas = document.querySelector('canvas');
          if (!canvas || typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
            window.parent.postMessage({
              type: 'jexra-record-error',
              reason: !canvas ? 'no-canvas' : 'unsupported',
              message: !canvas
                ? 'This live scene uses HTML/CSS layers instead of a recordable canvas.'
                : 'Your browser does not support direct canvas recording here.'
            }, '*');
            return;
          }

          var candidates = [
            'video/mp4;codecs=avc1',
            'video/mp4',
            'video/webm;codecs=vp9',
            'video/webm;codecs=vp8',
            'video/webm'
          ];
          var mimeType = '';
          for (var i = 0; i < candidates.length; i++) {
            if (typeof MediaRecorder.isTypeSupported !== 'function' || MediaRecorder.isTypeSupported(candidates[i])) {
              mimeType = candidates[i];
              break;
            }
          }
          if (!mimeType) {
            window.parent.postMessage({
              type: 'jexra-record-error',
              reason: 'unsupported',
              message: 'No compatible video recorder codec found in this browser.'
            }, '*');
            return;
          }

          var stream = canvas.captureStream(${recordFps});
          var recorder = new MediaRecorder(stream, {
            mimeType: mimeType,
            videoBitsPerSecond: 6000000
          });
          var chunks = [];
          recorder.ondataavailable = function(ev) {
            if (ev.data && ev.data.size > 0) chunks.push(ev.data);
          };
          recorder.onerror = function() {
            window.parent.postMessage({
              type: 'jexra-record-error',
              reason: 'encode-failed',
              message: 'Could not capture the animated canvas stream.'
            }, '*');
          };
          recorder.onstop = function() {
            var blob = new Blob(chunks, { type: mimeType });
            blob.arrayBuffer().then(function(buf) {
              window.parent.postMessage({
                type: 'jexra-record-done',
                mimeType: mimeType,
                buffer: buf
              }, '*', [buf]);
            }).catch(function() {
              window.parent.postMessage({
                type: 'jexra-record-error',
                reason: 'encode-failed',
                message: 'Could not finalize recorded video bytes.'
              }, '*');
            });
          };

          var totalMs = ${recordDurationMs};
          var startedAt = realPerfNow();
          recorder.start(250);
          var tickTimer = setInterval(function() {
            var elapsed = realPerfNow() - startedAt;
            var pct = Math.min(99, Math.round((elapsed / totalMs) * 100));
            window.parent.postMessage({ type: 'jexra-record-progress', percent: pct }, '*');
            if (elapsed >= totalMs) {
              clearInterval(tickTimer);
              if (recorder.state !== 'inactive') recorder.stop();
            }
          }, 200);
        } catch (err) {
          window.parent.postMessage({
            type: 'jexra-record-error',
            reason: 'encode-failed',
            message: err && err.message ? err.message : 'Recording failed'
          }, '*');
        }
      }, 450);
    });
  }
})();
</script>`;

  if (/<head\b[^>]*>/i.test(safeBase)) {
    return safeBase.replace(/<head\b[^>]*>/i, (match) => `${match}\n${injectedHead}`);
  }
  if (/<html\b[^>]*>/i.test(safeBase)) {
    return safeBase.replace(/<html\b[^>]*>/i, (match) => `${match}\n<head>${injectedHead}</head>`);
  }
  return `${injectedHead}\n${safeBase}`;
}

function buildCodeDirectorSystemPrompt(params: {
  aspect: AspectRatio;
  durationSec: number;
  language: string;
  styleDirection?: string;
}): string {
  const customDirection = params.styleDirection?.trim()
    ? `\nUSER CREATIVE & STYLE DIRECTION (must shape palette, typography, motifs, and scene mechanics):\n"${params.styleDirection.trim()}"`
    : '';

  return `WHO YOU ARE & WHY YOU ARE HERE:
You are JEXRA's Lead Creative & Documentary Motion Director.
Your mission is to direct and code a broadcast-quality, self-contained HTML5 animated documentary video that adapts its entire visual language to the user's story and creative direction.

VISUAL STORYTELLING TOOLKIT (adapt dynamically to fit the topic):
- Map routes & animated travel arcs, radar rings, pinned locations, and timeline paths
- Chapter cards, editorial headers, timestamps, and archival textures
- Investigation / case-file boards, highlighted evidence quotes, redacted reveals, and animated stamps ("CONFIRMED", "UNCONFIRMED", "KEY FINDING", "DISPATCH")
- Two-theory split comparisons, pros/cons ledgers, animated bar/stat counters, and kinetic highlight captions
- Rhythmic scene transitions (crossfades, wipes, camera pan/zoom, beat progress bar) synchronized across a ${params.durationSec}-second loopable timeline

TECHNICAL & VISUAL CONSTRAINTS:
1. Output ONLY ONE complete, self-contained HTML5 document starting with <!DOCTYPE html> and ending with </html>. No markdown fences, no commentary outside HTML.
2. Zero external dependencies: NO CDN scripts, NO external images, NO network fetch calls. Use crisp HTML5 <canvas id="stage"> 2D drawing (preferred so the user can also export video cleanly) plus inline CSS.
3. Responsive ${params.aspect} framing: fill 100vw × 100vh cleanly (html,body { margin:0; width:100%; height:100%; overflow:hidden; }), handle window.resize, scale with Math.min(2, window.devicePixelRatio || 1), and keep all typography inside safe 9% outer margins so nothing ever clips on portrait (9:16), square (1:1), or widescreen (16:9).
4. Language: "${params.language}" — write ALL on-screen headlines, captions, stamps, and stats naturally in this language.
5. Smooth 60fps animation driven by performance.now() and requestAnimationFrame across 4 to 7 distinct visual scenes totaling ${params.durationSec}s (looping cleanly at end).${customDirection}`;
}

export async function generateCodeVideoProject(
  input: GenerateDirectorInput
): Promise<GenerateCodeVideoResult> {
  const analysis = analyzeInput(input);
  const resolvedTitle =
    input.title.trim() ||
    analysis.sourceText.split(/[.!?\n]/)[0]?.trim().slice(0, 48) ||
    'Documentary Story';

  input.onProgress?.({
    stage: 'plan',
    message: 'Directing your visual documentary...',
    percent: 15,
  });

  const systemInstruction = buildCodeDirectorSystemPrompt({
    aspect: input.aspect,
    durationSec: analysis.targetSeconds,
    language: analysis.language,
    styleDirection: input.styleDirection,
  });

  const userPrompt = [
    `Title: "${resolvedTitle}"`,
    `Aspect Ratio: ${input.aspect}`,
    `Total Timeline Duration: ${analysis.targetSeconds} seconds`,
    `Language: ${analysis.language}`,
    ...(input.styleDirection?.trim()
      ? [`Creative & Style Direction: ${input.styleDirection.trim()}`]
      : []),
    `Topic / Script:\n${analysis.sourceText}`,
  ].join('\n\n');

  let html: string | null = null;
  let modelUsed = input.model || 'gemini';
  let usedFallback = false;

  try {
    input.onProgress?.({
      stage: 'scenes',
      message: 'Designing animated canvas scenes...',
      percent: 45,
      modelUsed,
    });

    const res = await callGemini(userPrompt, {
      model: input.model,
      systemInstruction,
      temperature: 0.75,
      maxOutputTokens: 8192,
      signal: input.signal,
    });

    modelUsed = res.modelUsed;
    input.onProgress?.({
      stage: 'preview',
      message: 'Preparing live motion preview...',
      percent: 82,
      modelUsed,
    });

    html = sanitizeAndExtractCodeHtml(res.text);

    // One repair retry if output was malformed or truncated
    if (!html) {
      const repairRes = await callGemini(
        `Your previous output was incomplete or not valid self-contained HTML5. Return ONLY a complete <!DOCTYPE html> ... </html> animated HTML5 Canvas visual documentary for "${resolvedTitle}" (${input.aspect}, ${analysis.targetSeconds}s) about:\n${analysis.sourceText.slice(0, 2000)}`,
        {
          model: input.model,
          systemInstruction,
          temperature: 0.5,
          maxOutputTokens: 8192,
          signal: input.signal,
        }
      );
      modelUsed = repairRes.modelUsed;
      html = sanitizeAndExtractCodeHtml(repairRes.text);
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    console.warn('[JEXRA Code Mode] Generation failed, using safe animated fallback:', err);
  }

  if (!html) {
    usedFallback = true;
    html = buildFallbackCodeHtml({
      title: resolvedTitle,
      sourceText: analysis.sourceText,
      styleDirection: input.styleDirection,
      aspect: input.aspect,
      durationSec: analysis.targetSeconds,
    });
    input.onToast?.({
      type: 'warning',
      title: 'Used a built-in animated layout',
      message: 'AI output could not be rendered directly, so a clean visual story was built from your text.',
    });
  }

  input.onProgress?.({
    stage: 'idle',
    message: 'Video ready',
    percent: 100,
    modelUsed,
  });

  return {
    html,
    title: resolvedTitle,
    durationSec: analysis.targetSeconds,
    modelUsed,
    usedFallback,
  };
}

export async function editCodeVideoWithAi(params: {
  currentHtml: string;
  instruction: string;
  title: string;
  aspect: AspectRatio;
  durationSec: number;
  styleDirection?: string;
  model?: string;
  signal?: AbortSignal;
}): Promise<{ html: string; modelUsed: string }> {
  const language = detectLanguageCode(`${params.title} ${params.instruction}`);
  const systemInstruction = buildCodeDirectorSystemPrompt({
    aspect: params.aspect,
    durationSec: params.durationSec,
    language,
    styleDirection: params.styleDirection,
  });

  const editPrompt = `You are updating an existing self-contained HTML5 animated documentary for JEXRA.
Apply ONLY the user's requested change cleanly without breaking layout, responsiveness, or existing scenes.
User Request: "${params.instruction.trim()}"

Current HTML5 document:
${params.currentHtml}

Return ONLY the complete updated <!DOCTYPE html> ... </html> document (no markdown fences, no commentary).`;

  const res = await callGemini(editPrompt, {
    model: params.model,
    systemInstruction,
    temperature: 0.4,
    maxOutputTokens: 8192,
    signal: params.signal,
  });

  const cleaned = sanitizeAndExtractCodeHtml(res.text);
  if (!cleaned) {
    throw new Error('Could not apply that visual edit cleanly. Please try rephrasing your change.');
  }

  return {
    html: cleaned,
    modelUsed: res.modelUsed,
  };
}
