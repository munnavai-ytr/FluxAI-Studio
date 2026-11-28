import { DEFAULT_GEMINI_MODEL } from '@/lib/gemini-models';
import type {
  AspectRatio,
  BoardNode,
  CameraMotion,
  ComparisonCard,
  InputMode,
  MapPoint,
  SceneLayout,
  StyleMode,
  VideoProject,
  VideoScene,
} from '@/types/studio';

function buildGeminiEndpoint(modelId: string): string {
  const safeModel = modelId.trim() || DEFAULT_GEMINI_MODEL;
  return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    safeModel
  )}:generateContent`;
}

const VALID_LAYOUTS: SceneLayout[] = [
  'map-route',
  'chapter-card',
  'comparison-vs',
  'evidence-board',
  'stat-stamp',
  'timeline-flow',
];

const VALID_CAMERAS: CameraMotion[] = [
  'zoom-in',
  'pan-right',
  'pan-left',
  'pulse-focus',
  'drift',
];

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function sanitizeHex(value: unknown, fallback: string): string {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (HEX_COLOR_RE.test(trimmed)) {
      return trimmed;
    }
  }
  return fallback;
}

function sanitizeLayout(value: unknown, index: number): SceneLayout {
  if (typeof value === 'string' && VALID_LAYOUTS.includes(value as SceneLayout)) {
    return value as SceneLayout;
  }
  return VALID_LAYOUTS[index % VALID_LAYOUTS.length];
}

function sanitizeCamera(value: unknown, index: number): CameraMotion {
  if (typeof value === 'string' && VALID_CAMERAS.includes(value as CameraMotion)) {
    return value as CameraMotion;
  }
  return VALID_CAMERAS[index % VALID_CAMERAS.length];
}

function clampCoord(val: unknown, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(0.92, Math.max(0.08, n));
}

function sanitizeMapPoints(raw: unknown): MapPoint[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const pts = raw.slice(0, 6).map((p, idx) => {
    const item = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>;
    return {
      label:
        typeof item.label === 'string' && item.label.trim()
          ? item.label.trim()
          : `Point ${idx + 1}`,
      x: clampCoord(item.x, 0.18 + idx * 0.2),
      y: clampCoord(item.y, 0.35 + (idx % 2 === 0 ? 0.12 : -0.08)),
    };
  });
  return pts.length > 0 ? pts : undefined;
}

function sanitizeComparisonCard(
  raw: unknown,
  fallbackTitle: string
): ComparisonCard | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const item = raw as Record<string, unknown>;
  const rawPoints = Array.isArray(item.points) ? item.points : [];
  const points = rawPoints
    .map((p) => (typeof p === 'string' ? p.trim() : ''))
    .filter(Boolean)
    .slice(0, 4);

  return {
    title:
      typeof item.title === 'string' && item.title.trim()
        ? item.title.trim()
        : fallbackTitle,
    points: points.length > 0 ? points : ['Primary argument summary'],
    badge:
      typeof item.badge === 'string' && item.badge.trim()
        ? item.badge.trim()
        : undefined,
  };
}

function sanitizeNodes(raw: unknown): BoardNode[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const nodes = raw.slice(0, 6).map((n, idx) => {
    const item = (n && typeof n === 'object' ? n : {}) as Record<string, unknown>;
    const defaultPositions = [
      { x: 0.24, y: 0.36 },
      { x: 0.74, y: 0.34 },
      { x: 0.5, y: 0.64 },
      { x: 0.22, y: 0.68 },
      { x: 0.78, y: 0.68 },
    ];
    const fallback = defaultPositions[idx % defaultPositions.length];
    return {
      label:
        typeof item.label === 'string' && item.label.trim()
          ? item.label.trim()
          : `Node ${idx + 1}`,
      role:
        typeof item.role === 'string' && item.role.trim()
          ? item.role.trim()
          : 'Evidence',
      x: clampCoord(item.x, fallback.x),
      y: clampCoord(item.y, fallback.y),
    };
  });
  return nodes.length > 0 ? nodes : undefined;
}

function stripMarkdownFences(raw: string): string {
  let cleaned = raw.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '');
    cleaned = cleaned.replace(/\s*```$/, '');
  }
  return cleaned.trim();
}

