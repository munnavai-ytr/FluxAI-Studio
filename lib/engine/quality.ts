import { SceneDocument, SceneItem, SceneLayer, getDimensionsForAspect } from '@/lib/sceneSchema';
import { AspectRatio } from '@/lib/types';
import { createRendererCache, renderFrame } from '@/src/lib/renderer';
import { clamp, ensureReadableColor, estimateWords, wcagContrast } from './components/helpers';
import { SAFE_MARGIN, buildEdgeMotifLayers, compileShotToScene } from './layout';
import { EngineLook } from './looks';
import { adaptShotKind } from './sceneKinds';
import {
  CANONICAL_S,
  CORNER_RADIUS_TOKEN,
  HERO_TOKENS,
  STROKE_THIN_TOKEN,
  TYPE_FLOORS,
  inferTextRoleFromLayerId,
  layerPx,
  layerStroke,
} from './tokens';
import { ArtElement, BlueprintShot } from './types';

export interface MeasuredTextBox {
  layerId: string;
  x: number;
  y: number;
  w: number;
  h: number;
  fontSize: number;
}

export interface SceneQualityCheck {
  passed: boolean;
  clipped: boolean;
  overlapping: boolean;
  tinyFont: boolean;
  lowContrast: boolean;
  blankFrame: boolean;
  tooShort: boolean;
  inkCoverage: number;
  lowInk: boolean;
  highInk: boolean;
  missingHero: boolean;
  smallHero: boolean;
  lowMotionVariety: boolean;
  textOnly: boolean;
  slowStart: boolean;
  motionTypes: string[];
  boxes: MeasuredTextBox[];
  probeShortSide: number;
}

const ENTRANCE_PRESETS = new Set([
  'fadeIn',
  'slideUp',
  'slideDown',
  'slideLeft',
  'slideRight',
  'popIn',
  'zoomIn',
  'wordByWord',
  'typewriter',
  'drawOn',
  'growBar',
  'writeOn',
]);

const EMPHASIS_PRESETS = new Set([
  'pulse',
  'shake',
  'highlightSweep',
  'countUp',
  'press',
  'ripple',
  'float',
]);

export function isTextOnlyScene(scene: SceneItem): boolean {
  return !scene.layers.some((l) => {
    if (l.id.startsWith('bg_motif_') || l.id.startsWith('bg_card_')) return false;
    return (
      l.type === 'icon' ||
      l.type === 'shape' ||
      l.type === 'line' ||
      l.type === 'path' ||
      l.type === 'character' ||
      l.type === 'bubble' ||
      l.type === 'image'
    );
  });
}

export function getDistinctMotionTypes(scene: SceneItem): string[] {
  const types = new Set<string>();
  for (const layer of scene.layers) {
    if (Array.isArray(layer.motion) && layer.motion.length >= 2) {
      types.add('motion-path');
    }
    for (const anim of layer.animations || []) {
      if (ENTRANCE_PRESETS.has(anim.preset)) types.add('entrance');
      if (EMPHASIS_PRESETS.has(anim.preset)) types.add('emphasis');
    }
  }
  if (Array.isArray(scene.camera) && scene.camera.length >= 2) {
    const first = scene.camera[0];
    const hasCameraDelta = scene.camera.some(
      (kf, idx) =>
        idx > 0 &&
        (Math.abs(kf.zoom - first.zoom) > 0.005 ||
          Math.abs(kf.cx - first.cx) > 0.002 ||
          Math.abs(kf.cy - first.cy) > 0.002)
    );
    if (hasCameraDelta) types.add('camera');
  }
  if (scene.background?.drift && (scene.background.blobs?.length ?? 0) >= 2) {
    types.add('background');
  }
  return Array.from(types);
}

function createProbeCanvas(w: number, h: number) {
  const canvas =
    typeof OffscreenCanvas !== 'undefined'
      ? new OffscreenCanvas(w, h)
      : typeof document !== 'undefined'
        ? Object.assign(document.createElement('canvas'), { width: w, height: h })
        : null;
  const ctx = canvas?.getContext('2d') as
    | CanvasRenderingContext2D
    | OffscreenCanvasRenderingContext2D
    | null
    | undefined;
  return { canvas, ctx };
}

function estimateFallbackInkCoverage(scene: SceneItem): number {
  let area = 0;
  for (const l of scene.layers) {
    if (l.type === 'shape') {
      area += (l.w ?? 0.25) * (l.h ?? 0.15) * (l.opacity ?? 0.85) * 0.6;
    } else if (l.type === 'icon' || l.type === 'path') {
      const frac = (l.size ?? 240) / CANONICAL_S;
      area += frac * frac * 0.45;
    } else if (l.type === 'text') {
      const lines = Math.max(1, Math.ceil((l.text?.length ?? 12) / 18));
      area += (l.maxWidth ?? 0.7) * Math.min(0.45, lines * 0.065) * 0.55;
    }
  }
  return clamp(Number(area.toFixed(4)), 0.08, 0.55);
}

