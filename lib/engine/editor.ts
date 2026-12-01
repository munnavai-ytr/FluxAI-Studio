import { CameraKeyframe, SceneDocument, SceneItem, SceneLayer, SceneTransition } from '@/lib/sceneSchema';
import { AspectRatio } from '@/lib/types';
import { aspectY, clamp } from './components/helpers';
import { compileShotFx } from './fxCompiler';
import { CompiledShotResult, compileShotToScene } from './layout';
import { EngineLook, fontForLanguageAndLook } from './looks';
import {
  ensureSceneMotionVariety,
  getDistinctMotionTypes,
  isTextOnlyScene,
  measureInkCoverage,
  upgradeLowInkScene,
} from './quality';
import { SCENE_KIND_SPECS, adaptShotKind, normalizeSceneKind } from './sceneKinds';
import {
  CORNER_RADIUS_SM_TOKEN,
  HERO_TOKENS,
  STROKE_THIN_TOKEN,
  STROKE_TOKEN,
  TYPE_SCALE,
  getShortSide,
  layerPx,
  layerStroke,
} from './tokens';
import { ArtElement, BlueprintShot, Box, ComponentCompileContext, SceneKind } from './types';

export { isTextOnlyScene, getDistinctMotionTypes };

const TRANSITION_CYCLE: SceneTransition['type'][] = ['push', 'slide', 'zoom', 'wipe', 'fade'];

function pickTransition(
  prevType: SceneTransition['type'] | undefined,
  index: number
): SceneTransition {
  let candidate = TRANSITION_CYCLE[index % TRANSITION_CYCLE.length];
  if (prevType && candidate === prevType) {
    candidate = TRANSITION_CYCLE[(index + 1) % TRANSITION_CYCLE.length];
  }
  const duration = candidate === 'fade' ? 0.45 : 0.42;
  return { type: candidate, duration };
}

function buildDefaultCamera(kind: SceneKind, duration: number, index: number): CameraKeyframe[] {
  const settleT = duration >= 2.2 ? Math.max(0.8, Number((duration - 0.8).toFixed(2))) : duration;
  const mode = SCENE_KIND_SPECS[kind].defaultCamera;
  const holdKf = (zoom: number, cx: number, cy: number): CameraKeyframe[] =>
    settleT < duration ? [{ t: duration, zoom, cx, cy, easing: 'linear' }] : [];

  if (index % 2 === 0 || mode === 'pushIn') {
    return [
      { t: 0, zoom: 1.0, cx: 0.5, cy: 0.5, easing: 'easeInOut' },
      { t: settleT, zoom: 1.08, cx: 0.5, cy: 0.49, easing: 'easeInOut' },
      ...holdKf(1.08, 0.5, 0.49),
    ];
  }
  if (mode === 'driftLeft') {
    return [
      { t: 0, zoom: 1.02, cx: 0.52, cy: 0.5, easing: 'easeInOut' },
      { t: settleT, zoom: 1.06, cx: 0.48, cy: 0.5, easing: 'easeInOut' },
      ...holdKf(1.06, 0.48, 0.5),
    ];
  }
  return [
    { t: 0, zoom: 1.02, cx: 0.48, cy: 0.5, easing: 'easeInOut' },
    { t: settleT, zoom: 1.06, cx: 0.52, cy: 0.5, easing: 'easeInOut' },
    ...holdKf(1.06, 0.52, 0.5),
  ];
}

export function computeTextOnlyPercent(scenes: SceneItem[]): number {
  if (scenes.length === 0) return 0;
  const count = scenes.filter(isTextOnlyScene).length;
  return Math.round((count / scenes.length) * 100);
}