export function buildDocumentaryGeneratedCode(params: {
  title: string;
  detectedStyle: string;
  aspectRatio: AspectRatio;
  totalDurationSec: number;
  scenes: VideoScene[];
}): string {
  const dims =
    params.aspectRatio === '9:16'
      ? { width: 720, height: 1280 }
      : params.aspectRatio === '16:9'
        ? { width: 1280, height: 720 }
        : { width: 1080, height: 1080 };

  const serializedScenes = JSON.stringify(params.scenes, null, 2);

  return `// FrameScript Documentary Canvas Renderer
// Title: ${params.title}
// Style: ${params.detectedStyle} (${params.aspectRatio}, ${params.totalDurationSec}s)

const CANVAS_CONFIG = {
  width: ${dims.width},
  height: ${dims.height},
  totalDurationSec: ${params.totalDurationSec},
};

const DOCUMENTARY_SCENES = ${serializedScenes};

export function renderDocumentaryFrame(ctx, timeSec, showCaptions = true) {
  const t = ((timeSec % CANVAS_CONFIG.totalDurationSec) + CANVAS_CONFIG.totalDurationSec) % CANVAS_CONFIG.totalDurationSec;
  const scene = DOCUMENTARY_SCENES.find((s) => t >= s.startSec && t < s.endSec) || DOCUMENTARY_SCENES[0];
  const progress = Math.min(1, Math.max(0, (t - scene.startSec) / Math.max(0.5, scene.endSec - scene.startSec)));

  // 1. Background gradient
  const grad = ctx.createLinearGradient(0, 0, CANVAS_CONFIG.width, CANVAS_CONFIG.height);
  grad.addColorStop(0, scene.bgColors[0]);
  grad.addColorStop(1, scene.bgColors[1]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, CANVAS_CONFIG.width, CANVAS_CONFIG.height);

  // 2. Layout-specific documentary graphic
  if (scene.layout === 'map-route' && scene.mapPoints?.length) {
    ctx.strokeStyle = scene.accentColor;
    ctx.lineWidth = 4;
    ctx.beginPath();
    scene.mapPoints.forEach((pt, i) => {
      const px = pt.x * CANVAS_CONFIG.width;
      const py = pt.y * CANVAS_CONFIG.height;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
  }

  // 3. Chapter / Headline / Stamp / Caption
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 48px Outfit, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(scene.headline, CANVAS_CONFIG.width / 2, CANVAS_CONFIG.height * 0.42);

  if (scene.bigStat) {
    ctx.fillStyle = scene.accentColor;
    ctx.font = '700 84px "JetBrains Mono", monospace';
    ctx.fillText(scene.bigStat, CANVAS_CONFIG.width / 2, CANVAS_CONFIG.height * 0.56);
  }

  if (showCaptions && scene.caption) {
    ctx.fillStyle = 'rgba(11, 13, 18, 0.85)';
    ctx.fillRect(48, CANVAS_CONFIG.height - 130, CANVAS_CONFIG.width - 96, 74);
    ctx.fillStyle = '#F8FAFC';
    ctx.font = '600 24px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(scene.caption, CANVAS_CONFIG.width / 2, CANVAS_CONFIG.height - 86);
  }
}
`;
}

export interface PlannerError {
  message: string;
  code:
    | 'missing_key'
    | 'invalid_key'
    | 'invalid_model'
    | 'quota'
    | 'network'
    | 'parse'
    | 'unknown';
}