/**
 * Renders the scene at 90px short side with vs without foreground/motif layers
 * and returns the fraction of pixels whose RGB values meaningfully differ.
 */
export function measureInkCoverage(docMeta: SceneDocument['meta'], scene: SceneItem): number {
  const dims = getDimensionsForAspect(docMeta.aspect, '480p');
  const shortTarget = 90;
  const scale = shortTarget / Math.min(dims.width, dims.height);
  const w = Math.max(48, Math.round(dims.width * scale));
  const h = Math.max(48, Math.round(dims.height * scale));
  const { ctx } = createProbeCanvas(w, h);
  if (!ctx) {
    return estimateFallbackInkCoverage(scene);
  }

  const sampleTime = clamp(scene.duration * 0.65, 0.35, Math.max(0.35, scene.duration - 0.15));
  const hasFocusZoom = Boolean(scene.camera?.some((k) => k.zoom > 1.2));
  const baseScene: SceneItem = {
    ...scene,
    ...(hasFocusZoom ? { camera: undefined } : {}),
    transitionOut: { type: 'none', duration: 0 },
  };

  const bgOnlyDoc: SceneDocument = {
    meta: { ...docMeta, width: w, height: h, totalDuration: scene.duration },
    scenes: [{ ...baseScene, layers: [] }],
  };
  const fullDoc: SceneDocument = {
    meta: { ...docMeta, width: w, height: h, totalDuration: scene.duration },
    scenes: [baseScene],
  };

  const cache = createRendererCache();
  renderFrame(ctx, bgOnlyDoc, sampleTime, w, h, { cache, lowEndMode: true });
  const bgData = ctx.getImageData(0, 0, w, h).data;
  const bgCopy = new Uint8ClampedArray(bgData);

  ctx.clearRect(0, 0, w, h);
  renderFrame(ctx, fullDoc, sampleTime, w, h, { cache, lowEndMode: true });
  const fgData = ctx.getImageData(0, 0, w, h).data;

  let changed = 0;
  const totalPixels = w * h;
  for (let i = 0; i < fgData.length; i += 4) {
    const diff =
      Math.abs(fgData[i] - bgCopy[i]) +
      Math.abs(fgData[i + 1] - bgCopy[i + 1]) +
      Math.abs(fgData[i + 2] - bgCopy[i + 2]);
    if (diff > 24) changed += 1;
  }

  return Number((changed / Math.max(1, totalPixels)).toFixed(4));
}

function boxesOverlap(a: MeasuredTextBox, b: MeasuredTextBox): boolean {
  const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return ox > 2 && oy > 2;
}

function estimateSceneWords(scene: SceneItem): number {
  let words = 0;
  for (const l of scene.layers) {
    if (l.type === 'text' && l.text && l.text.trim().length > 2) {
      words += estimateWords(l.text);
    }
  }
  return Math.max(words, estimateWords(scene.narration));
}

const HERO_PREFIXES = [
  'ico_',
  'art_fb_ico_',
  'art_el_',
  'stat_num_',
  'donut_arc_',
  'bchart_bar_',
  'lchart_curve_',
  'phone_shell_',
  'browser_shell_',
  'window_shell_',
  'chk_ico_',
  'step_card_',
  'cmp_a_',
  'tl_dot_',
  'flow_n_',
  'sg_card_',
  'tbl_row_',
  'quote_bar_',
  'pill_bg_',
  'vc_thumb_',
  'tc_l_',
  'prof_ban_',
  'notif_bg_',
  'chat_b_',
  'ban_bg_',
];

function hasDominantHeroLayer(scene: SceneItem): boolean {
  return scene.layers.some((l) => HERO_PREFIXES.some((pre) => l.id.startsWith(pre)));
}