function upgradeTextOnlyShot(
  shot: BlueprintShot,
  language: string
): BlueprintShot {
  const txt = `${shot.say} ${JSON.stringify(shot.tree || {})}`;
  const numMatch = /(^|[^\w])(\d+(?:\.\d+)?)([%xXkKmM+]*)/.exec(shot.say || '');
  if (numMatch && Number(numMatch[2]) > 0) {
    return {
      ...shot,
      k: 'stat',
      tree: {
        n: 'stack',
        p: { gap: 0.024, align: 'center' },
        c: [
          { n: 'icon', p: { name: 'chart', sizeToken: HERO_TOKENS.icon } },
          {
            n: 'number',
            p: {
              value: Number(numMatch[2]),
              suffix: numMatch[3] || '',
              label: shot.say.slice(0, 64),
            },
          },
        ],
      },
    };
  }

  const parts = (shot.say || '')
    .split(/\s*[•·;,]+\s*/)
    .map((p) => p.trim())
    .filter((p) => p.length > 3);
  if (shot.k === 'statement' && parts.length >= 2) {
    return adaptShotKind(
      {
        ...shot,
        tree: {
          n: 'stack',
          c: [
            { n: 'title', p: { text: parts[0], size: 'md' } },
            ...parts.slice(1, 4).map((pt) => ({ n: 'text', p: { text: pt } })),
          ],
        },
      },
      'checklist'
    );
  }

  // Fallback upgrade: inject relevant hero icon so the shot has a visual anchor
  const existingTree = shot.tree && typeof shot.tree === 'object'
    ? shot.tree
    : { n: 'title', p: { text: shot.say || 'Key Point', size: 'lg' } };
  const heroIcon = {
    n: 'icon',
    p: {
      name: /\b(video|youtube|channel|ভিডিও|ইউটিউব)\b/i.test(txt)
        ? 'play'
        : /\b(money|cost|price|টাকা|অর্থ)\b/i.test(txt)
          ? 'coin'
          : /\b(time|fast|speed|সময়|দ্রুত)\b/i.test(txt)
            ? 'clock'
            : /\b(warn|mistake|error|ভুল|সতর্ক)\b/i.test(txt)
              ? 'warning'
              : language === 'bn'
                ? 'bulb'
                : 'sparkles',
      sizeToken: HERO_TOKENS.icon,
    },
  };
  return {
    ...shot,
    tree:
      existingTree.n === 'stack' && Array.isArray(existingTree.c)
        ? { ...existingTree, c: [heroIcon, ...existingTree.c] }
        : { n: 'stack', p: { gap: 0.025, align: 'center' }, c: [heroIcon, existingTree] },
  };
}

function attachDefaultUiCursorIfNeeded(
  scene: SceneItem,
  look: EngineLook,
  aspect: AspectRatio,
  width: number,
  height: number,
  language: string
): SceneItem {
  if (scene.kind !== 'ui-demo') return scene;
  const hasCursor = scene.layers.some((l) => l.id.startsWith('fx_cursor_'));
  if (hasCursor) return scene;

  const targetLayer =
    scene.layers.find((l) => l.id.startsWith('btn_bg_') || l.id.startsWith('prof_btn_')) ??
    scene.layers.find((l) => l.id.startsWith('inp_bg_') || l.id.startsWith('tab_act_') || l.id.startsWith('tog_trk_'));
  if (!targetLayer) return scene;

  const targetW = targetLayer.w ?? 0.32;
  const targetH = targetLayer.h ?? 0.08;
  const box: Box = {
    x: targetLayer.x - targetW / 2,
    y: targetLayer.y - targetH / 2,
    w: targetW,
    h: targetH,
  };
  const clickT = clamp(scene.duration * 0.44, 0.55, Math.max(0.65, scene.duration - 1.1));
  const syntheticCtx: ComponentCompileContext = {
    look,
    aspect,
    width,
    height,
    S: getShortSide(width, height),
    typeScale: TYPE_SCALE,
    language,
    duration: scene.duration,
    delay: 0.04,
    fontScale: 1,
    shortenLevel: 0,
    nodeBoxes: new Map([['auto_ui_target', box]]),
    usedComponents: {},
    layerCounter: { count: scene.layers.length + 10 },
  };
  const fx = compileShotFx([{ t: clickT, to: 'auto_ui_target', act: 'click' }], syntheticCtx);
  if (fx.extraLayers.length === 0) return scene;

  // Fallback check: keep corner highlight token-safe if fx produced none
  const safeExtra = fx.extraLayers.map((l) => ({
    ...l,
    ...(l.type === 'shape' && l.shape === 'roundRect'
      ? {
          radius: layerPx(CORNER_RADIUS_SM_TOKEN),
          strokeWidth: layerStroke(STROKE_THIN_TOKEN),
        }
      : {}),
    ...(l.type === 'shape' && l.shape === 'circle'
      ? {
          h: aspectY(l.w ?? 0.085, width, height),
          strokeWidth: layerStroke(STROKE_TOKEN * 0.8),
        }
      : {}),
  }));

  return {
    ...scene,
    layers: [...scene.layers, ...safeExtra],
  };
}

