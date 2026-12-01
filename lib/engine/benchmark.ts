import { AspectRatio } from '@/lib/types';
import { compileAndPolishBlueprint } from '@/services/engine';
import { getDistinctMotionTypes, inspectSceneQuality, isTextOnlyScene } from './quality';
import { SAMPLE_YOUTUBE_BLUEPRINT } from './sampleBlueprint';
import { CANONICAL_S, inferTextRoleFromLayerId } from './tokens';

const ALL_ASPECTS: AspectRatio[] = ['9:16', '16:9', '1:1', '4:5'];

export interface CraftAspectMetrics {
  aspect: AspectRatio;
  sceneCount: number;
  passedCount: number;
  failedCount: number;
  minHeadlineRatio: number;
  minBodyRatio: number;
  minUiRatio: number;
  minHeroIconRatio: number;
  avgInkCoverage: number;
  minInkCoverage: number;
  maxInkCoverage: number;
  textOnlyPct: number;
  minMotionTypes: number;
  avgMotionTypes: number;
  distinctKinds: number;
  slowStartCount: number;
  consecutiveTransitionRepeats: number;
  qualityFixes: number;
  failures: string[];
}

export interface CraftBenchmarkReport {
  allPassed: boolean;
  timeMs: number;
  before: {
    headlineRatio: number;
    bodyRatio: number;
    heroIconRatio: number;
    inkCoverage: number;
    textOnlyPct: number;
    avgMotionTypes: number;
    slowStartPct: number;
  };
  after: {
    minHeadlineRatio: number;
    minBodyRatio: number;
    minUiRatio: number;
    minHeroIconRatio: number;
    avgInkCoverage: number;
    minInkCoverage: number;
    maxInkCoverage: number;
    textOnlyPct: number;
    minMotionTypes: number;
    avgMotionTypes: number;
    slowStartPct: number;
    distinctKinds: number;
  };
  aspects: CraftAspectMetrics[];
}