function hasUndersizedHero(scene: SceneItem): boolean {
  const galleryCards = scene.layers.filter((l) => l.id.startsWith('card_')).length;
  const isMultiCardGallery = galleryCards >= 3;

  for (const l of scene.layers) {
    if ((l.id.startsWith('ico_') || l.id.startsWith('art_fb_ico_')) && l.type === 'icon') {
      if (!isMultiCardGallery && (l.size ?? 0) / CANONICAL_S < HERO_TOKENS.iconFloor - 0.005) {
        return true;
      }
    }
    if ((l.id.startsWith('stat_num_') || l.id.startsWith('donut_pct_')) && l.type === 'text') {
      if ((l.fontSize ?? 0) / CANONICAL_S < TYPE_FLOORS.display - 0.002) {
        return true;
      }
    }
    if (l.id.startsWith('bchart_track_') || l.id.startsWith('lchart_bg_')) {
      if ((l.w ?? 0) < HERO_TOKENS.chartMinWidthFrac - 0.02) {
        return true;
      }
    }
    if (
      l.id.startsWith('phone_shell_') ||
      l.id.startsWith('browser_shell_') ||
      l.id.startsWith('window_shell_')
    ) {
      if ((l.w ?? 0) < HERO_TOKENS.uiFrameMinWidthFrac - 0.02) {
        return true;
      }
    }
    if (l.id.startsWith('art_el_') && l.type === 'path') {
      if ((l.size ?? 0) / CANONICAL_S < HERO_TOKENS.artMinWidthFrac - 0.02) {
        return true;
      }
    }
  }
  return false;
}

export function inspectSceneQuality(
  docMeta: SceneDocument['meta'],
  scene: SceneItem
): SceneQualityCheck {
  const dims = getDimensionsForAspect(docMeta.aspect, '480p');
  const shortTarget = 360;
  const scale = shortTarget / Math.min(dims.width, dims.height);
  const w = Math.max(180, Math.round(dims.width * scale));
  const h = Math.max(180, Math.round(dims.height * scale));

  const boxes: MeasuredTextBox[] = [];
  let blankFrame = false;
  let slowStart = false;

  const renderS = Math.max(1, Math.min(w, h));
  const { ctx } = createProbeCanvas(w, h);
  if (ctx) {
    // Strip camera when measuring static layout bounding boxes & contrast so
    // subtle 1.00->1.08 drift/push doesn't skew token S-ratios or edge margin checks.
    const staticDoc: SceneDocument = {
      meta: { ...docMeta, width: w, height: h, totalDuration: scene.duration },
      scenes: [
        {
          ...scene,
          camera: undefined,
          transitionOut: { type: 'none', duration: 0 },
        },
      ],
    };
    const motionDoc: SceneDocument = {
      meta: { ...docMeta, width: w, height: h, totalDuration: scene.duration },
      scenes: [
        {
          ...scene,
          transitionOut: { type: 'none', duration: 0 },
        },
      ],
    };
    const cache = createRendererCache();
    const sampleTime = clamp(scene.duration * 0.72, 0.45, Math.max(0.45, scene.duration - 0.1));
    renderFrame(ctx, staticDoc, sampleTime, w, h, {
      cache,
      lowEndMode: true,
      onTextBox: (box) => boxes.push(box),
    });

    const data = ctx.getImageData(0, 0, w, h).data;
    let nearWhite = 0;
    let sumLum = 0;
    let sumLumSq = 0;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      if (r > 240 && g > 240 && b > 240) nearWhite++;
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      sumLum += lum;
      sumLumSq += lum * lum;
    }
    const total = w * h;
    const mean = sumLum / total;
    const stdDev = Math.sqrt(Math.max(0, sumLumSq / total - mean * mean));
    blankFrame = nearWhite / total > 0.97 || stdDev < 2.2;

    // Early visibility check: frame at t=0.28s (<= 0.3s) must differ from t=0.0s
    ctx.clearRect(0, 0, w, h);
    renderFrame(ctx, motionDoc, 0, w, h, { cache, lowEndMode: true });
    const t0Data = new Uint8ClampedArray(ctx.getImageData(0, 0, w, h).data);

    ctx.clearRect(0, 0, w, h);
    const earlyTime = clamp(0.28, 0.08, Math.max(0.12, scene.duration * 0.3));
    renderFrame(ctx, motionDoc, earlyTime, w, h, { cache, lowEndMode: true });
    const tEarlyData = ctx.getImageData(0, 0, w, h).data;

    let earlyDiff = 0;
    for (let i = 0; i < tEarlyData.length; i += 4) {
      const d =
        Math.abs(tEarlyData[i] - t0Data[i]) +
        Math.abs(tEarlyData[i + 1] - t0Data[i + 1]) +
        Math.abs(tEarlyData[i + 2] - t0Data[i + 2]);
      if (d > 18) earlyDiff += 1;
    }
    slowStart = earlyDiff / Math.max(1, total) < 0.0025;
  }

  const inkCoverage = measureInkCoverage(docMeta, scene);
  const lowInk = inkCoverage < 0.16;
  const highInk = inkCoverage > 0.6;

  // Safe margin checks (with tiny tolerance for anti-aliasing / shadow padding)
  const marginX = w * (SAFE_MARGIN - 0.015);
  const marginY = h * (SAFE_MARGIN - 0.015);
  const clipped = boxes.some(
    (b) => b.x < marginX || b.y < marginY || b.x + b.w > w - marginX || b.y + b.h > h - marginY
  );

  // Overlapping text check
  let overlapping = false;
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      if (boxesOverlap(boxes[i], boxes[j])) {
        overlapping = true;
        break;
      }
    }
    if (overlapping) break;
  }

  // Token typography floors relative to short side S
  const tinyFont = boxes.some((b) => {
    const role = inferTextRoleFromLayerId(b.layerId);
    const ratio = b.fontSize / renderS;
    return ratio < TYPE_FLOORS[role] - 0.0015;
  });

  // Contrast check against containing shape fill/gradient (if any) or scene base background
  const baseBgHex = scene.background.colors[0] || '#0B0B10';
  const lowContrast = scene.layers.some((layer, idx) => {
    if (layer.type !== 'text' || !layer.color) return false;
    let effectiveBg = baseBgHex;
    for (let j = idx - 1; j >= 0; j--) {
      const bgLayer = scene.layers[j];
      const bgColor = bgLayer.fill || bgLayer.gradient?.colors?.[0];
      if (bgLayer.type === 'shape' && bgColor && bgLayer.w && bgLayer.h) {
        const halfW = bgLayer.w / 2;
        const halfH = bgLayer.h / 2;
        if (
          layer.x >= bgLayer.x - halfW - 0.02 &&
          layer.x <= bgLayer.x + halfW + 0.02 &&
          layer.y >= bgLayer.y - halfH - 0.02 &&
          layer.y <= bgLayer.y + halfH + 0.02
        ) {
          effectiveBg = bgColor;
          break;
        }
      }
    }
    const minRatio = (layer.fontSize ?? 32) >= 24 ? 3.0 : 4.5;
    return wcagContrast(layer.color, effectiveBg) < minRatio;
  });

  // Reading duration check
  const words = estimateSceneWords(scene);
  const minReadingDur = words / 3 + 0.6;
  const tooShort = scene.duration < minReadingDur - 0.15;

  const missingHero = !hasDominantHeroLayer(scene);
  const smallHero = hasUndersizedHero(scene);
  const motionTypes = getDistinctMotionTypes(scene);
  const lowMotionVariety = motionTypes.length < 3;
  const textOnly = isTextOnlyScene(scene);

  const passed =
    !clipped &&
    !overlapping &&
    !tinyFont &&
    !lowContrast &&
    !blankFrame &&
    !tooShort &&
    !lowInk &&
    !highInk &&
    !missingHero &&
    !smallHero &&
    !lowMotionVariety &&
    !textOnly &&
    !slowStart;

  return {
    passed,
    clipped,
    overlapping,
    tinyFont,
    lowContrast,
    blankFrame,
    tooShort,
    inkCoverage,
    lowInk,
    highInk,
    missingHero,
    smallHero,
    lowMotionVariety,
    textOnly,
    slowStart,
    motionTypes,
    boxes,
    probeShortSide: renderS,
  };
}

