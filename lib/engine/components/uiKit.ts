import { SceneLayer } from '@/lib/sceneSchema';
import {
  CORNER_RADIUS_PILL_TOKEN,
  CORNER_RADIUS_SM_TOKEN,
  CORNER_RADIUS_TOKEN,
  HERO_TOKENS,
  STROKE_THIN_TOKEN,
  STROKE_TOKEN,
  layerPx,
  layerStroke,
} from '../tokens';
import { Box, ComponentCompileContext, ComponentOutput } from '../types';
import {
  aspectY,
  boxCenter,
  clamp,
  ensureReadableColor,
  estimateWords,
  makeTextLayer,
  nextId,
  normalizeIconName,
  trackComponent,
} from './helpers';

export function compileUiShellChrome(
  kind: 'phone' | 'browser' | 'window',
  p: Record<string, unknown>,
  box: Box,
  ctx: ComponentCompileContext
): { layers: SceneLayer[]; innerBox: Box; readingWords: number } {
  trackComponent(ctx, kind);
  const { cx, cy } = boxCenter(box);
  const start = ctx.delay;
  const layers: SceneLayer[] = [];
  let words = 0;

  if (kind === 'phone') {
    const phoneW = Math.min(box.w, Math.max(box.w * 0.86, HERO_TOKENS.uiFrameMinWidthFrac));
    const phoneH = Math.min(box.h, 0.62);
    const phoneTop = cy - phoneH / 2;
    const phoneX = cx - phoneW / 2;
    layers.push({
      id: nextId(ctx, 'phone_shell'),
      type: 'shape',
      shape: 'roundRect',
      x: cx,
      y: cy,
      w: phoneW,
      h: phoneH,
      radius: layerPx(CORNER_RADIUS_TOKEN * 1.15),
      fill: ctx.look.surface,
      stroke: ctx.look.line,
      strokeWidth: layerStroke(STROKE_TOKEN),
      anchor: 'center',
      start,
      end: ctx.duration,
      animations: [{ preset: 'popIn', start, duration: 0.4, easing: 'backOut' }],
    });
    layers.push({
      id: nextId(ctx, 'phone_notch'),
      type: 'shape',
      shape: 'roundRect',
      x: cx,
      y: phoneTop + 0.025,
      w: phoneW * 0.28,
      h: 0.016,
      radius: layerPx(CORNER_RADIUS_PILL_TOKEN),
      fill: ctx.look.bg[0],
      anchor: 'center',
      start: start + 0.05,
      end: ctx.duration,
      animations: [{ preset: 'fadeIn', start: start + 0.05, duration: 0.25, easing: 'easeOut' }],
    });
    return {
      layers,
      innerBox: {
        x: phoneX + phoneW * 0.06,
        y: phoneTop + 0.054,
        w: phoneW * 0.88,
        h: Math.max(0.16, phoneH - 0.084),
      },
      readingWords: 0,
    };
  }

  // Browser or Window chrome
  const shellW = Math.min(box.w, Math.max(box.w * 0.92, HERO_TOKENS.uiFrameMinWidthFrac + 0.04));
  const shellH = Math.min(box.h, 0.6);
  const shellX = cx - shellW / 2;
  const shellTop = cy - shellH / 2;
  layers.push({
    id: nextId(ctx, `${kind}_shell`),
    type: 'shape',
    shape: 'roundRect',
    x: cx,
    y: cy,
    w: shellW,
    h: shellH,
    radius: layerPx(CORNER_RADIUS_TOKEN),
    fill: ctx.look.surface,
    stroke: ctx.look.line,
    strokeWidth: layerStroke(STROKE_THIN_TOKEN),
    anchor: 'center',
    start,
    end: ctx.duration,
    animations: [{ preset: 'popIn', start, duration: 0.4, easing: 'backOut' }],
  });

  const barH = Math.min(0.068, shellH * 0.14);
  layers.push({
    id: nextId(ctx, `${kind}_top`),
    type: 'shape',
    shape: 'roundRect',
    x: cx,
    y: shellTop + barH / 2 + 0.008,
    w: shellW - 0.016,
    h: barH,
    radius: layerPx(CORNER_RADIUS_SM_TOKEN),
    fill: ctx.look.surfaceAlt,
    anchor: 'center',
    start: start + 0.04,
    end: ctx.duration,
    animations: [{ preset: 'fadeIn', start: start + 0.04, duration: 0.25, easing: 'easeOut' }],
  });

  const dotColors = ['#F87171', '#FBBF24', '#34D399'];
  dotColors.forEach((col, i) => {
    layers.push({
      id: nextId(ctx, `${kind}_dot`),
      type: 'shape',
      shape: 'circle',
      x: shellX + 0.032 + i * 0.022,
      y: shellTop + barH / 2 + 0.008,
      w: 0.014,
      h: aspectY(0.014, ctx.width, ctx.height),
      fill: col,
      anchor: 'center',
      start: start + 0.06,
      end: ctx.duration,
      animations: [{ preset: 'fadeIn', start: start + 0.06, duration: 0.2, easing: 'easeOut' }],
    });
  });

  const barTitle = String(
    p.url || p.title || (kind === 'browser' ? 'studio.creator.app' : 'Creator Workspace')
  ).slice(0, 36);
  words += estimateWords(barTitle);
  layers.push(
    makeTextLayer(ctx, {
      idPrefix: `${kind}_url`,
      text: barTitle,
      box: {
        x: shellX + 0.105,
        y: shellTop + 0.008,
        w: Math.max(0.18, shellW - 0.13),
        h: barH,
      },
      role: 'ui',
      fontWeight: '600',
      color: ctx.look.muted,
      align: 'left',
      start: start + 0.08,
      preset: 'fadeIn',
      bgForContrast: ctx.look.surfaceAlt,
    })
  );

  return {
    layers,
    innerBox: {
      x: shellX + 0.024,
      y: shellTop + barH + 0.024,
      w: Math.max(0.18, shellW - 0.048),
      h: Math.max(0.16, shellH - barH - 0.044),
    },
    readingWords: words,
  };
}

