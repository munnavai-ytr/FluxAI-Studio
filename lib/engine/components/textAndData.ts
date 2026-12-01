import { SceneLayer } from '@/lib/sceneSchema';
import {
  CANONICAL_S,
  CORNER_RADIUS_PILL_TOKEN,
  CORNER_RADIUS_SM_TOKEN,
  CORNER_RADIUS_TOKEN,
  HERO_TOKENS,
  STROKE_THIN_TOKEN,
  STROKE_TOKEN,
  TYPE_SCALE,
  layerFontFor,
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
  trackComponent,
} from './helpers';

function textAlignFromProp(p: Record<string, unknown>, fallback: 'left' | 'center' | 'right' = 'center') {
  const a = String(p.align || '').toLowerCase();
  if (a === 'left' || a === 'right' || a === 'center') return a;
  return fallback;
}

export function compileTextOrDataComponent(
  name: string,
  p: Record<string, unknown>,
  box: Box,
  ctx: ComponentCompileContext
): ComponentOutput | null {
  const { cx, cy } = boxCenter(box);
  const start = ctx.delay;

  switch (name) {
    case 'title': {
      trackComponent(ctx, 'title');
      const text = String(p.text || p.title || 'Key Idea');
      const sizeKey = String(p.size || 'lg').toLowerCase();
      const boostToken =
        sizeKey === 'xl' ? 0.095 : sizeKey === 'md' || sizeKey === 'sm' ? 0.076 : TYPE_SCALE.headline;
      const hasHighlight = text.includes('**');
      const layer = makeTextLayer(ctx, {
        idPrefix: 'title',
        text,
        box,
        role: 'headline',
        boostToken,
        fontWeight: '800',
        color: ctx.look.text,
        align: textAlignFromProp(p, 'center'),
        start,
        preset: hasHighlight ? 'highlightSweep' : 'wordByWord',
        extraAnimations: hasHighlight
          ? [{ preset: 'wordByWord', start, duration: 0.65, easing: 'easeOut' }]
          : undefined,
      });
      return { layers: [layer], minDuration: 2.2, readingWords: estimateWords(text) };
    }

    case 'text': {
      trackComponent(ctx, 'text');
      const text = String(p.text || p.body || '');
      const layer = makeTextLayer(ctx, {
        idPrefix: 'text',
        text,
        box,
        role: 'body',
        fontWeight: '600',
        color: ctx.look.text,
        align: textAlignFromProp(p, 'center'),
        start,
        preset: 'slideUp',
      });
      return { layers: [layer], minDuration: 2.2, readingWords: estimateWords(text) };
    }

    case 'caption': {
      trackComponent(ctx, 'caption');
      const text = String(p.text || p.label || '');
      const layer = makeTextLayer(ctx, {
        idPrefix: 'cap',
        text,
        box,
        role: 'caption',
        fontWeight: '500',
        color: ctx.look.muted,
        align: textAlignFromProp(p, 'center'),
        start,
        preset: 'fadeIn',
      });
      return { layers: [layer], minDuration: 1.8, readingWords: estimateWords(text) };
    }

    case 'badge': {
      trackComponent(ctx, 'badge');
      const text = String(p.text || p.label || 'HIGHLIGHT').slice(0, 32);
      const pillW = clamp(Math.max(0.28, Math.min(box.w, text.length * 0.024 + 0.16)), 0.24, box.w);
      const pillH = clamp(Math.min(box.h, 0.078), 0.052, 0.095);
      const shapeLayer: SceneLayer = {
        id: nextId(ctx, 'badge_bg'),
        type: 'shape',
        shape: 'roundRect',
        x: cx,
        y: cy,
        w: pillW,
        h: pillH,
        radius: layerPx(CORNER_RADIUS_PILL_TOKEN),
        fill: ctx.look.surface,
        stroke: ctx.look.accent,
        strokeWidth: layerStroke(STROKE_THIN_TOKEN),
        anchor: 'center',
        start,
        end: ctx.duration,
        animations: [{ preset: 'popIn', start, duration: 0.35, easing: 'backOut' }],
      };
      const labelLayer = makeTextLayer(ctx, {
        idPrefix: 'badge_txt',
        text,
        box: { x: cx - pillW * 0.44, y: cy - pillH * 0.4, w: pillW * 0.88, h: pillH * 0.8 },
        role: 'caption',
        fontWeight: '700',
        color: ctx.look.accent,
        align: 'center',
        start: start + 0.05,
        preset: 'fadeIn',
        bgForContrast: ctx.look.surface,
      });
      return { layers: [shapeLayer, labelLayer], minDuration: 1.8, readingWords: estimateWords(text) };
    }

    case 'quote': {
      trackComponent(ctx, 'quote');
      const text = String(p.text || p.quote || 'Great ideas start simple.');
      const author = typeof p.author === 'string' ? p.author.trim() : '';
      const barLayer: SceneLayer = {
        id: nextId(ctx, 'quote_bar'),
        type: 'shape',
        shape: 'roundRect',
        x: box.x + 0.02,
        y: cy,
        w: 0.014,
        h: Math.min(box.h * 0.8, 0.3),
        radius: layerPx(STROKE_TOKEN),
        fill: ctx.look.accent,
        anchor: 'center',
        start,
        end: ctx.duration,
        animations: [{ preset: 'drawOn', start, duration: 0.45, easing: 'easeOut' }],
      };
      const textBox: Box = {
        x: box.x + 0.05,
        y: box.y,
        w: Math.max(0.3, box.w - 0.06),
        h: author ? box.h * 0.72 : box.h,
      };
      const quoteLayer = makeTextLayer(ctx, {
        idPrefix: 'quote_txt',
        text: `"${text.replace(/^["']|["']$/g, '')}"`,
        box: textBox,
        role: 'title',
        fontWeight: '700',
        color: ctx.look.text,
        align: 'left',
        italic: true,
        start: start + 0.06,
        preset: 'wordByWord',
      });
      const layers: SceneLayer[] = [barLayer, quoteLayer];
      if (author) {
        layers.push(
          makeTextLayer(ctx, {
            idPrefix: 'quote_auth',
            text: `— ${author}`,
            box: { x: textBox.x, y: box.y + box.h * 0.74, w: textBox.w, h: box.h * 0.24 },
            role: 'caption',
            fontWeight: '600',
            color: ctx.look.accent,
            align: 'left',
            start: start + 0.22,
            preset: 'fadeIn',
          })
        );
      }
      return {
        layers,
        minDuration: 2.8,
        readingWords: estimateWords(text) + estimateWords(author),
      };
    }

    case 'number': {
      trackComponent(ctx, 'number');
      const rawVal = Number(p.value ?? p.to ?? 100);
      const toVal = Number.isFinite(rawVal) ? rawVal : 100;
      const fromVal = Number.isFinite(Number(p.from)) ? Number(p.from) : 0;
      const prefix = typeof p.prefix === 'string' ? p.prefix : '';
      const suffix = typeof p.suffix === 'string' ? p.suffix : '';
      const label = typeof p.label === 'string' ? p.label : '';
      const decimals = Number.isInteger(p.decimals) ? clamp(Number(p.decimals), 0, 2) : toVal % 1 !== 0 ? 1 : 0;
      const numBox: Box = label
        ? { x: box.x, y: box.y, w: box.w, h: box.h * 0.62 }
        : box;
      const numFont = layerFontFor('display', ctx.fontScale);
      const numLayer: SceneLayer = {
        id: nextId(ctx, 'stat_num'),
        type: 'text',
        counter: {
          from: fromVal,
          to: toVal,
          prefix,
          suffix,
          digits: ctx.language === 'bn' ? 'bn' : 'en',
          decimals,
        },
        fontSize: numFont,
        fontWeight: '800',
        color: ctx.look.accent,
        align: 'center',
        maxWidth: clamp(numBox.w, 0.2, 0.92),
        x: cx,
        y: numBox.y + numBox.h / 2,
        anchor: 'center',
        start,
        end: ctx.duration,
        animations: [{ preset: 'countUp', start, duration: 1.05, easing: 'easeOut' }],
      };
      const layers: SceneLayer[] = [numLayer];
      if (label) {
        layers.push(
          makeTextLayer(ctx, {
            idPrefix: 'stat_lbl',
            text: label,
            box: { x: box.x, y: box.y + box.h * 0.65, w: box.w, h: box.h * 0.35 },
            role: 'body',
            fontWeight: '600',
            color: ctx.look.text,
            align: 'center',
            start: start + 0.2,
            preset: 'slideUp',
          })
        );
      }
      return { layers, minDuration: 2.6, readingWords: 2 + estimateWords(label) };
    }

    case 'bar-chart': {
      trackComponent(ctx, 'bar-chart');
      const rawItems = Array.isArray(p.items) ? p.items.slice(0, 6) : [];
      const items =
        rawItems.length > 0
          ? rawItems.map((it, idx) => {
              const o = (typeof it === 'object' && it ? it : {}) as Record<string, unknown>;
              return {
                label: String(o.label || o.name || `Item ${idx + 1}`).slice(0, 26),
                value: clamp(Number(o.value ?? o.v ?? (idx + 1) * 25) || 25, 1, 1_000_000),
                suffix: typeof o.suffix === 'string' ? o.suffix : '',
              };
            })
          : [
              { label: 'Before', value: 28, suffix: '%' },
              { label: 'After', value: 84, suffix: '%' },
            ];
      const maxVal = Math.max(...items.map((i) => i.value), 1);
      const layers: SceneLayer[] = [];
      let totalWords = 0;

      if (typeof p.title === 'string' && p.title.trim()) {
        totalWords += estimateWords(p.title);
        layers.push(
          makeTextLayer(ctx, {
            idPrefix: 'bchart_t',
            text: p.title,
            box: { x: box.x, y: box.y, w: box.w, h: box.h * 0.18 },
            role: 'title',
            fontWeight: '800',
            color: ctx.look.text,
            align: 'left',
            start,
            preset: 'wordByWord',
          })
        );
      }

      const chartTop = typeof p.title === 'string' && p.title.trim() ? box.y + box.h * 0.22 : box.y;
      const chartH = box.y + box.h - chartTop;
      const rowH = chartH / items.length;
      const barRadius = layerPx(CORNER_RADIUS_SM_TOKEN * 0.75);
      const trackW = Math.max(HERO_TOKENS.chartMinWidthFrac, box.w);

      items.forEach((item, idx) => {
        totalWords += estimateWords(item.label) + 1;
        const rowY = chartTop + idx * rowH;
        const barDelay = start + 0.1 + idx * 0.12;
        const labelH = rowH * 0.44;
        const trackY = rowY + rowH * 0.68;
        const barH = clamp(rowH * 0.28, 0.024, 0.044);
        const fillW = Math.max(0.06, trackW * (item.value / maxVal));
        const barColor = idx === items.length - 1 ? ctx.look.accent : ctx.look.accent2;

        layers.push(
          makeTextLayer(ctx, {
            idPrefix: 'bchart_l',
            text: item.label,
            box: { x: box.x, y: rowY, w: box.w * 0.68, h: labelH },
            role: 'body',
            fontWeight: '600',
            color: ctx.look.text,
            align: 'left',
            start: barDelay,
            preset: 'slideRight',
          })
        );
        layers.push(
          makeTextLayer(ctx, {
            idPrefix: 'bchart_v',
            text: `${item.value}${item.suffix}`,
            box: { x: box.x + box.w * 0.68, y: rowY, w: box.w * 0.32, h: labelH },
            role: 'body',
            fontWeight: '800',
            color: barColor,
            align: 'right',
            start: barDelay + 0.14,
            preset: 'popIn',
          })
        );
        layers.push({
          id: nextId(ctx, 'bchart_track'),
          type: 'shape',
          shape: 'roundRect',
          x: box.x + trackW / 2,
          y: trackY,
          w: trackW,
          h: barH,
          radius: barRadius,
          fill: ctx.look.surface,
          anchor: 'center',
          start: barDelay,
          end: ctx.duration,
          animations: [{ preset: 'fadeIn', start: barDelay, duration: 0.25, easing: 'easeOut' }],
        });
        layers.push({
          id: nextId(ctx, 'bchart_bar'),
          type: 'shape',
          shape: 'roundRect',
          x: box.x + fillW / 2,
          y: trackY,
          w: fillW,
          h: barH,
          radius: barRadius,
          fill: barColor,
          anchor: 'center',
          start: barDelay + 0.04,
          end: ctx.duration,
          animations: [{ preset: 'growBar', start: barDelay + 0.04, duration: 0.65, easing: 'easeOut' }],
        });
      });
      return { layers, minDuration: 3.0, readingWords: totalWords };
    }

    case 'line-chart': {
      trackComponent(ctx, 'line-chart');
      const rawPoints = Array.isArray(p.points)
        ? p.points.map(Number).filter((n) => Number.isFinite(n))
        : [12, 24, 38, 62, 95];
      const pts = rawPoints.length >= 2 ? rawPoints.slice(0, 10) : [15, 35, 58, 92];
      const minV = Math.min(...pts);
      const maxV = Math.max(...pts, minV + 1);
      const layers: SceneLayer[] = [];
      let words = 0;

      if (typeof p.title === 'string' && p.title.trim()) {
        words += estimateWords(p.title);
        layers.push(
          makeTextLayer(ctx, {
            idPrefix: 'lchart_t',
            text: p.title,
            box: { x: box.x + 0.02, y: box.y, w: Math.max(0.24, box.w - 0.04), h: box.h * 0.2 },
            role: 'title',
            fontWeight: '800',
            color: ctx.look.text,
            align: 'center',
            start,
            preset: 'wordByWord',
          })
        );
      }

      const cardBox: Box = {
        x: box.x,
        y: typeof p.title === 'string' && p.title.trim() ? box.y + box.h * 0.22 : box.y,
        w: box.w,
        h: typeof p.title === 'string' && p.title.trim() ? box.h * 0.74 : box.h,
      };
      layers.push({
        id: nextId(ctx, 'lchart_bg'),
        type: 'shape',
        shape: 'roundRect',
        x: cardBox.x + cardBox.w / 2,
        y: cardBox.y + cardBox.h / 2,
        w: cardBox.w,
        h: cardBox.h,
        radius: layerPx(CORNER_RADIUS_TOKEN),
        fill: ctx.look.surface,
        stroke: ctx.look.line,
        strokeWidth: layerStroke(STROKE_THIN_TOKEN),
        anchor: 'center',
        start,
        end: ctx.duration,
        animations: [{ preset: 'fadeIn', start, duration: 0.3, easing: 'easeOut' }],
      });

      const dCoords = pts.map((v, i) => {
        const px = 10 + (i / (pts.length - 1)) * 80;
        const norm = (v - minV) / (maxV - minV);
        const py = 82 - norm * 62;
        return `${i === 0 ? 'M' : 'L'} ${px.toFixed(1)} ${py.toFixed(1)}`;
      });
      const shortSide = Math.min(ctx.width, ctx.height);
      const scaleFactor = shortSide / CANONICAL_S;
      const pathSize = Math.max(
        layerPx(0.42),
        (Math.min(cardBox.w * ctx.width, cardBox.h * ctx.height) * 0.86) / scaleFactor
      );

      layers.push({
        id: nextId(ctx, 'lchart_curve'),
        type: 'path',
        d: dCoords.join(' '),
        viewBox: '0 0 100 100',
        size: pathSize,
        stroke: ctx.look.accent,
        strokeWidth: layerStroke(STROKE_TOKEN * 1.3),
        lineCap: 'round',
        x: cardBox.x + cardBox.w / 2,
        y: cardBox.y + cardBox.h / 2,
        anchor: 'center',
        start: start + 0.14,
        end: ctx.duration,
        animations: [{ preset: 'drawOn', start: start + 0.14, duration: 1.1, easing: 'easeInOut' }],
      });

      const endLabel = typeof p.endLabel === 'string' ? p.endLabel : `${pts[pts.length - 1]}`;
      words += estimateWords(endLabel);
      layers.push(
        makeTextLayer(ctx, {
          idPrefix: 'lchart_end',
          text: endLabel,
          box: { x: cardBox.x + cardBox.w * 0.54, y: cardBox.y + cardBox.h * 0.08, w: cardBox.w * 0.4, h: 0.1 },
          role: 'title',
          fontWeight: '800',
          color: ctx.look.accent,
          align: 'right',
          start: start + 0.65,
          preset: 'popIn',
          bgForContrast: ctx.look.surface,
        })
      );
      return { layers, minDuration: 3.1, readingWords: words };
    }

    case 'donut': {
      trackComponent(ctx, 'donut');
      const pct = clamp(Number(p.percent ?? p.value ?? 75) || 75, 1, 100);
      const label = String(p.label || `${pct}%`);
      const ringSizePx = Math.min(box.w * ctx.width, box.h * ctx.height * 0.72);
      const shortSide = Math.min(ctx.width, ctx.height);
      const scaleFactor = shortSide / CANONICAL_S;
      const pathSize = Math.max(layerPx(0.32), ringSizePx / scaleFactor);

      const angle = (pct / 100) * Math.PI * 2;
      const r = 38;
      const cxSvg = 50;
      const cySvg = 50;
      const endX = cxSvg + r * Math.sin(angle);
      const endY = cySvg - r * Math.cos(angle);
      const largeArc = pct > 50 ? 1 : 0;
      const arcD =
        pct >= 99.5
          ? `M 50 12 A 38 38 0 1 1 49.9 12`
          : `M 50 12 A 38 38 0 ${largeArc} 1 ${endX.toFixed(2)} ${endY.toFixed(2)}`;

      const layers: SceneLayer[] = [
        {
          id: nextId(ctx, 'donut_track'),
          type: 'path',
          d: 'M 50 12 A 38 38 0 1 1 49.9 12',
          viewBox: '0 0 100 100',
          size: pathSize,
          stroke: ctx.look.surface,
          strokeWidth: layerStroke(STROKE_TOKEN * 2.4),
          lineCap: 'round',
          x: cx,
          y: box.y + box.h * 0.42,
          anchor: 'center',
          start,
          end: ctx.duration,
          animations: [{ preset: 'fadeIn', start, duration: 0.3, easing: 'easeOut' }],
        },
        {
          id: nextId(ctx, 'donut_arc'),
          type: 'path',
          d: arcD,
          viewBox: '0 0 100 100',
          size: pathSize,
          stroke: ctx.look.accent,
          strokeWidth: layerStroke(STROKE_TOKEN * 2.4),
          lineCap: 'round',
          x: cx,
          y: box.y + box.h * 0.42,
          anchor: 'center',
          start: start + 0.1,
          end: ctx.duration,
          animations: [{ preset: 'drawOn', start: start + 0.1, duration: 1.0, easing: 'easeOut' }],
        },
        makeTextLayer(ctx, {
          idPrefix: 'donut_pct',
          text: `${Math.round(pct)}%`,
          box: { x: cx - 0.18, y: box.y + box.h * 0.3, w: 0.36, h: 0.24 },
          role: 'display',
          fontWeight: '800',
          color: ctx.look.text,
          align: 'center',
          start: start + 0.22,
          preset: 'popIn',
        }),
        makeTextLayer(ctx, {
          idPrefix: 'donut_lbl',
          text: label,
          box: { x: box.x, y: box.y + box.h * 0.78, w: box.w, h: box.h * 0.22 },
          role: 'body',
          fontWeight: '600',
          color: ctx.look.muted,
          align: 'center',
          start: start + 0.28,
          preset: 'slideUp',
        }),
      ];
      return { layers, minDuration: 2.8, readingWords: 1 + estimateWords(label) };
    }

    case 'progress': {
      trackComponent(ctx, 'progress');
      const pct = clamp(Number(p.percent ?? p.value ?? 70) || 70, 5, 100);
      const label = String(p.label || 'Progress');
      const trackW = Math.max(0.32, box.w);
      const fillW = Math.max(0.05, trackW * (pct / 100));
      const barY = box.y + box.h * 0.64;
      const barH = Math.min(0.052, box.h * 0.36);
      const barRadius = layerPx(CORNER_RADIUS_SM_TOKEN * 0.8);

      const layers: SceneLayer[] = [
        makeTextLayer(ctx, {
          idPrefix: 'prog_lbl',
          text: label,
          box: { x: box.x, y: box.y, w: box.w * 0.74, h: box.h * 0.48 },
          role: 'body',
          fontWeight: '600',
          color: ctx.look.text,
          align: 'left',
          start,
          preset: 'slideRight',
        }),
        makeTextLayer(ctx, {
          idPrefix: 'prog_pct',
          text: `${Math.round(pct)}%`,
          box: { x: box.x + box.w * 0.74, y: box.y, w: box.w * 0.26, h: box.h * 0.48 },
          role: 'body',
          fontWeight: '800',
          color: ctx.look.accent,
          align: 'right',
          start: start + 0.1,
          preset: 'popIn',
        }),
        {
          id: nextId(ctx, 'prog_track'),
          type: 'shape',
          shape: 'roundRect',
          x: box.x + trackW / 2,
          y: barY,
          w: trackW,
          h: barH,
          radius: barRadius,
          fill: ctx.look.surface,
          anchor: 'center',
          start,
          end: ctx.duration,
          animations: [{ preset: 'fadeIn', start, duration: 0.25, easing: 'easeOut' }],
        },
        {
          id: nextId(ctx, 'prog_fill'),
          type: 'shape',
          shape: 'roundRect',
          x: box.x + fillW / 2,
          y: barY,
          w: fillW,
          h: barH,
          radius: barRadius,
          fill: ctx.look.accent,
          anchor: 'center',
          start: start + 0.1,
          end: ctx.duration,
          animations: [{ preset: 'growBar', start: start + 0.1, duration: 0.8, easing: 'easeOut' }],
        },
      ];
      return { layers, minDuration: 2.4, readingWords: 1 + estimateWords(label) };
    }

    case 'table': {
      trackComponent(ctx, 'table');
      const headers = Array.isArray(p.headers) ? p.headers.map(String).slice(0, 4) : ['Metric', 'Value'];
      const rows = Array.isArray(p.rows)
        ? (p.rows as unknown[]).slice(0, 5).map((r) => (Array.isArray(r) ? r.map(String) : [String(r)]))
        : [
            ['Speed', '2x Faster'],
            ['Clarity', '100%'],
          ];
      const totalRows = 1 + rows.length;
      const rowH = box.h / totalRows;
      const cols = Math.max(headers.length, rows[0]?.length ?? 2);
      const colW = box.w / cols;
      const layers: SceneLayer[] = [];
      let words = 0;
      const rowRadius = layerPx(CORNER_RADIUS_SM_TOKEN * 0.7);

      const drawRow = (cells: string[], rIdx: number, isHeader: boolean) => {
        const y = box.y + rIdx * rowH;
        const fill = isHeader ? ctx.look.surfaceAlt : rIdx % 2 === 1 ? ctx.look.surface : ctx.look.bg[1];
        layers.push({
          id: nextId(ctx, 'tbl_row'),
          type: 'shape',
          shape: 'roundRect',
          x: cx,
          y: y + rowH / 2,
          w: box.w,
          h: rowH * 0.88,
          radius: rowRadius,
          fill,
          anchor: 'center',
          start: start + rIdx * 0.1,
          end: ctx.duration,
          animations: [{ preset: 'fadeIn', start: start + rIdx * 0.1, duration: 0.3, easing: 'easeOut' }],
        });
        for (let c = 0; c < cols; c++) {
          const val = String(cells[c] ?? '').slice(0, 24);
          words += estimateWords(val);
          const color = isHeader
            ? ctx.look.accent
            : ensureReadableColor(ctx.look.text, fill, 4.5, ctx.look.text);
          layers.push(
            makeTextLayer(ctx, {
              idPrefix: 'tbl_cell',
              text: val,
              box: { x: box.x + c * colW + 0.015, y, w: Math.max(0.08, colW - 0.03), h: rowH },
              role: 'caption',
              fontWeight: isHeader ? '800' : '600',
              color,
              align: c === 0 ? 'left' : 'right',
              start: start + rIdx * 0.1 + 0.04,
              preset: 'slideRight',
              bgForContrast: fill,
            })
          );
        }
      };

      drawRow(headers, 0, true);
      rows.forEach((r, idx) => drawRow(r, idx + 1, false));
      const iconApprox = aspectY(0.01, ctx.width, ctx.height);
      if (iconApprox < 0) return null;
      return { layers, minDuration: 3.2, readingWords: words };
    }

    default:
      return null;
  }
}