export function scaleHeroInScene(scene: SceneItem, factor = 1.24): { scene: SceneItem; scaled: boolean } {
  const safeFactor = clamp(factor, 1.05, 1.35);
  let scaled = false;
  const layers = scene.layers.map((l) => {
    if ((l.id.startsWith('ico_') || l.id.startsWith('art_fb_ico_')) && l.type === 'icon') {
      const target = Math.min(layerPx(0.42), Math.max(layerPx(HERO_TOKENS.iconFloor), Math.round((l.size ?? layerPx(HERO_TOKENS.icon)) * safeFactor)));
      if (target > (l.size ?? 0)) {
        scaled = true;
        return { ...l, size: target };
      }
    }
    if (l.id.startsWith('art_el_') && l.type === 'path') {
      const target = Math.min(layerPx(0.75), Math.max(layerPx(HERO_TOKENS.artMinWidthFrac), Math.round((l.size ?? layerPx(HERO_TOKENS.artMinWidthFrac)) * safeFactor)));
      if (target > (l.size ?? 0)) {
        scaled = true;
        return { ...l, size: target };
      }
    }
    if (l.id.startsWith('art_fb_bg_') && l.type === 'shape') {
      const targetW = clamp((l.w ?? 0.36) * Math.min(1.22, safeFactor), 0.36, 0.56);
      const ratio = l.h && l.w ? l.h / l.w : 1;
      scaled = true;
      return { ...l, w: targetW, h: targetW * ratio };
    }
    if ((l.id.startsWith('stat_num_') || l.id.startsWith('donut_pct_')) && l.type === 'text') {
      const floor = Math.ceil(TYPE_FLOORS.display * CANONICAL_S);
      if ((l.fontSize ?? 0) < floor) {
        scaled = true;
        return { ...l, fontSize: floor };
      }
    }
    return l;
  });
  return { scene: { ...scene, layers }, scaled };
}