/**
 * Pure-code Editor pass:
 * 1. Variety rules: no 2 consecutive identical kinds, max 2 identical kinds in any window of 6.
 * 2. Durations based on minDuration, reading words / 3 + 0.6, hook clamping, last-shot hold, and ±25% total scaling.
 * 3. Visual richness gate & ink coverage check: upgrades text-only or sparse (<0.16 ink) shots.
 * 4. Transition rotation (0 consecutive repeats), slow camera push/drift with 0.8s calm hold, emphasis beats, and background drift.
 */
export function editBlueprintShots(params: {
  shots: BlueprintShot[];
  targetSeconds: number;
  look: EngineLook;
  aspect: AspectRatio;
  width: number;
  height: number;
  language: string;
  artMap?: Map<string, ArtElement[]>;
  usedComponents: Record<string, number>;
}): {
  shots: BlueprintShot[];
  compiled: CompiledShotResult[];
  scenes: SceneItem[];
  textOnlyBeforePercent: number;
  textOnlyAfterPercent: number;
  inkUpgradeLogs: string[];
} {
  let workingShots: BlueprintShot[] = params.shots.map((s) => ({
    ...s,
    k: normalizeSceneKind(s.k),
  }));

  // 1) Enforce variety rules (skip first/last hero constraints when swapping)
  for (let i = 1; i < workingShots.length; i++) {
    const prevK = workingShots[i - 1].k;
    const windowKinds = workingShots.slice(Math.max(0, i - 5), i).map((s) => s.k);
    const sameInWindow = windowKinds.filter((k) => k === workingShots[i].k).length;
    if (workingShots[i].k === prevK || sameInWindow >= 2) {
      const candidates = [
        ...SCENE_KIND_SPECS[workingShots[i].k].similarKinds,
        'statement' as SceneKind,
        'split' as SceneKind,
        'quote' as SceneKind,
        'steps' as SceneKind,
      ];
      const replacement = candidates.find(
        (cand) =>
          cand !== prevK &&
          cand !== workingShots[i + 1]?.k &&
          windowKinds.filter((k) => k === cand).length < 2
      );
      if (replacement) {
        workingShots[i] = adaptShotKind(workingShots[i], replacement);
      }
    }
  }

  // 2) Initial compile pass + Visual Richness Gate (0% text-only after upgrade)
  let probeCompiled = workingShots.map((shot, idx) =>
    compileShotToScene(shot, idx, {
      look: params.look,
      aspect: params.aspect,
      width: params.width,
      height: params.height,
      language: params.language,
      artMap: params.artMap,
      usedComponents: {},
    })
  );

  const textOnlyBeforePercent = computeTextOnlyPercent(probeCompiled.map((c) => c.scene));
  if (textOnlyBeforePercent > 0) {
    workingShots = workingShots.map((shot, idx) =>
      isTextOnlyScene(probeCompiled[idx].scene)
        ? upgradeTextOnlyShot(shot, params.language)
        : shot
    );
    probeCompiled = workingShots.map((shot, idx) =>
      compileShotToScene(shot, idx, {
        look: params.look,
        aspect: params.aspect,
        width: params.width,
        height: params.height,
        language: params.language,
        artMap: params.artMap,
        usedComponents: {},
      })
    );
  }

  const probeWords = probeCompiled.map((c) => {
    let layerWords = 0;
    for (const l of c.scene.layers) {
      if (l.type === 'text' && l.text && l.text.trim().length > 2) {
        layerWords += l.text.trim().split(/\s+/).filter(Boolean).length;
      }
    }
    return Math.max(c.readingWords, layerWords);
  });

  // 3) Compute natural durations per shot
  let durations = probeCompiled.map((c, idx) => {
    const readingDur = probeWords[idx] / 3 + 0.7;
    let d = Math.max(c.minDuration, readingDur, 2.4);
    if (idx === 0 && c.kind === 'hook') {
      d = clamp(Math.max(d, readingDur), 2.6, 4.2);
    }
    if (idx === probeCompiled.length - 1) {
      d += 1.2; // Ending hold
    }
    if (idx > 0 && Math.abs(d - probeCompiled[idx - 1].minDuration) < 0.2) {
      d += idx % 2 === 0 ? 0.3 : -0.15;
    }
    return clamp(Number(d.toFixed(2)), 2.4, 16);
  });

  // Scale toward targetSeconds while keeping total within ±25% and preserving reading floor
  const rawTotal = durations.reduce((a, b) => a + b, 0);
  const minTotal = params.targetSeconds * 0.78;
  const maxTotal = params.targetSeconds * 1.22;
  if (rawTotal < minTotal || rawTotal > maxTotal) {
    const clampedTarget = clamp(rawTotal, minTotal, maxTotal);
    const scale = clampedTarget / Math.max(1, rawTotal);
    durations = durations.map((d, idx) => {
      const readingFloor = probeWords[idx] / 3 + 0.65;
      const floorDur = Math.max(2.4, probeCompiled[idx].minDuration * 0.9, readingFloor);
      const scaled = clamp(Number((d * scale).toFixed(2)), floorDur, 16);
      return idx === 0 && probeCompiled[0].kind === 'hook'
        ? clamp(Math.max(scaled, readingFloor), 2.6, 4.2)
        : scaled;
    });
  }

  // 4) Final compile pass with settled durations, transitions, motion language & ink upgrade
  const finalCompiled = workingShots.map((shot, idx) =>
    compileShotToScene(shot, idx, {
      look: params.look,
      aspect: params.aspect,
      width: params.width,
      height: params.height,
      language: params.language,
      duration: durations[idx],
      artMap: params.artMap,
      usedComponents: params.usedComponents,
    })
  );

  const probeMeta: SceneDocument['meta'] = {
    title: 'Studio Edit',
    aspect: params.aspect,
    width: params.width,
    height: params.height,
    fps: 30,
    totalDuration: Number(durations.reduce((a, b) => a + b, 0).toFixed(2)),
    language: params.language,
    palette: [params.look.bg[0], params.look.accent, params.look.accent2, params.look.text],
    fontFamily: fontForLanguageAndLook(params.language, params.look),
    look: params.look.id,
  };

  const inkUpgradeLogs: string[] = [];
  let prevTransitionType: SceneTransition['type'] | undefined;

  const scenes: SceneItem[] = finalCompiled.map((c, idx) => {
    const transitionOut =
      idx === finalCompiled.length - 1
        ? { type: 'none' as const, duration: 0 }
        : pickTransition(prevTransitionType, idx);
    prevTransitionType = transitionOut.type;

    const camera =
      c.scene.camera && c.scene.camera.length > 0
        ? c.scene.camera
        : buildDefaultCamera(c.kind, c.scene.duration, idx);

    let workingScene: SceneItem = {
      ...c.scene,
      background: {
        ...c.scene.background,
        drift: true,
      },
      transitionOut,
      camera,
    };

    workingScene = attachDefaultUiCursorIfNeeded(
      workingScene,
      params.look,
      params.aspect,
      params.width,
      params.height,
      params.language
    );

    workingScene = ensureSceneMotionVariety(workingScene, idx).scene;

    const ink = measureInkCoverage(probeMeta, workingScene);
    if (ink < 0.16) {
      const upgraded = upgradeLowInkScene(workingScene, params.look, idx, params.width, params.height);
      workingScene = upgraded.scene;
      if (upgraded.actions.length > 0) {
        inkUpgradeLogs.push(
          `Scene ${idx + 1} (${c.kind}): ink ${(ink * 100).toFixed(1)}% -> ${upgraded.actions.join(', ')}`
        );
      }
    }

    return workingScene;
  });

  const textOnlyAfterPercent = computeTextOnlyPercent(scenes);

  return {
    shots: workingShots,
    compiled: finalCompiled,
    scenes,
    textOnlyBeforePercent,
    textOnlyAfterPercent,
    inkUpgradeLogs,
  };
}