function mapHttpError(
  status: number,
  rawMessage: string,
  modelId: string
): PlannerError {
  const lower = rawMessage.toLowerCase();

  if (
    status === 404 ||
    lower.includes('not_found') ||
    lower.includes('is not found') ||
    lower.includes('not supported for generatecontent')
  ) {
    return {
      code: 'invalid_model',
      message: `Model "${modelId}" was not found or is unavailable for your key. Switch to gemini-2.5-flash in Profile or the quick selector. ("${modelId}" মডেলটি পাওয়া যায়নি বা সাপোর্টেড নয় — gemini-2.5-flash বেছে নিন।)`,
    };
  }

  if (
    status === 401 ||
    status === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('permission_denied')
  ) {
    return {
      code: 'invalid_key',
      message:
        'Invalid or expired Gemini API key. Please check your key in Profile. (আপনার Gemini API key টি সঠিক নয় বা মেয়াদ শেষ হয়েছে — Profile থেকে যাচাই করুন।)',
    };
  }

  if (
    status === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit')
  ) {
    return {
      code: 'quota',
      message: `Rate limit or quota reached for "${modelId}". Try switching to gemini-2.5-flash-lite or wait a moment. ("${modelId}" এর API লিমিট শেষ হয়েছে — gemini-2.5-flash-lite ব্যবহার করুন বা কিছুক্ষণ পর চেষ্টা করুন।)`,
    };
  }

  if (status === 400 && lower.includes('model')) {
    return {
      code: 'invalid_model',
      message: `Invalid model ID "${modelId}". Check the custom model name and try again. (মডেল নাম "${modelId}" সঠিক নয়।)`,
    };
  }

  return {
    code: 'unknown',
    message: rawMessage || 'Gemini API request failed. Please try again.',
  };
}