export function upgradeLowInkScene(
  scene: SceneItem,
  look: EngineLook,
  index = 0,
  width = 1080,
  height = 1920
): { scene: SceneItem; actions: string[] } {
  const actions: string[] = [];
  let working = scene;

  // 1) Scale hero up <= 1.35x
  const heroRes = scaleHeroInScene(working, 1.24);
  if (heroRes.scaled) {
    working = heroRes.scene;
    actions.push('scaled hero up');
  }

  // 2) Add a soft backdrop card behind foreground content if none exists
  const hasBackdropCard = working.layers.some(
    (l) =>
      l.id.startsWith('bg_card_') ||
      l.id.startsWith('card_') ||
      l.id.startsWith('frame_') ||
      l.id.startsWith('phone_shell_') ||
      l.id.startsWith('browser_shell_') ||
      l.id.startsWith('window_shell_') ||
      l.id.startsWith('lchart_bg_') ||
      l.id.startsWith('bchart_track_') ||
      l.id.startsWith('cmp_a_') ||
      l.id.startsWith('tc_l_') ||
      l.id.startsWith('step_card_') ||
      l.id.startsWith('chk_bg_') ||
      l.id.startsWith('tbl_row_')
  );

  let nextLayers = [...working.layers];
  if (!hasBackdropCard) {
    const motifCount = nextLayers.filter((l) => l.id.startsWith('bg_motif_')).length;
    const cardLayer: SceneLayer = {
      id: `bg_card_${working.id}`,
      type: 'shape',
      shape: 'roundRect',
      x: 0.5,
      y: 0.5,
      w: 0.76,
      h: 0.52,
      radius: layerPx(CORNER_RADIUS_TOKEN),
      fill: look.surface,
      stroke: look.line,
      strokeWidth: layerStroke(STROKE_THIN_TOKEN),
      opacity: 0.72,
      anchor: 'center',
      start: 0.02,
      end: working.duration,
      animations: [{ preset: 'popIn', start: 0.02, duration: 0.36, easing: 'backOut' }],
    };
    nextLayers.splice(motifCount, 0, cardLayer);
    actions.push('added backdrop card');
  }

  // 3) Add or enlarge edge decorative motif
  const hasMotif = nextLayers.some((l) => l.id.startsWith('bg_motif_'));
  if (!hasMotif) {
    const motifs = buildEdgeMotifLayers(look, index, working.duration, width, height);
    nextLayers = [...motifs, ...nextLayers];
    actions.push('added edge motif');
  } else {
    let enlargedMotif = false;
    nextLayers = nextLayers.map((l) => {
      if (!l.id.startsWith('bg_motif_')) return l;
      enlargedMotif = true;
      return {
        ...l,
        ...(l.w ? { w: clamp(l.w * 1.24, 0.014, 0.52) } : {}),
        ...(l.h ? { h: clamp(l.h * 1.2, 0.08, 0.65) } : {}),
        opacity: clamp((l.opacity ?? 0.22) + 0.08, 0.24, 0.38),
      };
    });
    if (enlargedMotif) actions.push('enlarged edge motif');
  }

  return { scene: { ...working, layers: nextLayers }, actions };
}