export function compileUiComponent(
  name: string,
  p: Record<string, unknown>,
  box: Box,
  ctx: ComponentCompileContext,
  nodeId?: string
): ComponentOutput | null {
  const { cx, cy } = boxCenter(box);
  const start = ctx.delay;
  const clickT = nodeId ? ctx.screenState?.clickedTargets.get(nodeId) : undefined;
  const typingTarget = nodeId ? ctx.screenState?.typingTargets.get(nodeId) : undefined;

  switch (name) {
    case 'app-bar': {
      trackComponent(ctx, 'app-bar');
      const title = String(p.title || p.text || 'Studio');
      const layers: SceneLayer[] = [
        {
          id: nextId(ctx, 'appbar_bg'),
          type: 'shape',
          shape: 'roundRect',
          x: cx,
          y: cy,
          w: box.w,
          h: Math.min(box.h, 0.09),
          radius: layerPx(CORNER_RADIUS_SM_TOKEN),
          fill: ctx.look.surfaceAlt,
          stroke: ctx.look.line,
          strokeWidth: layerStroke(STROKE_THIN_TOKEN),
          anchor: 'center',
          start,
          end: ctx.duration,
          animations: [{ preset: 'fadeIn', start, duration: 0.3, easing: 'easeOut' }],
        },
        makeTextLayer(ctx, {
          idPrefix: 'appbar_t',
          text: title,
          box: { x: box.x + 0.03, y: box.y, w: Math.max(0.2, box.w - 0.12), h: box.h },
          role: 'ui',
          fontWeight: '700',
          color: ctx.look.text,
          align: 'left',
          start: start + 0.05,
          preset: 'slideRight',
          bgForContrast: ctx.look.surfaceAlt,
        }),
        {
          id: nextId(ctx, 'appbar_ico'),
          type: 'icon',
          name: normalizeIconName(p.icon || 'user'),
          size: layerPx(HERO_TOKENS.uiIcon),
          color: ctx.look.accent,
          x: box.x + box.w - 0.045,
          y: cy,
          anchor: 'center',
          start: start + 0.08,
          end: ctx.duration,
          animations: [{ preset: 'popIn', start: start + 0.08, duration: 0.25, easing: 'backOut' }],
        },
      ];
      return { layers, minDuration: 1.8, readingWords: estimateWords(title) };
    }

    case 'button': {
      trackComponent(ctx, 'button');
      const label = String(p.text || p.label || 'Create Channel').slice(0, 28);
      const isSecondary = p.kind === 'secondary';
      const fill = isSecondary ? ctx.look.surfaceAlt : ctx.look.accent;
      const btnW = clamp(Math.min(box.w, Math.max(0.32, label.length * 0.022 + 0.16)), 0.26, box.w);
      const btnH = clamp(Math.min(box.h * 0.88, 0.092), 0.056, 0.105);
      const anims: SceneLayer['animations'] = [
        { preset: 'popIn', start, duration: 0.35, easing: 'backOut' },
      ];
      if (clickT !== undefined) {
        anims.push({ preset: 'press', start: clickT, duration: 0.32, easing: 'easeInOut' });
      }
      return {
        layers: [
          {
            id: nextId(ctx, 'btn_bg'),
            type: 'shape',
            shape: 'roundRect',
            x: cx,
            y: cy,
            w: btnW,
            h: btnH,
            radius: layerPx(CORNER_RADIUS_PILL_TOKEN),
            fill,
            stroke: isSecondary ? ctx.look.line : undefined,
            strokeWidth: isSecondary ? layerStroke(STROKE_THIN_TOKEN) : 0,
            anchor: 'center',
            start,
            end: ctx.duration,
            animations: anims,
          },
          makeTextLayer(ctx, {
            idPrefix: 'btn_lbl',
            text: label,
            box: { x: cx - btnW * 0.45, y: cy - btnH * 0.42, w: btnW * 0.9, h: btnH * 0.84 },
            role: 'ui',
            fontWeight: '800',
            color: isSecondary ? ctx.look.text : ensureReadableColor('#0B0B10', fill, 4.5, '#111827'),
            align: 'center',
            start: start + 0.04,
            preset: 'fadeIn',
            bgForContrast: fill,
          }),
        ],
        minDuration: 2.0,
        readingWords: estimateWords(label),
      };
    }

    case 'input':
    case 'search-bar': {
      trackComponent(ctx, name);
      const placeholder = String(p.placeholder || p.label || 'Type here...');
      const typed = typingTarget?.text || (typeof p.text === 'string' ? p.text : '');
      const display = typed || placeholder;
      const boxH = clamp(Math.min(box.h * 0.88, 0.092), 0.056, 0.105);
      const typeStart = typingTarget?.t ?? start + 0.15;
      return {
        layers: [
          {
            id: nextId(ctx, 'inp_bg'),
            type: 'shape',
            shape: 'roundRect',
            x: cx,
            y: cy,
            w: box.w,
            h: boxH,
            radius: layerPx(name === 'search-bar' ? CORNER_RADIUS_PILL_TOKEN : CORNER_RADIUS_SM_TOKEN),
            fill: ctx.look.bg[0],
            stroke: typingTarget ? ctx.look.accent : ctx.look.line,
            strokeWidth: layerStroke(typingTarget ? STROKE_TOKEN * 0.7 : STROKE_THIN_TOKEN),
            anchor: 'center',
            start,
            end: ctx.duration,
            animations: [{ preset: 'fadeIn', start, duration: 0.3, easing: 'easeOut' }],
          },
          ...(name === 'search-bar'
            ? [
                {
                  id: nextId(ctx, 'srch_ico'),
                  type: 'icon' as const,
                  name: 'question',
                  size: layerPx(HERO_TOKENS.badgeIcon),
                  color: ctx.look.muted,
                  x: box.x + 0.04,
                  y: cy,
                  anchor: 'center' as const,
                  start,
                  end: ctx.duration,
                  animations: [{ preset: 'fadeIn' as const, start, duration: 0.25, easing: 'easeOut' as const }],
                },
              ]
            : []),
          makeTextLayer(ctx, {
            idPrefix: 'inp_txt',
            text: display,
            box: {
              x: box.x + (name === 'search-bar' ? 0.075 : 0.025),
              y: cy - boxH * 0.42,
              w: Math.max(0.2, box.w - (name === 'search-bar' ? 0.1 : 0.05)),
              h: boxH * 0.84,
            },
            role: 'ui',
            fontWeight: typed ? '600' : '500',
            color: typed ? ctx.look.text : ctx.look.muted,
            align: 'left',
            start: typed ? typeStart : start + 0.06,
            preset: typed ? 'typewriter' : 'fadeIn',
            bgForContrast: ctx.look.bg[0],
          }),
        ],
        minDuration: typed ? 2.8 : 2.0,
        readingWords: estimateWords(display),
      };
    }

    case 'toggle': {
      trackComponent(ctx, 'toggle');
      const label = String(p.label || p.text || 'Enable feature');
      const checked = p.checked !== false;
      const trackW = 0.115;
      const trackH = Math.min(0.055, box.h * 0.7);
      const trackX = box.x + box.w - trackW / 2 - 0.015;
      const knobX = checked ? trackX + trackW * 0.24 : trackX - trackW * 0.24;
      return {
        layers: [
          makeTextLayer(ctx, {
            idPrefix: 'tog_lbl',
            text: label,
            box: { x: box.x, y: box.y, w: Math.max(0.2, box.w - trackW - 0.03), h: box.h },
            role: 'ui',
            fontWeight: '600',
            color: ctx.look.text,
            align: 'left',
            start,
            preset: 'slideRight',
          }),
          {
            id: nextId(ctx, 'tog_trk'),
            type: 'shape',
            shape: 'roundRect',
            x: trackX,
            y: cy,
            w: trackW,
            h: trackH,
            radius: layerPx(CORNER_RADIUS_PILL_TOKEN),
            fill: checked ? ctx.look.accent : ctx.look.surfaceAlt,
            stroke: ctx.look.line,
            strokeWidth: layerStroke(STROKE_THIN_TOKEN),
            anchor: 'center',
            start,
            end: ctx.duration,
            animations: [{ preset: 'fadeIn', start, duration: 0.25, easing: 'easeOut' }],
          },
          {
            id: nextId(ctx, 'tog_knob'),
            type: 'shape',
            shape: 'circle',
            x: knobX,
            y: cy,
            w: trackH * 0.72,
            h: aspectY(trackH * 0.72, ctx.width, ctx.height),
            fill: '#FFFFFF',
            anchor: 'center',
            start: start + 0.08,
            end: ctx.duration,
            animations: [{ preset: 'popIn', start: start + 0.08, duration: 0.25, easing: 'backOut' }],
          },
        ],
        minDuration: 1.8,
        readingWords: estimateWords(label),
      };
    }

    case 'tabs': {
      trackComponent(ctx, 'tabs');
      const tabs = Array.isArray(p.tabs)
        ? p.tabs.slice(0, 4).map(String)
        : Array.isArray(p.items)
          ? p.items.slice(0, 4).map((it) => (typeof it === 'string' ? it : String((it as Record<string, unknown>)?.label || it)))
          : ['Home', 'Videos', 'About'];
      const activeIdx = clamp(Number(p.active) || 0, 0, Math.max(0, tabs.length - 1));
      const colW = box.w / Math.max(1, tabs.length);
      const layers: SceneLayer[] = [];
      let words = 0;

      tabs.forEach((tab, idx) => {
        words += estimateWords(tab);
        const isActive = idx === activeIdx;
        const tx = box.x + idx * colW;
        if (isActive) {
          layers.push({
            id: nextId(ctx, 'tab_act'),
            type: 'shape',
            shape: 'roundRect',
            x: tx + colW / 2,
            y: cy,
            w: colW * 0.9,
            h: Math.min(box.h * 0.85, 0.072),
            radius: layerPx(CORNER_RADIUS_SM_TOKEN),
            fill: ctx.look.accent,
            anchor: 'center',
            start,
            end: ctx.duration,
            animations: [{ preset: 'popIn', start, duration: 0.3, easing: 'backOut' }],
          });
        }
        layers.push(
          makeTextLayer(ctx, {
            idPrefix: 'tab_txt',
            text: tab,
            box: { x: tx + 0.01, y: box.y, w: Math.max(0.08, colW - 0.02), h: box.h },
            role: 'ui',
            fontWeight: isActive ? '800' : '600',
            color: isActive ? ensureReadableColor('#0B0B10', ctx.look.accent, 4.5, '#111827') : ctx.look.muted,
            align: 'center',
            start: start + idx * 0.05,
            preset: 'fadeIn',
            bgForContrast: isActive ? ctx.look.accent : ctx.look.surface,
          })
        );
      });
      return { layers, minDuration: 1.8, readingWords: words };
    }

    case 'profile': {
      trackComponent(ctx, 'profile');
      const title = String(p.title || p.name || 'Your Channel');
      const sub = String(p.handle || p.sub || p.subscribers || '@creator · Ready to launch');
      const btnText = String(p.button || 'Customize');
      const bannerH = Math.min(box.h * 0.28, 0.14);
      const avatarY = box.y + bannerH + 0.06;
      const btnW = Math.min(box.w * 0.84, 0.48);
      const btnH = 0.072;
      const btnCenterY = Math.max(box.y + bannerH + 0.18, box.y + box.h - 0.04);
      const layers: SceneLayer[] = [
        {
          id: nextId(ctx, 'prof_ban'),
          type: 'shape',
          shape: 'roundRect',
          x: cx,
          y: box.y + bannerH / 2,
          w: box.w,
          h: bannerH,
          radius: layerPx(CORNER_RADIUS_SM_TOKEN),
          gradient: { colors: [ctx.look.accent, ctx.look.accent2], angle: 120 },
          anchor: 'center',
          start,
          end: ctx.duration,
          animations: [{ preset: 'fadeIn', start, duration: 0.35, easing: 'easeOut' }],
        },
        {
          id: nextId(ctx, 'prof_av'),
          type: 'shape',
          shape: 'circle',
          x: box.x + 0.085,
          y: avatarY,
          w: 0.11,
          h: aspectY(0.11, ctx.width, ctx.height),
          fill: ctx.look.surfaceAlt,
          stroke: ctx.look.bg[0],
          strokeWidth: layerStroke(STROKE_TOKEN),
          anchor: 'center',
          start: start + 0.08,
          end: ctx.duration,
          animations: [{ preset: 'popIn', start: start + 0.08, duration: 0.35, easing: 'backOut' }],
        },
        {
          id: nextId(ctx, 'prof_ico'),
          type: 'icon',
          name: 'user',
          size: layerPx(HERO_TOKENS.uiIcon * 1.25),
          color: ctx.look.accent,
          x: box.x + 0.085,
          y: avatarY,
          anchor: 'center',
          start: start + 0.1,
          end: ctx.duration,
          animations: [{ preset: 'popIn', start: start + 0.1, duration: 0.3, easing: 'backOut' }],
        },
        makeTextLayer(ctx, {
          idPrefix: 'prof_name',
          text: title,
          box: { x: box.x + 0.16, y: box.y + bannerH + 0.012, w: Math.max(0.22, box.w - 0.18), h: 0.056 },
          role: 'body',
          fontWeight: '800',
          color: ctx.look.text,
          align: 'left',
          start: start + 0.12,
          preset: 'slideRight',
          bgForContrast: ctx.look.surface,
        }),
        makeTextLayer(ctx, {
          idPrefix: 'prof_sub',
          text: sub,
          box: { x: box.x + 0.16, y: box.y + bannerH + 0.076, w: Math.max(0.22, box.w - 0.18), h: 0.05 },
          role: 'ui',
          fontWeight: '500',
          color: ctx.look.muted,
          align: 'left',
          start: start + 0.16,
          preset: 'fadeIn',
          bgForContrast: ctx.look.surface,
        }),
        {
          id: nextId(ctx, 'prof_btn'),
          type: 'shape',
          shape: 'roundRect',
          x: cx,
          y: btnCenterY,
          w: btnW,
          h: btnH,
          radius: layerPx(CORNER_RADIUS_PILL_TOKEN),
          fill: ctx.look.accent,
          anchor: 'center',
          start: start + 0.2,
          end: ctx.duration,
          animations: [
            { preset: 'popIn', start: start + 0.2, duration: 0.3, easing: 'backOut' },
            ...(clickT !== undefined ? [{ preset: 'press' as const, start: clickT, duration: 0.3, easing: 'easeInOut' as const }] : []),
          ],
        },
        makeTextLayer(ctx, {
          idPrefix: 'prof_btnt',
          text: btnText,
          box: { x: cx - btnW * 0.45, y: btnCenterY - btnH * 0.46, w: btnW * 0.9, h: btnH * 0.92 },
          role: 'ui',
          fontWeight: '800',
          color: ensureReadableColor('#0B0B10', ctx.look.accent, 4.5, '#111827'),
          align: 'center',
          start: start + 0.22,
          preset: 'fadeIn',
          bgForContrast: ctx.look.accent,
        }),
      ];
      return { layers, minDuration: 2.8, readingWords: estimateWords(`${title} ${sub} ${btnText}`) };
    }

    case 'video-card': {
      trackComponent(ctx, 'video-card');
      const title = String(p.title || 'How to Stand Out Fast');
      const meta = String(p.meta || p.sub || '12K views · 2 hours ago');
      const thumbH = box.h * 0.58;
      const thumbY = box.y + thumbH / 2;
      return {
        layers: [
          {
            id: nextId(ctx, 'vc_thumb'),
            type: 'shape',
            shape: 'roundRect',
            x: cx,
            y: thumbY,
            w: box.w,
            h: thumbH,
            radius: layerPx(CORNER_RADIUS_TOKEN),
            gradient: { colors: [ctx.look.surfaceAlt, ctx.look.accent2], angle: 140 },
            stroke: ctx.look.line,
            strokeWidth: layerStroke(STROKE_THIN_TOKEN),
            anchor: 'center',
            start,
            end: ctx.duration,
            animations: [{ preset: 'popIn', start, duration: 0.4, easing: 'backOut' }],
          },
          {
            id: nextId(ctx, 'vc_playbg'),
            type: 'shape',
            shape: 'roundRect',
            x: cx,
            y: thumbY,
            w: 0.14,
            h: 0.095,
            radius: layerPx(CORNER_RADIUS_SM_TOKEN),
            fill: ctx.look.accent,
            anchor: 'center',
            start: start + 0.1,
            end: ctx.duration,
            animations: [{ preset: 'popIn', start: start + 0.1, duration: 0.3, easing: 'backOut' }],
          },
          {
            id: nextId(ctx, 'vc_playico'),
            type: 'icon',
            name: 'play',
            size: layerPx(HERO_TOKENS.uiIcon * 1.4),
            color: ensureReadableColor('#0B0B10', ctx.look.accent, 4.5, '#111827'),
            x: cx,
            y: thumbY,
            anchor: 'center',
            start: start + 0.12,
            end: ctx.duration,
            animations: [{ preset: 'popIn', start: start + 0.12, duration: 0.25, easing: 'backOut' }],
          },
          makeTextLayer(ctx, {
            idPrefix: 'vc_t',
            text: title,
            box: { x: box.x, y: box.y + thumbH + 0.02, w: box.w, h: box.h * 0.22 },
            role: 'body',
            fontWeight: '700',
            color: ctx.look.text,
            align: 'left',
            start: start + 0.16,
            preset: 'slideUp',
          }),
          makeTextLayer(ctx, {
            idPrefix: 'vc_m',
            text: meta,
            box: { x: box.x, y: box.y + thumbH + box.h * 0.24, w: box.w, h: box.h * 0.16 },
            role: 'ui',
            fontWeight: '500',
            color: ctx.look.muted,
            align: 'left',
            start: start + 0.2,
            preset: 'fadeIn',
          }),
        ],
        minDuration: 2.8,
        readingWords: estimateWords(`${title} ${meta}`),
      };
    }

    case 'thumbnail-compare': {
      trackComponent(ctx, 'thumbnail-compare');
      const left = (typeof p.left === 'object' && p.left ? p.left : {}) as Record<string, unknown>;
      const right = (typeof p.right === 'object' && p.right ? p.right : {}) as Record<string, unknown>;
      const weakTitle = String(left.title || 'Weak Thumbnail');
      const strongTitle = String(right.title || 'High-CTR Thumbnail');
      const isPortrait = ctx.width < ctx.height;
      const cardCapH = Math.min(box.h * 0.42, 0.24);
      const b1: Box = isPortrait
        ? { x: box.x + 0.02, y: box.y + 0.01, w: box.w - 0.04, h: cardCapH }
        : { x: box.x, y: box.y + Math.max(0, (box.h - Math.min(box.h, 0.42)) / 2), w: box.w * 0.44, h: Math.min(box.h, 0.42) };
      const b2: Box = isPortrait
        ? { x: box.x + 0.02, y: box.y + cardCapH + 0.04, w: box.w - 0.04, h: cardCapH }
        : { x: box.x + box.w * 0.56, y: box.y + Math.max(0, (box.h - Math.min(box.h, 0.42)) / 2), w: box.w * 0.44, h: Math.min(box.h, 0.42) };

      return {
        layers: [
          {
            id: nextId(ctx, 'tc_l'),
            type: 'shape',
            shape: 'roundRect',
            x: b1.x + b1.w / 2,
            y: b1.y + b1.h / 2,
            w: b1.w,
            h: b1.h,
            radius: layerPx(CORNER_RADIUS_TOKEN),
            fill: ctx.look.surface,
            stroke: '#EF4444',
            strokeWidth: layerStroke(STROKE_THIN_TOKEN),
            anchor: 'center',
            start,
            end: ctx.duration,
            animations: [{ preset: 'slideLeft', start, duration: 0.4, easing: 'easeOut' }],
          },
          {
            id: nextId(ctx, 'tc_lx'),
            type: 'icon',
            name: 'cross',
            size: layerPx(0.08),
            color: '#EF4444',
            x: b1.x + b1.w / 2,
            y: b1.y + b1.h * 0.3,
            anchor: 'center',
            start: start + 0.1,
            end: ctx.duration,
            animations: [{ preset: 'popIn', start: start + 0.1, duration: 0.3, easing: 'backOut' }],
          },
          makeTextLayer(ctx, {
            idPrefix: 'tc_lt',
            text: weakTitle,
            box: { x: b1.x + 0.02, y: b1.y + b1.h * 0.5, w: b1.w - 0.04, h: b1.h * 0.44 },
            role: 'body',
            fontWeight: '700',
            color: ctx.look.text,
            align: 'center',
            start: start + 0.14,
            preset: 'slideUp',
            bgForContrast: ctx.look.surface,
          }),
          {
            id: nextId(ctx, 'tc_r'),
            type: 'shape',
            shape: 'roundRect',
            x: b2.x + b2.w / 2,
            y: b2.y + b2.h / 2,
            w: b2.w,
            h: b2.h,
            radius: layerPx(CORNER_RADIUS_TOKEN),
            fill: ctx.look.surfaceAlt,
            stroke: '#10B981',
            strokeWidth: layerStroke(STROKE_TOKEN * 0.7),
            anchor: 'center',
            start: start + 0.16,
            end: ctx.duration,
            animations: [{ preset: 'slideRight', start: start + 0.16, duration: 0.4, easing: 'easeOut' }],
          },
          {
            id: nextId(ctx, 'tc_rc'),
            type: 'icon',
            name: 'check',
            size: layerPx(0.08),
            color: '#10B981',
            x: b2.x + b2.w / 2,
            y: b2.y + b2.h * 0.3,
            anchor: 'center',
            start: start + 0.22,
            end: ctx.duration,
            animations: [{ preset: 'popIn', start: start + 0.22, duration: 0.3, easing: 'backOut' }],
          },
          makeTextLayer(ctx, {
            idPrefix: 'tc_rt',
            text: strongTitle,
            box: { x: b2.x + 0.02, y: b2.y + b2.h * 0.5, w: b2.w - 0.04, h: b2.h * 0.44 },
            role: 'body',
            fontWeight: '800',
            color: ctx.look.accent,
            align: 'center',
            start: start + 0.26,
            preset: 'slideUp',
            bgForContrast: ctx.look.surfaceAlt,
          }),
        ],
        minDuration: 3.0,
        readingWords: estimateWords(`${weakTitle} ${strongTitle}`),
      };
    }

    case 'list':
    case 'settings-panel': {
      trackComponent(ctx, name);
      const rawItems = Array.isArray(p.items)
        ? p.items.slice(0, 4)
        : [
            { title: 'Channel Name', sub: 'Clear & memorable' },
            { title: 'Profile Photo', sub: 'High contrast icon' },
            { title: 'Description', sub: 'Who this helps' },
          ];
      const rowH = box.h / Math.max(1, rawItems.length);
      const layers: SceneLayer[] = [];
      let words = 0;

      rawItems.forEach((raw, idx) => {
        const o = (typeof raw === 'object' && raw ? raw : { title: String(raw) }) as Record<string, unknown>;
        const title = String(o.title || o.label || o.text || `Item ${idx + 1}`);
        const sub = typeof o.sub === 'string' ? o.sub : typeof o.desc === 'string' ? o.desc : '';
        words += estimateWords(title) + estimateWords(sub);
        const ry = box.y + idx * rowH;
        const delay = start + idx * 0.12;

        layers.push({
          id: nextId(ctx, 'lst_bg'),
          type: 'shape',
          shape: 'roundRect',
          x: cx,
          y: ry + rowH / 2,
          w: box.w,
          h: rowH * 0.84,
          radius: layerPx(CORNER_RADIUS_SM_TOKEN),
          fill: ctx.look.surfaceAlt,
          stroke: ctx.look.line,
          strokeWidth: layerStroke(STROKE_THIN_TOKEN),
          anchor: 'center',
          start: delay,
          end: ctx.duration,
          animations: [{ preset: 'slideRight', start: delay, duration: 0.3, easing: 'easeOut' }],
        });
        layers.push({
          id: nextId(ctx, 'lst_ico'),
          type: 'icon',
          name: normalizeIconName(o.icon || (name === 'settings-panel' ? 'check' : 'sparkles')),
          size: layerPx(HERO_TOKENS.uiIcon),
          color: ctx.look.accent,
          x: box.x + 0.045,
          y: ry + rowH / 2,
          anchor: 'center',
          start: delay + 0.04,
          end: ctx.duration,
          animations: [{ preset: 'popIn', start: delay + 0.04, duration: 0.25, easing: 'backOut' }],
        });
        layers.push(
          makeTextLayer(ctx, {
            idPrefix: 'lst_t',
            text: sub ? `${title} · ${sub}` : title,
            box: { x: box.x + 0.095, y: ry, w: Math.max(0.2, box.w - 0.12), h: rowH },
            role: 'ui',
            fontWeight: '600',
            color: ctx.look.text,
            align: 'left',
            start: delay + 0.06,
            preset: 'slideRight',
            bgForContrast: ctx.look.surfaceAlt,
          })
        );
      });
      return { layers, minDuration: 2.8, readingWords: words };
    }

    case 'notification': {
      trackComponent(ctx, 'notification');
      const title = String(p.title || 'New Milestone!');
      const text = String(p.text || p.sub || 'Channel setup complete');
      return {
        layers: [
          {
            id: nextId(ctx, 'notif_bg'),
            type: 'shape',
            shape: 'roundRect',
            x: cx,
            y: cy,
            w: box.w,
            h: Math.min(box.h, 0.15),
            radius: layerPx(CORNER_RADIUS_TOKEN),
            fill: ctx.look.surfaceAlt,
            stroke: ctx.look.accent,
            strokeWidth: layerStroke(STROKE_THIN_TOKEN),
            anchor: 'center',
            start,
            end: ctx.duration,
            animations: [{ preset: 'slideDown', start, duration: 0.4, easing: 'backOut' }],
          },
          {
            id: nextId(ctx, 'notif_ico'),
            type: 'icon',
            name: normalizeIconName(p.icon || 'sparkles'),
            size: layerPx(HERO_TOKENS.uiIcon * 1.2),
            color: ctx.look.accent,
            x: box.x + 0.05,
            y: cy,
            anchor: 'center',
            start: start + 0.05,
            end: ctx.duration,
            animations: [{ preset: 'popIn', start: start + 0.05, duration: 0.3, easing: 'backOut' }],
          },
          makeTextLayer(ctx, {
            idPrefix: 'notif_txt',
            text: `${title} — ${text}`,
            box: { x: box.x + 0.098, y: box.y, w: Math.max(0.2, box.w - 0.12), h: box.h },
            role: 'ui',
            fontWeight: '700',
            color: ctx.look.text,
            align: 'left',
            start: start + 0.08,
            preset: 'slideRight',
            bgForContrast: ctx.look.surfaceAlt,
          }),
        ],
        minDuration: 2.2,
        readingWords: estimateWords(`${title} ${text}`),
      };
    }

    case 'chat': {
      trackComponent(ctx, 'chat');
      const rawMsgs = Array.isArray(p.messages || p.items)
        ? ((p.messages || p.items) as unknown[]).slice(0, 4)
        : [
            { sender: 'viewer', text: 'How do I start?' },
            { sender: 'creator', text: 'Pick one clear topic!' },
          ];
      const rowH = box.h / Math.max(1, rawMsgs.length);
      const layers: SceneLayer[] = [];
      let words = 0;

      rawMsgs.forEach((raw, idx) => {
        const o = (typeof raw === 'object' && raw ? raw : { text: String(raw) }) as Record<string, unknown>;
        const txt = String(o.text || o.title || '');
        const isRight = idx % 2 === 1 || o.sender === 'me' || o.sender === 'creator';
        words += estimateWords(txt);
        const bw = Math.min(box.w * 0.82, Math.max(0.36, txt.length * 0.02 + 0.16));
        const bx = isRight ? box.x + box.w - bw : box.x;
        const ry = box.y + idx * rowH;
        const fill = isRight ? ctx.look.accent : ctx.look.surfaceAlt;
        const delay = start + idx * 0.14;
        layers.push({
          id: nextId(ctx, 'chat_b'),
          type: 'shape',
          shape: 'roundRect',
          x: bx + bw / 2,
          y: ry + rowH / 2,
          w: bw,
          h: rowH * 0.8,
          radius: layerPx(CORNER_RADIUS_TOKEN),
          fill,
          anchor: 'center',
          start: delay,
          end: ctx.duration,
          animations: [{ preset: 'popIn', start: delay, duration: 0.32, easing: 'backOut' }],
        });
        layers.push(
          makeTextLayer(ctx, {
            idPrefix: 'chat_t',
            text: txt,
            box: { x: bx + 0.022, y: ry, w: Math.max(0.18, bw - 0.044), h: rowH },
            role: 'ui',
            fontWeight: '600',
            color: isRight ? ensureReadableColor('#0B0B10', fill, 4.5, '#111827') : ctx.look.text,
            align: 'left',
            start: delay + 0.06,
            preset: 'slideRight',
            bgForContrast: fill,
          })
        );
      });
      return { layers, minDuration: 2.8, readingWords: words };
    }

    case 'form': {
      trackComponent(ctx, 'form');
      const title = String(p.title || 'Channel Details');
      const fieldText = String(p.label || p.placeholder || 'Name your channel');
      const btnText = String(p.button || 'Save & Continue');
      const titleOut = compileUiComponent('app-bar', { title }, { x: box.x, y: box.y, w: box.w, h: box.h * 0.26 }, ctx);
      const inpOut = compileUiComponent('input', { text: fieldText }, { x: box.x, y: box.y + box.h * 0.34, w: box.w, h: box.h * 0.28 }, ctx, nodeId);
      const btnOut = compileUiComponent('button', { label: btnText }, { x: box.x, y: box.y + box.h * 0.7, w: box.w, h: box.h * 0.28 }, ctx);
      return {
        layers: [...(titleOut?.layers ?? []), ...(inpOut?.layers ?? []), ...(btnOut?.layers ?? [])],
        minDuration: 2.8,
        readingWords: estimateWords(`${title} ${fieldText} ${btnText}`),
      };
    }

    case 'progress-bar': {
      trackComponent(ctx, 'progress-bar');
      const pct = clamp(Number(p.percent ?? p.value ?? 80) || 80, 5, 100);
      const label = String(p.label || 'Uploading...');
      const fillW = Math.max(0.05, box.w * (pct / 100));
      const barRadius = layerPx(CORNER_RADIUS_SM_TOKEN * 0.7);
      return {
        layers: [
          makeTextLayer(ctx, {
            idPrefix: 'pbar_l',
            text: `${label} ${Math.round(pct)}%`,
            box: { x: box.x, y: box.y, w: box.w, h: box.h * 0.45 },
            role: 'ui',
            fontWeight: '600',
            color: ctx.look.text,
            align: 'left',
            start,
            preset: 'slideRight',
          }),
          {
            id: nextId(ctx, 'pbar_trk'),
            type: 'shape',
            shape: 'roundRect',
            x: cx,
            y: box.y + box.h * 0.72,
            w: box.w,
            h: 0.03,
            radius: barRadius,
            fill: ctx.look.bg[0],
            anchor: 'center',
            start,
            end: ctx.duration,
            animations: [{ preset: 'fadeIn', start, duration: 0.25, easing: 'easeOut' }],
          },
          {
            id: nextId(ctx, 'pbar_fill'),
            type: 'shape',
            shape: 'roundRect',
            x: box.x + fillW / 2,
            y: box.y + box.h * 0.72,
            w: fillW,
            h: 0.03,
            radius: barRadius,
            fill: ctx.look.accent,
            anchor: 'center',
            start: start + 0.08,
            end: ctx.duration,
            animations: [{ preset: 'growBar', start: start + 0.08, duration: 0.85, easing: 'easeOut' }],
          },
        ],
        minDuration: 2.2,
        readingWords: estimateWords(label) + 1,
      };
    }

    case 'banner': {
      trackComponent(ctx, 'banner');
      const title = String(p.title || p.text || 'Channel Art');
      const sub = String(p.subtitle || p.sub || 'Clean · Readable · Consistent');
      return {
        layers: [
          {
            id: nextId(ctx, 'ban_bg'),
            type: 'shape',
            shape: 'roundRect',
            x: cx,
            y: cy,
            w: box.w,
            h: box.h,
            radius: layerPx(CORNER_RADIUS_TOKEN),
            gradient: { colors: [ctx.look.accent, ctx.look.accent2], angle: 125 },
            anchor: 'center',
            start,
            end: ctx.duration,
            animations: [{ preset: 'popIn', start, duration: 0.4, easing: 'backOut' }],
          },
          makeTextLayer(ctx, {
            idPrefix: 'ban_t',
            text: title,
            box: { x: box.x + 0.03, y: box.y + box.h * 0.1, w: Math.max(0.2, box.w - 0.06), h: box.h * 0.46 },
            role: 'body',
            fontWeight: '800',
            color: ensureReadableColor('#0B0B10', ctx.look.accent, 4.5, '#FFFFFF'),
            align: 'center',
            start: start + 0.08,
            preset: 'wordByWord',
            bgForContrast: ctx.look.accent,
          }),
          makeTextLayer(ctx, {
            idPrefix: 'ban_s',
            text: sub,
            box: { x: box.x + 0.03, y: box.y + box.h * 0.58, w: Math.max(0.2, box.w - 0.06), h: box.h * 0.34 },
            role: 'ui',
            fontWeight: '600',
            color: ensureReadableColor('#0B0B10', ctx.look.accent, 4.5, '#FFFFFF'),
            align: 'center',
            start: start + 0.14,
            preset: 'slideUp',
            bgForContrast: ctx.look.accent,
          }),
        ],
        minDuration: 2.2,
        readingWords: estimateWords(`${title} ${sub}`),
      };
    }

    default:
      return null;
  }
}