export async function testGeminiRestKey(
  apiKey: string,
  modelId: string = DEFAULT_GEMINI_MODEL
): Promise<{ ok: true; verifiedAt: string; model: string } | { ok: false; error: string }> {
  const trimmedKey = apiKey.trim();
  const cleanModel = modelId.trim() || DEFAULT_GEMINI_MODEL;
  if (!trimmedKey) {
    return { ok: false, error: 'Please enter a Gemini API key first.' };
  }

  try {
    const res = await fetch(
      `${buildGeminiEndpoint(cleanModel)}?key=${encodeURIComponent(trimmedKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: 'Reply with exactly: OK' }] }],
          generationConfig: {
            maxOutputTokens: 16,
            temperature: 0,
          },
        }),
      }
    );

    const payload = (await res.json()) as {
      error?: { message?: string };
    };

    if (!res.ok) {
      const mapped = mapHttpError(res.status, payload.error?.message ?? '', cleanModel);
      return { ok: false, error: mapped.message };
    }

    return { ok: true, verifiedAt: new Date().toISOString(), model: cleanModel };
  } catch {
    return {
      ok: false,
      error:
        'Network error while testing your Gemini API key. Check your internet connection. (নেটওয়ার্ক সমস্যা হয়েছে, সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।)',
    };
  }
}

interface RawSceneInput {
  id?: unknown;
  layout?: unknown;
  chapterLabel?: unknown;
  headline?: unknown;
  subtext?: unknown;
  caption?: unknown;
  mapPoints?: unknown;
  leftCard?: unknown;
  rightCard?: unknown;
  nodes?: unknown;
  bigStat?: unknown;
  stamp?: unknown;
  cameraMotion?: unknown;
  startSec?: unknown;
  endSec?: unknown;
  bgColors?: unknown;
  accentColor?: unknown;
}

interface RawPlanPayload {
  title?: unknown;
  detectedStyle?: unknown;
  styleNotes?: unknown;
  aspectRatio?: unknown;
  totalDurationSec?: unknown;
  scenes?: unknown;
  generatedCode?: unknown;
}

export async function generateVideoPlan(params: {
  apiKey: string;
  model?: string;
  mode: InputMode;
  promptText: string;
  styleMode: StyleMode;
  customStyle: string;
  aspectRatio: AspectRatio;
  templateId?: string;
  templateTitle?: string;
  styleDirection?: string;
}): Promise<VideoProject> {
  const trimmedKey = params.apiKey.trim();
  const cleanModel = params.model?.trim() || DEFAULT_GEMINI_MODEL;

  if (!trimmedKey) {
    const err: PlannerError = {
      code: 'missing_key',
      message:
        'No Gemini API key found. Add your API key in Profile first. (কোনো Gemini API key পাওয়া যায়নি — Profile থেকে key যোগ করুন।)',
    };
    throw err;
  }

  const styleInstruction =
    params.styleMode === 'custom' && params.customStyle.trim()
      ? `FOLLOW USER CUSTOM CREATIVE DIRECTION STRICTLY: "${params.customStyle.trim()}"`
      : params.styleDirection
        ? `AUTO-ADAPT STYLE TO TOPIC (Baseline inspiration: ${params.styleDirection})`
        : 'AUTO-ADAPT STYLE TO TOPIC: Analyze the subject matter (e.g., mystery, war/expedition, finance/tech, historical debate, timeline) and choose the most compelling documentary visual style.';

  const systemPrompt = `You are FrameScript, an elite documentary motion director (like MagnatesMedia, Vox, Lemmino, and Fern).
Return ONLY strict, valid JSON (no markdown fences, no commentary) representing a 6 to 12 scene documentary video plan:
{
  "title": "Compelling 3-7 word documentary title",
  "detectedStyle": "Short style label e.g. Investigative Case-File / Cartographic Expedition / Analytical Expose",
  "styleNotes": "1-2 sentence summary of color palette, pacing, and visual motifs chosen for this topic",
  "aspectRatio": "${params.aspectRatio}",
  "totalDurationSec": number (sum of scenes, typically 28 to 65),
  "scenes": [
    {
      "id": "scene-1",
      "layout": "chapter-card" | "map-route" | "comparison-vs" | "evidence-board" | "stat-stamp" | "timeline-flow",
      "chapterLabel": "Optional short label e.g. CHAPTER 01 or CLOSED FILE",
      "headline": "Sharp documentary headline (max 8 words)",
      "subtext": "Concise context line (max 15 words)",
      "caption": "Spoken narration / synced bottom caption (max 16 words)",
      "mapPoints": [{ "label": "Point Name", "x": 0.2, "y": 0.4 }],
      "leftCard": { "title": "Theory A", "badge": "OFFICIAL", "points": ["Point 1", "Point 2"] },
      "rightCard": { "title": "Theory B", "badge": "ALTERNATE", "points": ["Point 1", "Point 2"] },
      "nodes": [{ "label": "Entity", "role": "Role/Date", "x": 0.3, "y": 0.5 }],
      "bigStat": "Optional bold metric e.g. $18.5M or 25%",
      "stamp": "Optional stamp e.g. CONFIRMED, UNCONFIRMED, KEY TWIST",
      "cameraMotion": "zoom-in" | "pan-right" | "pan-left" | "pulse-focus" | "drift",
      "startSec": 0,
      "endSec": 5,
      "bgColors": ["#0B0D12", "#161B2E"],
      "accentColor": "#6366F1"
    }
  ],
  "generatedCode": "Clean self-contained HTML5 Canvas animation helper code reflecting these documentary scenes"
}

CRITICAL RULES:
1. Generate between 6 and 12 varied documentary scenes! Do NOT repeat the same layout consecutively—mix "chapter-card", "map-route", "comparison-vs", "evidence-board", "stat-stamp", and "timeline-flow" organically where each fits the story beat.
2. Populate layout-specific fields whenever using that layout:
   - "map-route": MUST include 2 to 5 "mapPoints" with normalized x,y in 0.12..0.88.
   - "comparison-vs": MUST include both "leftCard" and "rightCard" with title, optional badge, and 2-3 short points.
   - "evidence-board" & "timeline-flow": MUST include 3 to 5 "nodes" with label, role (or year/date for timeline-flow), and x,y in 0.14..0.86.
   - "stat-stamp": MUST include "bigStat" and optionally "stamp".
3. Contiguous timing: scene[0].startSec = 0, each scene.endSec = next scene.startSec (4 to 7 seconds per scene), final endSec = totalDurationSec.
4. All hex colors in bgColors and accentColor MUST be 6-digit hex strings on a dark documentary palette (#0B0D12–#1F2937 backgrounds; indigo #6366F1, violet #8B5CF6, amber #F59E0B, crimson #EF4444, emerald #10B981 accents).
5. Match the user's input language (English, Bangla, etc.) in headlines, subtext, captions, and labels.`;

  const userPrompt = [
    `Input Mode: ${params.mode === 'script' ? 'Full Narration / Script' : 'Topic / Idea Description'}`,
    `Aspect Ratio: ${params.aspectRatio}`,
    styleInstruction,
    params.templateTitle ? `Template Context: ${params.templateTitle}` : '',
    `Topic / Script:\n${params.promptText.trim()}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  let response: Response;
  try {
    response = await fetch(
      `${buildGeminiEndpoint(cleanModel)}?key=${encodeURIComponent(trimmedKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemPrompt }],
          },
          contents: [
            {
              role: 'user',
              parts: [{ text: userPrompt }],
            },
          ],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.75,
          },
        }),
      }
    );
  } catch {
    const err: PlannerError = {
      code: 'network',
      message:
        'Network error reaching Gemini API. Check your connection and retry. (নেটওয়ার্ক ত্রুটি হয়েছে — ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।)',
    };
    throw err;
  }

  let apiJson: {
    error?: { message?: string };
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };

  try {
    apiJson = (await response.json()) as typeof apiJson;
  } catch {
    const err: PlannerError = {
      code: 'parse',
      message:
        'Received an unreadable response from Gemini API. Please retry. (API থেকে অস্পষ্ট রেসপন্স এসেছে — আবার চেষ্টা করুন।)',
    };
    throw err;
  }

  if (!response.ok) {
    throw mapHttpError(
      Number.isFinite(response.status) ? response.status : 500,
      apiJson.error?.message ?? '',
      cleanModel
    );
  }

  const rawText = apiJson.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
  if (!rawText.trim()) {
    const err: PlannerError = {
      code: 'parse',
      message:
        'Gemini returned an empty response. Refine your prompt and retry. (Gemini কোনো দৃশ্য তৈরি করেনি — আবার চেষ্টা করুন।)',
    };
    throw err;
  }

  let parsed: RawPlanPayload;
  try {
    parsed = JSON.parse(stripMarkdownFences(rawText)) as RawPlanPayload;
  } catch {
    const err: PlannerError = {
      code: 'parse',
      message:
        'Could not parse the generated documentary JSON. Please click Retry. (জেনারেট করা JSON পড়া যায়নি — আবার চেষ্টা করুন।)',
    };
    throw err;
  }

  const rawScenes = Array.isArray(parsed.scenes)
    ? (parsed.scenes as RawSceneInput[]).slice(0, 12)
    : [];

  if (rawScenes.length === 0) {
    const err: PlannerError = {
      code: 'parse',
      message:
        'No documentary scenes were generated. Please try again. (কোনো scene পাওয়া যায়নি — আবার চেষ্টা করুন।)',
    };
    throw err;
  }

  let cursorSec = 0;
  const normalizedScenes: VideoScene[] = rawScenes.map((scene, idx) => {
    const rawStart = Number(scene.startSec);
    const rawEnd = Number(scene.endSec);
    const duration =
      Number.isFinite(rawStart) && Number.isFinite(rawEnd) && rawEnd > rawStart
        ? Math.max(2, Math.min(15, Math.round(rawEnd - rawStart)))
        : 5;

    const startSec = cursorSec;
    const endSec = startSec + duration;
    cursorSec = endSec;

    const layout = sanitizeLayout(scene.layout, idx);
    const bgArray = Array.isArray(scene.bgColors) ? scene.bgColors : [];
    const bg0 = sanitizeHex(bgArray[0], '#0B0D12');
    const bg1 = sanitizeHex(bgArray[1], idx % 2 === 0 ? '#151B2E' : '#1E162B');
    const accent = sanitizeHex(
      scene.accentColor,
      layout === 'evidence-board'
        ? '#EF4444'
        : layout === 'map-route'
          ? '#F59E0B'
          : '#6366F1'
    );

    let mapPoints = sanitizeMapPoints(scene.mapPoints);
    if (layout === 'map-route' && !mapPoints) {
      mapPoints = [
        { label: 'Origin', x: 0.2, y: 0.62 },
        { label: 'Waypoint', x: 0.52, y: 0.36 },
        { label: 'Target', x: 0.82, y: 0.52 },
      ];
    }

    let leftCard = sanitizeComparisonCard(scene.leftCard, 'Account A');
    let rightCard = sanitizeComparisonCard(scene.rightCard, 'Account B');
    if (layout === 'comparison-vs') {
      if (!leftCard) {
        leftCard = {
          title: 'Official Record',
          badge: 'RECORD A',
          points: ['Primary documented account'],
        };
      }
      if (!rightCard) {
        rightCard = {
          title: 'Alternative View',
          badge: 'THEORY B',
          points: ['Counter-evidence perspective'],
        };
      }
    }

    let nodes = sanitizeNodes(scene.nodes);
    if ((layout === 'evidence-board' || layout === 'timeline-flow') && !nodes) {
      nodes = [
        { label: 'Phase 01', role: 'Initial Trigger', x: 0.22, y: 0.44 },
        { label: 'Phase 02', role: 'Key Evidence', x: 0.52, y: 0.62 },
        { label: 'Phase 03', role: 'Outcome', x: 0.8, y: 0.42 },
      ];
    }

    const headline =
      typeof scene.headline === 'string' && scene.headline.trim()
        ? scene.headline.trim()
        : `Scene ${idx + 1}`;

    return {
      id:
        typeof scene.id === 'string' && scene.id.trim()
          ? scene.id.trim()
          : `scene-${idx + 1}`,
      layout,
      chapterLabel:
        typeof scene.chapterLabel === 'string' && scene.chapterLabel.trim()
          ? scene.chapterLabel.trim()
          : undefined,
      headline,
      subtext: typeof scene.subtext === 'string' ? scene.subtext.trim() : '',
      caption:
        typeof scene.caption === 'string' && scene.caption.trim()
          ? scene.caption.trim()
          : headline,
      mapPoints,
      leftCard,
      rightCard,
      nodes,
      bigStat:
        typeof scene.bigStat === 'string' && scene.bigStat.trim()
          ? scene.bigStat.trim()
          : layout === 'stat-stamp'
            ? '100%'
            : undefined,
      stamp:
        typeof scene.stamp === 'string' && scene.stamp.trim()
          ? scene.stamp.trim()
          : undefined,
      cameraMotion: sanitizeCamera(scene.cameraMotion, idx),
      startSec,
      endSec,
      bgColors: [bg0, bg1],
      accentColor: accent,
    };
  });

  const totalDurationSec = cursorSec;
  const title =
    typeof parsed.title === 'string' && parsed.title.trim()
      ? parsed.title.trim()
      : params.templateTitle ?? 'Untitled Documentary';
  const detectedStyle =
    typeof parsed.detectedStyle === 'string' && parsed.detectedStyle.trim()
      ? parsed.detectedStyle.trim()
      : params.styleMode === 'custom'
        ? 'Custom Documentary Direction'
        : 'Adaptive Documentary Motion';
  const styleNotes =
    typeof parsed.styleNotes === 'string' && parsed.styleNotes.trim()
      ? parsed.styleNotes.trim()
      : 'Dark studio documentary composition with adaptive chapter, map, and evidence scenes.';

  const generatedCode =
    typeof parsed.generatedCode === 'string' && parsed.generatedCode.trim().length > 60
      ? parsed.generatedCode.trim()
      : buildDocumentaryGeneratedCode({
          title,
          detectedStyle,
          aspectRatio: params.aspectRatio,
          totalDurationSec,
          scenes: normalizedScenes,
        });

  return {
    id: `proj_${Date.now()}`,
    title,
    detectedStyle,
    styleNotes,
    mode: params.mode,
    promptText: params.promptText.trim(),
    styleMode: params.styleMode,
    customStyle: params.customStyle.trim(),
    aspectRatio: params.aspectRatio,
    totalDurationSec,
    scenes: normalizedScenes,
    generatedCode,
    timestamp: new Date().toISOString(),
    templateId: params.templateId,
    templateTitle: params.templateTitle,
  };
}