export function ensureSceneMotionVariety(
  scene: SceneItem,
  index = 0
): { scene: SceneItem; changed: boolean } {
  let changed = false;
  const settleT = scene.duration >= 2.2 ? Math.max(0.8, Number((scene.duration - 0.8).toFixed(2))) : scene.duration;

  let background = scene.background;
  if (!background.drift || (background.blobs?.length ?? 0) < 2) {
    background = {
      ...background,
      drift: true,
      blobs:
        (background.blobs?.length ?? 0) >= 2
          ? background.blobs
          : [
              { x: 0.16, y: 0.22, r: 0.46, color: '#38BDF8', opacity: 0.16 },
              { x: 0.84, y: 0.78, r: 0.42, color: '#A855F7', opacity: 0.13 },
            ],
    };
    changed = true;
  }

  let camera = scene.camera;
  if (!Array.isArray(camera) || camera.length < 2) {
    camera =
      index % 2 === 0
        ? [
            { t: 0, zoom: 1.0, cx: 0.5, cy: 0.5, easing: 'easeInOut' },
            { t: settleT, zoom: 1.08, cx: 0.5, cy: 0.49, easing: 'easeInOut' },
            ...(settleT < scene.duration ? [{ t: scene.duration, zoom: 1.08, cx: 0.5, cy: 0.49, easing: 'linear' as const }] : []),
          ]
        : [
            { t: 0, zoom: 1.02, cx: 0.48, cy: 0.5, easing: 'easeInOut' },
            { t: settleT, zoom: 1.06, cx: 0.52, cy: 0.5, easing: 'easeInOut' },
            ...(settleT < scene.duration ? [{ t: scene.duration, zoom: 1.06, cx: 0.52, cy: 0.5, easing: 'linear' as const }] : []),
          ];
    changed = true;
  }

  let layers = scene.layers.map((layer, lIdx) => {
    const start = clamp(layer.start ?? Math.min(0.25, lIdx * 0.05), 0, Math.max(0, settleT - 0.35));
    let anims = layer.animations && layer.animations.length > 0
      ? layer.animations.map((a) => ({
          ...a,
          start: clamp(a.start, 0, Math.max(0, settleT - 0.35)),
          duration:
            scene.duration >= 2.2
              ? clamp(a.duration, 0.2, Math.max(0.22, settleT - clamp(a.start, 0, Math.max(0, settleT - 0.35))))
              : a.duration,
        }))
      : [{ preset: 'fadeIn' as const, start, duration: 0.36, easing: 'easeOut' as const }];

    if (!layer.animations || layer.animations.length === 0) changed = true;
    return { ...layer, start, animations: anims };
  });

  // Ensure every shot has an emphasis beat around ~0.65s-0.85s
  const hasEmphasis = layers.some((l) => (l.animations || []).some((a) => EMPHASIS_PRESETS.has(a.preset)));
  if (!hasEmphasis && layers.length > 0) {
    const targetIdx = layers.findIndex(
      (l) => !l.id.startsWith('bg_motif_') && !l.id.startsWith('bg_card_')
    );
    const idx = targetIdx >= 0 ? targetIdx : 0;
    const pulseStart = clamp(0.7, 0.25, Math.max(0.3, settleT - 0.65));
    const pulseDur = clamp(0.58, 0.28, Math.max(0.3, settleT - pulseStart));
    layers = layers.map((l, i) =>
      i === idx
        ? {
            ...l,
            animations: [
              ...(l.animations || []),
              { preset: 'pulse' as const, start: pulseStart, duration: pulseDur, easing: 'easeInOut' as const },
            ],
          }
        : l
    );
    changed = true;
  }

  // Ensure at least one visible layer starts very early (<= 0.05s) so t=0.28s shows clear change
  const hasEarlyLayer = layers.some((l) => (l.start ?? 0) <= 0.06);
  if (!hasEarlyLayer && layers.length > 0) {
    layers = layers.map((l, idx) =>
      idx === 0
        ? {
            ...l,
            start: 0.02,
            animations: l.animations.map((a, aIdx) => (aIdx === 0 ? { ...a, start: 0.02 } : a)),
          }
        : l
    );
    changed = true;
  }

  return {
    scene: {
      ...scene,
      background,
      camera,
      layers,
    },
    changed,
  };
}

function fixTextContrast(scene: SceneItem, look: EngineLook): SceneItem {
  const baseBgHex = scene.background.colors[0] || look.bg[0];
  const layers: SceneLayer[] = scene.layers.map((layer, idx) => {
    if (layer.type !== 'text') return layer;
    let effectiveBg = baseBgHex;
    for (let j = idx - 1; j >= 0; j--) {
      const bgLayer = scene.layers[j];
      const bgColor = bgLayer.fill || bgLayer.gradient?.colors?.[0];
      if (bgLayer.type === 'shape' && bgColor && bgLayer.w && bgLayer.h) {
        const halfW = bgLayer.w / 2;
        const halfH = bgLayer.h / 2;
        if (
          layer.x >= bgLayer.x - halfW - 0.02 &&
          layer.x <= bgLayer.x + halfW + 0.02 &&
          layer.y >= bgLayer.y - halfH - 0.02 &&
          layer.y <= bgLayer.y + halfH + 0.02
        ) {
          effectiveBg = bgColor;
          break;
        }
      }
    }
    const minRatio = (layer.fontSize ?? 32) >= 24 ? 3.0 : 4.5;
    const fixedColor = ensureReadableColor(layer.color, effectiveBg, minRatio, look.text);
    const runs = layer.runs?.map((r) => ({
      ...r,
      color: ensureReadableColor(r.color ?? fixedColor, r.bg ?? effectiveBg, 4.2, fixedColor),
    }));
    return {
      ...layer,
      color: fixedColor,
      opacity: 1,
      ...(runs ? { runs } : {}),
    };
  });
  return { ...scene, layers };
}