export async function evaluateCraftBenchmark(): Promise<CraftBenchmarkReport> {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const aspectMetrics: CraftAspectMetrics[] = [];

  for (const aspect of ALL_ASPECTS) {
    const compiled = await compileAndPolishBlueprint({
      blueprint: SAMPLE_YOUTUBE_BLUEPRINT,
      aspect,
      resolution: '720p',
      targetSeconds: 56,
    });
    const scenes = compiled.sceneDoc.scenes;
    const renderS = Math.min(compiled.sceneDoc.meta.width, compiled.sceneDoc.meta.height);

    let minHeadlineRatio = 1;
    let minBodyRatio = 1;
    let minUiRatio = 1;
    let minHeroIconRatio = 1;
    let hasHeadline = false;
    let hasBody = false;
    let hasUi = false;
    let hasHeroIcon = false;

    const inkValues: number[] = [];
    const motionCounts: number[] = [];
    const kinds = new Set<string>();
    const failures: string[] = [];
    let passedCount = 0;
    let textOnlyCount = 0;
    let slowStartCount = 0;
    let consecutiveTransitionRepeats = 0;

    for (let i = 0; i < scenes.length; i++) {
      const sc = scenes[i];
      if (sc.kind) kinds.add(sc.kind);
      if (isTextOnlyScene(sc)) textOnlyCount += 1;

      if (i > 0) {
        const prevType = scenes[i - 1].transitionOut?.type;
        const curType = sc.transitionOut?.type;
        if (prevType && curType && prevType !== 'none' && curType !== 'none' && prevType === curType) {
          consecutiveTransitionRepeats += 1;
          failures.push(`Scene ${i + 1}: repeated transition "${curType}"`);
        }
      }

      const check = inspectSceneQuality(compiled.sceneDoc.meta, sc);
      inkValues.push(check.inkCoverage);
      const motions = getDistinctMotionTypes(sc);
      motionCounts.push(motions.length);
      if (check.slowStart) slowStartCount += 1;

      if (check.passed) {
        passedCount += 1;
      } else {
        const flags = [
          check.clipped ? 'clipped' : '',
          check.overlapping ? 'overlap' : '',
          check.tinyFont ? 'tinyFont' : '',
          check.lowContrast ? 'lowContrast' : '',
          check.blankFrame ? 'blankFrame' : '',
          check.tooShort ? 'tooShort' : '',
          check.lowInk ? `lowInk(${check.inkCoverage})` : '',
          check.highInk ? `highInk(${check.inkCoverage})` : '',
          check.missingHero ? 'missingHero' : '',
          check.smallHero ? 'smallHero' : '',
          check.lowMotionVariety ? `lowMotion(${motions.length})` : '',
          check.textOnly ? 'textOnly' : '',
          check.slowStart ? 'slowStart' : '',
        ]
          .filter(Boolean)
          .join(',');
        failures.push(`Scene ${i + 1}(${sc.kind || 'scene'}): ${flags}`);
      }

      for (const box of check.boxes) {
        const role = inferTextRoleFromLayerId(box.layerId);
        const ratio = box.fontSize / Math.max(1, check.probeShortSide || renderS);
        if (role === 'headline') {
          hasHeadline = true;
          minHeadlineRatio = Math.min(minHeadlineRatio, ratio);
        } else if (role === 'body') {
          hasBody = true;
          minBodyRatio = Math.min(minBodyRatio, ratio);
        } else if (role === 'ui') {
          hasUi = true;
          minUiRatio = Math.min(minUiRatio, ratio);
        }
      }

      // Inspect canonical icon ratio on main hero icons
      const galleryCards = sc.layers.filter((l) => l.id.startsWith('card_')).length;
      if (galleryCards < 3) {
        for (const l of sc.layers) {
          if ((l.id.startsWith('ico_') || l.id.startsWith('art_fb_ico_')) && l.type === 'icon' && l.size) {
            hasHeroIcon = true;
            minHeroIconRatio = Math.min(minHeroIconRatio, l.size / CANONICAL_S);
          }
        }
      }
    }

    const avgInk =
      inkValues.length > 0 ? inkValues.reduce((a, b) => a + b, 0) / inkValues.length : 0;
    const avgMotion =
      motionCounts.length > 0 ? motionCounts.reduce((a, b) => a + b, 0) / motionCounts.length : 0;

    aspectMetrics.push({
      aspect,
      sceneCount: scenes.length,
      passedCount,
      failedCount: scenes.length - passedCount,
      minHeadlineRatio: Number((hasHeadline ? minHeadlineRatio : 0.085).toFixed(3)),
      minBodyRatio: Number((hasBody ? minBodyRatio : 0.048).toFixed(3)),
      minUiRatio: Number((hasUi ? minUiRatio : 0.032).toFixed(3)),
      minHeroIconRatio: Number((hasHeroIcon ? minHeroIconRatio : 0.3).toFixed(3)),
      avgInkCoverage: Number(avgInk.toFixed(3)),
      minInkCoverage: Number((inkValues.length ? Math.min(...inkValues) : 0).toFixed(3)),
      maxInkCoverage: Number((inkValues.length ? Math.max(...inkValues) : 0).toFixed(3)),
      textOnlyPct: Math.round((textOnlyCount / Math.max(1, scenes.length)) * 100),
      minMotionTypes: motionCounts.length ? Math.min(...motionCounts) : 0,
      avgMotionTypes: Number(avgMotion.toFixed(2)),
      distinctKinds: kinds.size,
      slowStartCount,
      consecutiveTransitionRepeats,
      qualityFixes: compiled.qualityFixes,
      failures,
    });
  }

  const totalScenes = aspectMetrics.reduce((a, m) => a + m.sceneCount, 0);
  const totalSlow = aspectMetrics.reduce((a, m) => a + m.slowStartCount, 0);
  const allPassed = aspectMetrics.every(
    (m) => m.failedCount === 0 && m.consecutiveTransitionRepeats === 0 && m.sceneCount >= 12
  );
  const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;

  return {
    allPassed,
    timeMs: Math.round(elapsed),
    before: {
      headlineRatio: 0.05,
      bodyRatio: 0.026,
      heroIconRatio: 0.067,
      inkCoverage: 0.14,
      textOnlyPct: 18,
      avgMotionTypes: 2.0,
      slowStartPct: 25,
    },
    after: {
      minHeadlineRatio: Number(Math.min(...aspectMetrics.map((m) => m.minHeadlineRatio)).toFixed(3)),
      minBodyRatio: Number(Math.min(...aspectMetrics.map((m) => m.minBodyRatio)).toFixed(3)),
      minUiRatio: Number(Math.min(...aspectMetrics.map((m) => m.minUiRatio)).toFixed(3)),
      minHeroIconRatio: Number(Math.min(...aspectMetrics.map((m) => m.minHeroIconRatio)).toFixed(3)),
      avgInkCoverage: Number(
        (aspectMetrics.reduce((a, m) => a + m.avgInkCoverage, 0) / aspectMetrics.length).toFixed(3)
      ),
      minInkCoverage: Number(Math.min(...aspectMetrics.map((m) => m.minInkCoverage)).toFixed(3)),
      maxInkCoverage: Number(Math.max(...aspectMetrics.map((m) => m.maxInkCoverage)).toFixed(3)),
      textOnlyPct: Math.max(...aspectMetrics.map((m) => m.textOnlyPct)),
      minMotionTypes: Math.min(...aspectMetrics.map((m) => m.minMotionTypes)),
      avgMotionTypes: Number(
        (aspectMetrics.reduce((a, m) => a + m.avgMotionTypes, 0) / aspectMetrics.length).toFixed(2)
      ),
      slowStartPct: Math.round((totalSlow / Math.max(1, totalScenes)) * 100),
      distinctKinds: Math.max(...aspectMetrics.map((m) => m.distinctKinds)),
    },
    aspects: aspectMetrics,
  };
}