function fixLayerGeometryAndOverlap(scene: SceneItem): SceneItem {
  const textLayers = scene.layers.filter((l) => l.type === 'text');
  if (textLayers.length === 0) return scene;
  const fixedTextIds = new Map<string, Partial<SceneLayer>>();
  const sorted = [...textLayers].sort((a, b) => a.y - b.y);
  for (let i = 0; i < sorted.length; i++) {
    const cur = sorted[i];
    let ny = clamp(cur.y, SAFE_MARGIN + 0.05, 1 - SAFE_MARGIN - 0.05);
    if (i > 0) {
      const prev = sorted[i - 1];
      const prevY = fixedTextIds.get(prev.id)?.y ?? prev.y;
      if (Math.abs(ny - prevY) < 0.095) {
        ny = clamp(prevY + 0.1, SAFE_MARGIN + 0.05, 1 - SAFE_MARGIN - 0.04);
      }
    }
    const role = inferTextRoleFromLayerId(cur.id);
    const floorCanonical = Math.ceil(TYPE_FLOORS[role] * CANONICAL_S);
    fixedTextIds.set(cur.id, {
      x: clamp(cur.x, SAFE_MARGIN + 0.04, 1 - SAFE_MARGIN - 0.04),
      y: ny,
      maxWidth: clamp(Math.max(cur.maxWidth ?? 0.84, 0.78), 0.2, 1 - SAFE_MARGIN * 2),
      fontSize: Math.max(floorCanonical, cur.fontSize ?? floorCanonical),
    });
  }
  return {
    ...scene,
    layers: scene.layers.map((l) => (fixedTextIds.has(l.id) ? { ...l, ...fixedTextIds.get(l.id) } : l)),
  };
}

export interface QualityRunSummary {
  avgInkCoverage: number;
  minInkCoverage: number;
  maxInkCoverage: number;
  textOnlyCount: number;
  smallHeroCount: number;
  lowMotionCount: number;
  failedCount: number;
}

function summarizeChecks(checks: SceneQualityCheck[]): QualityRunSummary {
  if (checks.length === 0) {
    return {
      avgInkCoverage: 0,
      minInkCoverage: 0,
      maxInkCoverage: 0,
      textOnlyCount: 0,
      smallHeroCount: 0,
      lowMotionCount: 0,
      failedCount: 0,
    };
  }
  const inks = checks.map((c) => c.inkCoverage);
  return {
    avgInkCoverage: Number((inks.reduce((a, b) => a + b, 0) / inks.length).toFixed(4)),
    minInkCoverage: Math.min(...inks),
    maxInkCoverage: Math.max(...inks),
    textOnlyCount: checks.filter((c) => c.textOnly).length,
    smallHeroCount: checks.filter((c) => c.smallHero || c.missingHero).length,
    lowMotionCount: checks.filter((c) => c.lowMotionVariety).length,
    failedCount: checks.filter((c) => !c.passed).length,
  };
}

export async function runQualityPass(params: {
  shots: BlueprintShot[];
  scenes: SceneItem[];
  meta: SceneDocument['meta'];
  look: EngineLook;
  aspect: AspectRatio;
  width: number;
  height: number;
  language: string;
  artMap?: Map<string, ArtElement[]>;
  usedComponents: Record<string, number>;
}): Promise<{
  scenes: SceneItem[];
  qualityFixes: number;
  qualityFixLogs: string[];
  beforeSummary: QualityRunSummary;
  afterSummary: QualityRunSummary;
}> {
  const outScenes: SceneItem[] = [];
  const beforeChecks: SceneQualityCheck[] = [];
  const afterChecks: SceneQualityCheck[] = [];
  const qualityFixLogs: string[] = [];
  let qualityFixes = 0;

  for (let i = 0; i < params.scenes.length; i++) {
    let scene = params.scenes[i];
    const shot = params.shots[i];
    let check = inspectSceneQuality(params.meta, scene);
    beforeChecks.push(check);

    if (!check.passed) {
      // Ordered Step 1: scale hero up (<= 1.35x) if missing/small hero or low ink
      if (check.smallHero || check.lowInk) {
        const res = scaleHeroInScene(scene, 1.28);
        if (res.scaled) {
          scene = res.scene;
          qualityFixes += 1;
          qualityFixLogs.push(`Scene ${i + 1}: scaled hero up`);
          check = inspectSceneQuality(params.meta, scene);
        }
      }

      // Ordered Step 2: enlarge / re-wrap / shorten text while keeping token floors
      if ((check.clipped || check.overlapping) && shot) {
        for (const fontScale of [0.9, 0.84]) {
          if (!check.clipped && !check.overlapping) break;
          const recompiled = compileShotToScene(shot, i, {
            look: params.look,
            aspect: params.aspect,
            width: params.width,
            height: params.height,
            language: params.language,
            duration: scene.duration,
            fontScale,
            artMap: params.artMap,
            usedComponents: params.usedComponents,
          });
          scene = {
            ...recompiled.scene,
            transitionOut: scene.transitionOut,
            camera: scene.camera,
          };
          qualityFixes += 1;
          qualityFixLogs.push(`Scene ${i + 1}: re-wrapped text (${fontScale}x within token floor)`);
          check = inspectSceneQuality(params.meta, scene);
        }
      }

      if (check.clipped || check.overlapping || check.tinyFont) {
        scene = fixLayerGeometryAndOverlap(scene);
        qualityFixes += 1;
        qualityFixLogs.push(`Scene ${i + 1}: adjusted text geometry/floors`);
        check = inspectSceneQuality(params.meta, scene);
      }

      if ((check.clipped || check.overlapping) && shot) {
        for (const shortenLevel of [1, 2, 3]) {
          const recompiled = compileShotToScene(shot, i, {
            look: params.look,
            aspect: params.aspect,
            width: params.width,
            height: params.height,
            language: params.language,
            duration: scene.duration,
            fontScale: 0.88,
            shortenLevel,
            artMap: params.artMap,
            usedComponents: params.usedComponents,
          });
          scene = {
            ...recompiled.scene,
            transitionOut: scene.transitionOut,
            camera: scene.camera,
          };
          qualityFixes += 1;
          qualityFixLogs.push(`Scene ${i + 1}: shortened text (level ${shortenLevel})`);
          check = inspectSceneQuality(params.meta, scene);
          if (!check.clipped && !check.overlapping) break;
        }
      }

      // Ordered Step 3 & 4: add backdrop card & add/enlarge edge motif when ink coverage < 0.16
      if (check.lowInk) {
        const upg = upgradeLowInkScene(scene, params.look, i, params.width, params.height);
        scene = upg.scene;
        qualityFixes += 1;
        qualityFixLogs.push(`Scene ${i + 1}: low ink (${(check.inkCoverage * 100).toFixed(1)}%) -> ${upg.actions.join(', ')}`);
        check = inspectSceneQuality(params.meta, scene);
      }

      // Ordered Step 5: extend duration if reading time exceeds shot duration
      if (check.tooShort) {
        const needed = clamp(Number((estimateSceneWords(scene) / 3 + 0.8).toFixed(2)), scene.duration, 16);
        scene = {
          ...scene,
          duration: needed,
          layers: scene.layers.map((l) => ({ ...l, end: needed })),
        };
        qualityFixes += 1;
        qualityFixLogs.push(`Scene ${i + 1}: extended duration to ${needed}s`);
        check = inspectSceneQuality(params.meta, scene);
      }

      // Fix contrast / blank frame
      if (check.lowContrast || check.blankFrame) {
        scene = fixTextContrast(scene, params.look);
        if (check.blankFrame) {
          scene = {
            ...scene,
            background: {
              ...scene.background,
              colors: [params.look.bg[0], params.look.bg[1]],
            },
          };
        }
        qualityFixes += 1;
        qualityFixLogs.push(`Scene ${i + 1}: fixed contrast/background`);
        check = inspectSceneQuality(params.meta, scene);
      }

      // Ensure >= 3 motion types & fast start (<= 0.3s)
      if (check.lowMotionVariety || check.slowStart) {
        const mot = ensureSceneMotionVariety(scene, i);
        scene = mot.scene;
        if (mot.changed) {
          qualityFixes += 1;
          qualityFixLogs.push(`Scene ${i + 1}: enriched motion variety & start timing`);
        }
        check = inspectSceneQuality(params.meta, scene);
      }

      // Ordered Step 6: replace shot with clean visual statement kind if still failing critical checks
      if ((!check.passed && (check.textOnly || check.missingHero || check.blankFrame)) && shot) {
        const adapted = adaptShotKind(shot, 'statement');
        const recompiled = compileShotToScene(adapted, i, {
          look: params.look,
          aspect: params.aspect,
          width: params.width,
          height: params.height,
          language: params.language,
          duration: scene.duration,
          fontScale: 0.9,
          shortenLevel: 1,
          usedComponents: params.usedComponents,
        });
        scene = ensureSceneMotionVariety(
          fixTextContrast(
            {
              ...recompiled.scene,
              transitionOut: scene.transitionOut,
              camera: scene.camera,
            },
            params.look
          ),
          i
        ).scene;
        qualityFixes += 1;
        qualityFixLogs.push(`Scene ${i + 1}: replaced with visual statement + hero`);
        check = inspectSceneQuality(params.meta, scene);
      }
    }

    afterChecks.push(check);
    outScenes.push(scene);
    // Yield back to UI thread between scenes
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  return {
    scenes: outScenes,
    qualityFixes,
    qualityFixLogs,
    beforeSummary: summarizeChecks(beforeChecks),
    afterSummary: summarizeChecks(afterChecks),
  };
}
