'use client';

import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Captions,
  CaptionsOff,
  Check,
  Code2,
  Copy,
  Download,
  Film,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  X,
} from 'lucide-react';
import type {
  AspectRatio,
  ComparisonCard,
  VideoProject,
  VideoScene,
} from '@/types/studio';

interface CanvasVideoPlayerProps {
  project: VideoProject | null;
  previewAspectRatio: AspectRatio;
  isGenerating?: boolean;
  voiceoverEnabled?: boolean;
  onSpeakScene?: (text: string) => void;
  onStopVoiceover?: () => void;
}

function getCanvasDimensions(aspectRatio: AspectRatio) {
  if (aspectRatio === '9:16') return { width: 720, height: 1280 };
  if (aspectRatio === '16:9') return { width: 1280, height: 720 };
  return { width: 1080, height: 1080 };
}

function formatClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function easeOutCubic(x: number): number {
  const clamped = Math.min(1, Math.max(0, x));
  return 1 - Math.pow(1 - clamped, 3);
}

function easeOutBack(x: number): number {
  const clamped = Math.min(1, Math.max(0, x));
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(clamped - 1, 3) + c1 * Math.pow(clamped - 1, 2);
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [99, 102, 241];
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return [99, 102, 241];
  return [r, g, b];
}

function hexToRgba(hex: string, alpha: number): string {
  const [r, g, b] = parseHexRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function lerpHex(hexA: string, hexB: string, t: number): string {
  const clamped = Math.min(1, Math.max(0, t));
  const [r1, g1, b1] = parseHexRgb(hexA);
  const [r2, g2, b2] = parseHexRgb(hexB);
  const r = Math.round(r1 + (r2 - r1) * clamped);
  const g = Math.round(g1 + (g2 - g1) * clamped);
  const b = Math.round(b1 + (b2 - b1) * clamped);
  return `rgb(${r}, ${g}, ${b})`;
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 4
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        break;
      }
    }
  }
  lines.push(current);
  return lines.slice(0, maxLines);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function getActiveSceneIndex(project: VideoProject, timeSec: number): number {
  const total = Math.max(1, project.totalDurationSec);
  const t = Math.min(total - 0.001, Math.max(0, timeSec));
  const idx = project.scenes.findIndex((s) => t >= s.startSec && t < s.endSec);
  return idx === -1 ? project.scenes.length - 1 : idx;
}

function drawStampBadge(
  ctx: CanvasRenderingContext2D,
  stamp: string,
  cx: number,
  cy: number,
  sceneElapsed: number,
  accentColor: string,
  isPortrait: boolean
) {
  const slamElapsed = sceneElapsed - 0.35;
  if (slamElapsed < 0) return;

  const slamProg = easeOutBack(slamElapsed / 0.28);
  const scale = 1.35 - 0.35 * slamProg;
  const alpha = Math.min(1, slamElapsed / 0.14);

  const upper = stamp.toUpperCase();
  const stampColor =
    upper.includes('UNCONFIRMED') ||
    upper.includes('CLASSIFIED') ||
    upper.includes('MYSTERY') ||
    upper.includes('FAILED')
      ? '#EF4444'
      : upper.includes('CONFIRMED') || upper.includes('VERIFIED')
        ? '#10B981'
        : accentColor;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy);
  ctx.rotate(-0.11);
  ctx.scale(scale, scale);

  const fontSize = isPortrait ? 22 : 20;
  ctx.font = `700 ${fontSize}px "JetBrains Mono", monospace`;
  const textW = ctx.measureText(upper).width;
  const boxW = textW + 34;
  const boxH = fontSize + 22;

  ctx.fillStyle = 'rgba(11, 13, 18, 0.88)';
  drawRoundedRect(ctx, -boxW / 2, -boxH / 2, boxW, boxH, 8);
  ctx.fill();

  ctx.strokeStyle = stampColor;
  ctx.lineWidth = 3;
  drawRoundedRect(ctx, -boxW / 2, -boxH / 2, boxW, boxH, 8);
  ctx.stroke();

  ctx.strokeStyle = hexToRgba(stampColor, 0.45);
  ctx.lineWidth = 1;
  drawRoundedRect(ctx, -boxW / 2 + 4, -boxH / 2 + 4, boxW - 8, boxH - 8, 5);
  ctx.stroke();

  ctx.fillStyle = stampColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(upper, 0, 1);
  ctx.restore();
}

function drawComparisonPanel(
  ctx: CanvasRenderingContext2D,
  card: ComparisonCard,
  x: number,
  y: number,
  w: number,
  h: number,
  accent: string,
  prog: number,
  isPortrait: boolean
) {
  ctx.save();
  ctx.globalAlpha = prog;
  ctx.fillStyle = 'rgba(15, 19, 30, 0.86)';
  drawRoundedRect(ctx, x, y, w, h, 18);
  ctx.fill();

  ctx.strokeStyle = hexToRgba(accent, 0.55);
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, x, y, w, h, 18);
  ctx.stroke();

  const padX = isPortrait ? 22 : 24;
  let cursorY = y + (isPortrait ? 22 : 26);

  if (card.badge) {
    ctx.font = `700 ${isPortrait ? 15 : 14}px "JetBrains Mono", monospace`;
    const bw = ctx.measureText(card.badge.toUpperCase()).width + 18;
    ctx.fillStyle = hexToRgba(accent, 0.18);
    drawRoundedRect(ctx, x + padX, cursorY, bw, 26, 6);
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(card.badge.toUpperCase(), x + padX + 9, cursorY + 13);
    cursorY += 38;
  }

  const titleSize = isPortrait ? 26 : 28;
  ctx.font = `700 ${titleSize}px Outfit, "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const titleLines = wrapTextLines(ctx, card.title, w - padX * 2, 2);
  titleLines.forEach((line) => {
    ctx.fillText(line, x + padX, cursorY);
    cursorY += titleSize * 1.18;
  });

  cursorY += 10;
  const ptSize = isPortrait ? 19 : 20;
  ctx.font = `500 ${ptSize}px "Plus Jakarta Sans", system-ui, sans-serif`;

  card.points.slice(0, 3).forEach((pt) => {
    if (cursorY + ptSize > y + h - 16) return;
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(x + padX + 5, cursorY + ptSize * 0.52, 3.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(226, 232, 240, 0.9)';
    const ptLines = wrapTextLines(ctx, pt, w - padX * 2 - 20, 2);
    ptLines.forEach((line) => {
      if (cursorY + ptSize > y + h - 12) return;
      ctx.fillText(line, x + padX + 18, cursorY);
      cursorY += ptSize * 1.28;
    });
    cursorY += 6;
  });

  ctx.restore();
}

function renderDocumentarySceneFrame(
  ctx: CanvasRenderingContext2D,
  project: VideoProject,
  timeSec: number,
  width: number,
  height: number,
  showCaptions: boolean
) {
  const total = Math.max(1, project.totalDurationSec);
  const t = Math.min(total - 0.001, Math.max(0, timeSec));

  const activeIndex = getActiveSceneIndex(project, t);
  const scene: VideoScene = project.scenes[activeIndex];
  const prevScene: VideoScene =
    activeIndex > 0 ? project.scenes[activeIndex - 1] : scene;

  const sceneDuration = Math.max(0.5, scene.endSec - scene.startSec);
  const sceneElapsed = Math.max(0, t - scene.startSec);
  const sceneProgress = Math.min(1, sceneElapsed / sceneDuration);

  const colorBlend = activeIndex > 0 ? easeOutCubic(sceneElapsed / 0.45) : 1;
  const enterProgress = easeOutCubic(sceneElapsed / 0.48);
  const exitRemaining = scene.endSec - t;
  const exitAlpha = exitRemaining < 0.25 ? Math.max(0.18, exitRemaining / 0.25) : 1;

  const blendedBg0 = lerpHex(prevScene.bgColors[0], scene.bgColors[0], colorBlend);
  const blendedBg1 = lerpHex(prevScene.bgColors[1], scene.bgColors[1], colorBlend);

  const isPortrait = height > width;
  const sidePad = Math.round(width * 0.065);
  const topPad = isPortrait ? 34 : 28;

  // 1. Animated Documentary Background + Mesh Glow
  const angleShift = Math.sin(t * 0.5) * 0.14;
  const bgGrad = ctx.createLinearGradient(
    width * (0.1 + angleShift),
    0,
    width * (0.9 - angleShift),
    height
  );
  bgGrad.addColorStop(0, blendedBg0);
  bgGrad.addColorStop(1, blendedBg1);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  const glowX = width * (0.5 + Math.cos(t * 0.6) * 0.18);
  const glowY = height * (0.38 + Math.sin(t * 0.45) * 0.1);
  const radial = ctx.createRadialGradient(
    glowX,
    glowY,
    20,
    glowX,
    glowY,
    Math.max(width, height) * 0.56
  );
  radial.addColorStop(0, hexToRgba(scene.accentColor, 0.22 * colorBlend));
  radial.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = radial;
  ctx.fillRect(0, 0, width, height);

  // Subtle Grid Texture
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.035)';
  ctx.lineWidth = 1;
  const gridStep = isPortrait ? 60 : 72;
  for (let gx = gridStep; gx < width; gx += gridStep) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, height);
    ctx.stroke();
  }
  for (let gy = gridStep; gy < height; gy += gridStep) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(width, gy);
    ctx.stroke();
  }
  ctx.restore();

  // 2. Camera Motion Transform applied to Scene Stage
  ctx.save();
  ctx.globalAlpha = enterProgress * exitAlpha;

  let camScale = 1;
  let camX = 0;
  let camY = 0;
  if (scene.cameraMotion === 'zoom-in') {
    camScale = 1 + sceneProgress * 0.045;
  } else if (scene.cameraMotion === 'pan-right') {
    camX = -16 + sceneProgress * 32;
  } else if (scene.cameraMotion === 'pan-left') {
    camX = 16 - sceneProgress * 32;
  } else if (scene.cameraMotion === 'pulse-focus') {
    camScale = 1 + Math.sin(sceneProgress * Math.PI) * 0.03;
  } else {
    camX = Math.sin(sceneProgress * Math.PI) * 10;
    camY = Math.cos(sceneProgress * Math.PI) * 6;
  }

  ctx.translate(width / 2 + camX, height / 2 + camY);
  ctx.scale(camScale, camScale);
  ctx.translate(-width / 2, -height / 2);

  // 3. Layout-Specific Documentary Choreography
  const headerTop = topPad + 64;
  const contentBottom = height - (showCaptions ? (isPortrait ? 205 : 155) : 50);

  if (scene.layout === 'chapter-card') {
    const centerY = (headerTop + contentBottom) / 2;

    if (scene.chapterLabel) {
      ctx.font = `700 ${isPortrait ? 20 : 18}px "JetBrains Mono", monospace`;
      ctx.fillStyle = scene.accentColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(scene.chapterLabel.toUpperCase(), width / 2, centerY - 125);

      const lineW = 70 * enterProgress;
      ctx.fillStyle = hexToRgba(scene.accentColor, 0.5);
      ctx.fillRect(width / 2 - 170 - lineW, centerY - 125, lineW, 2);
      ctx.fillRect(width / 2 + 170, centerY - 125, lineW, 2);
    }

    const headlineSize = isPortrait ? 58 : width === height ? 54 : 52;
    ctx.font = `700 ${headlineSize}px Outfit, "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const lines = wrapTextLines(ctx, scene.headline, width - sidePad * 2.4, 4);
    const lineH = headlineSize * 1.18;
    const startY = centerY - ((lines.length - 1) * lineH) / 2;

    let wordIdx = 0;
    lines.forEach((line, li) => {
      const words = line.split(' ').filter(Boolean);
      const spaceW = ctx.measureText(' ').width;
      let cx = width / 2 - ctx.measureText(line).width / 2;
      words.forEach((w) => {
        const wProg = easeOutCubic((sceneElapsed - wordIdx * 0.055) / 0.28);
        ctx.fillStyle = `rgba(255,255,255,${wProg})`;
        ctx.fillText(w, cx, startY + li * lineH + (1 - wProg) * 16);
        cx += ctx.measureText(w).width + spaceW;
        wordIdx += 1;
      });
    });

    if (scene.subtext) {
      const subProg = easeOutCubic((sceneElapsed - 0.25) / 0.45);
      ctx.font = `500 ${isPortrait ? 27 : 24}px "Plus Jakarta Sans", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = `rgba(203, 213, 225, ${0.9 * subProg})`;
      const subLines = wrapTextLines(ctx, scene.subtext, width - sidePad * 2.4, 3);
      subLines.forEach((line, i) => {
        ctx.fillText(
          line,
          width / 2,
          startY + lines.length * lineH + 30 + i * 32
        );
      });
    }
  } else if (scene.layout === 'map-route') {
    // Top Header
    let mapTop = headerTop;
    if (scene.chapterLabel) {
      ctx.font = `700 16px "JetBrains Mono", monospace`;
      ctx.fillStyle = scene.accentColor;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(scene.chapterLabel.toUpperCase(), sidePad, mapTop);
      mapTop += 26;
    }

    const headSize = isPortrait ? 38 : 34;
    ctx.font = `700 ${headSize}px Outfit, "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const headLines = wrapTextLines(ctx, scene.headline, width - sidePad * 2, 2);
    headLines.forEach((l) => {
      ctx.fillText(l, sidePad, mapTop);
      mapTop += headSize * 1.15;
    });

    mapTop += 16;
    const mapX = sidePad;
    const mapW = width - sidePad * 2;
    const mapH = Math.max(220, contentBottom - mapTop - 16);

    // Cartographic Map Container
    ctx.save();
    ctx.fillStyle = 'rgba(10, 14, 24, 0.85)';
    drawRoundedRect(ctx, mapX, mapTop, mapW, mapH, 20);
    ctx.fill();
    ctx.strokeStyle = hexToRgba(scene.accentColor, 0.35);
    ctx.lineWidth = 1.5;
    drawRoundedRect(ctx, mapX, mapTop, mapW, mapH, 20);
    ctx.stroke();

    // Lat/Lon Map Grid inside Map Box
    ctx.beginPath();
    drawRoundedRect(ctx, mapX, mapTop, mapW, mapH, 20);
    ctx.clip();

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 6; i++) {
      const gx = mapX + (mapW / 6) * i;
      ctx.beginPath();
      ctx.moveTo(gx, mapTop);
      ctx.lineTo(gx, mapTop + mapH);
      ctx.stroke();
    }
    for (let j = 1; j < 5; j++) {
      const gy = mapTop + (mapH / 5) * j;
      ctx.beginPath();
      ctx.moveTo(mapX, gy);
      ctx.lineTo(mapX + mapW, gy);
      ctx.stroke();
    }

    // Topographic Contour Arcs
    ctx.strokeStyle = hexToRgba(scene.accentColor, 0.09);
    ctx.lineWidth = 1.5;
    [0.25, 0.45, 0.65].forEach((r) => {
      ctx.beginPath();
      ctx.arc(mapX + mapW * 0.5, mapTop + mapH * 0.5, mapW * r, 0, Math.PI * 2);
      ctx.stroke();
    });

    const pts = (scene.mapPoints ?? []).map((p) => ({
      label: p.label,
      px: mapX + 48 + p.x * (mapW - 96),
      py: mapTop + 44 + p.y * (mapH - 88),
    }));

    if (pts.length >= 2) {
      const totalSegs = pts.length - 1;
      const routeProg = easeOutCubic(sceneElapsed / Math.min(2.6, sceneDuration * 0.65));
      const drawnFloat = routeProg * totalSegs;

      ctx.strokeStyle = scene.accentColor;
      ctx.lineWidth = 4;
      ctx.setLineDash([10, 7]);
      ctx.beginPath();
      ctx.moveTo(pts[0].px, pts[0].py);

      for (let i = 0; i < totalSegs; i++) {
        const segFrac = Math.min(1, Math.max(0, drawnFloat - i));
        if (segFrac <= 0) break;
        const nextX = pts[i].px + (pts[i + 1].px - pts[i].px) * segFrac;
        const nextY = pts[i].py + (pts[i + 1].py - pts[i].py) * segFrac;
        ctx.lineTo(nextX, nextY);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Waypoint Pins & Labels
    pts.forEach((pt, idx) => {
      const ptProg = easeOutCubic((sceneElapsed - idx * 0.25) / 0.35);
      if (ptProg <= 0) return;

      const pulseR = 12 + Math.sin(t * 4 + idx) * 4;
      ctx.fillStyle = hexToRgba(scene.accentColor, 0.22 * ptProg);
      ctx.beginPath();
      ctx.arc(pt.px, pt.py, pulseR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = scene.accentColor;
      ctx.beginPath();
      ctx.arc(pt.px, pt.py, 6, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = `600 ${isPortrait ? 17 : 16}px "JetBrains Mono", monospace`;
      const lw = ctx.measureText(pt.label).width + 18;
      const lh = 28;
      const labelY = pt.py > mapTop + mapH * 0.72 ? pt.py - 40 : pt.py + 14;
      const labelX = Math.min(
        mapX + mapW - lw - 10,
        Math.max(mapX + 10, pt.px - lw / 2)
      );

      ctx.fillStyle = 'rgba(11, 13, 18, 0.9)';
      drawRoundedRect(ctx, labelX, labelY, lw, lh, 6);
      ctx.fill();
      ctx.strokeStyle = hexToRgba(scene.accentColor, 0.5);
      ctx.lineWidth = 1;
      drawRoundedRect(ctx, labelX, labelY, lw, lh, 6);
      ctx.stroke();

      ctx.fillStyle = '#F8FAFC';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pt.label, labelX + lw / 2, labelY + lh / 2 + 1);
    });

    ctx.restore();
  } else if (scene.layout === 'comparison-vs') {
    let bodyTop = headerTop;
    if (scene.chapterLabel) {
      ctx.font = `700 16px "JetBrains Mono", monospace`;
      ctx.fillStyle = scene.accentColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(scene.chapterLabel.toUpperCase(), width / 2, bodyTop);
      bodyTop += 26;
    }

    const headSize = isPortrait ? 38 : 34;
    ctx.font = `700 ${headSize}px Outfit, "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const headLines = wrapTextLines(ctx, scene.headline, width - sidePad * 2, 2);
    headLines.forEach((l) => {
      ctx.fillText(l, width / 2, bodyTop);
      bodyTop += headSize * 1.15;
    });

    bodyTop += 18;
    const availH = Math.max(240, contentBottom - bodyTop - 10);
    const leftCard = scene.leftCard ?? {
      title: 'Official Account',
      badge: 'VIEW A',
      points: ['Primary documented evidence'],
    };
    const rightCard = scene.rightCard ?? {
      title: 'Competing Theory',
      badge: 'VIEW B',
      points: ['Alternative interpretation'],
    };

    const leftProg = easeOutCubic(sceneElapsed / 0.45);
    const rightProg = easeOutCubic((sceneElapsed - 0.16) / 0.45);

    if (isPortrait) {
      const gap = 36;
      const cardH = (availH - gap) / 2;
      const cardW = width - sidePad * 2;
      drawComparisonPanel(
        ctx,
        leftCard,
        sidePad,
        bodyTop,
        cardW,
        cardH,
        '#6366F1',
        leftProg,
        true
      );
      drawComparisonPanel(
        ctx,
        rightCard,
        sidePad,
        bodyTop + cardH + gap,
        cardW,
        cardH,
        '#F59E0B',
        rightProg,
        true
      );

      // VS Circle
      ctx.fillStyle = '#0B0D12';
      ctx.beginPath();
      ctx.arc(width / 2, bodyTop + cardH + gap / 2, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#343D54';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.font = '700 15px "JetBrains Mono", monospace';
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('VS', width / 2, bodyTop + cardH + gap / 2 + 1);
    } else {
      const gap = 42;
      const cardW = (width - sidePad * 2 - gap) / 2;
      const cardH = Math.min(340, availH);
      drawComparisonPanel(
        ctx,
        leftCard,
        sidePad,
        bodyTop,
        cardW,
        cardH,
        '#6366F1',
        leftProg,
        false
      );
      drawComparisonPanel(
        ctx,
        rightCard,
        sidePad + cardW + gap,
        bodyTop,
        cardW,
        cardH,
        '#F59E0B',
        rightProg,
        false
      );

      ctx.fillStyle = '#0B0D12';
      ctx.beginPath();
      ctx.arc(width / 2, bodyTop + cardH / 2, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#343D54';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.font = '700 16px "JetBrains Mono", monospace';
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('VS', width / 2, bodyTop + cardH / 2 + 1);
    }
  } else if (scene.layout === 'evidence-board') {
    let boardTop = headerTop;
    if (scene.chapterLabel) {
      ctx.font = `700 16px "JetBrains Mono", monospace`;
      ctx.fillStyle = scene.accentColor;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(scene.chapterLabel.toUpperCase(), sidePad, boardTop);
      boardTop += 26;
    }

    const headSize = isPortrait ? 36 : 32;
    ctx.font = `700 ${headSize}px Outfit, "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const headLines = wrapTextLines(ctx, scene.headline, width - sidePad * 2, 2);
    headLines.forEach((l) => {
      ctx.fillText(l, sidePad, boardTop);
      boardTop += headSize * 1.15;
    });

    boardTop += 16;
    const boardX = sidePad;
    const boardW = width - sidePad * 2;
    const boardH = Math.max(220, contentBottom - boardTop - 14);

    ctx.fillStyle = 'rgba(13, 17, 27, 0.88)';
    drawRoundedRect(ctx, boardX, boardTop, boardW, boardH, 20);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1.5;
    drawRoundedRect(ctx, boardX, boardTop, boardW, boardH, 20);
    ctx.stroke();

    const nodes = (scene.nodes ?? []).map((n) => ({
      label: n.label,
      role: n.role,
      nx: boardX + 86 + n.x * (boardW - 172),
      ny: boardTop + 56 + n.y * (boardH - 112),
    }));

    // Connecting Investigation Threads
    if (nodes.length >= 2) {
      const lineProg = easeOutCubic(sceneElapsed / 1.5);
      ctx.save();
      ctx.strokeStyle = hexToRgba(scene.accentColor, 0.72);
      ctx.lineWidth = 2.5;
      for (let i = 0; i < nodes.length - 1; i++) {
        const segFrac = Math.min(1, Math.max(0, lineProg * (nodes.length - 1) - i));
        if (segFrac <= 0) break;
        ctx.beginPath();
        ctx.moveTo(nodes[i].nx, nodes[i].ny);
        ctx.lineTo(
          nodes[i].nx + (nodes[i + 1].nx - nodes[i].nx) * segFrac,
          nodes[i].ny + (nodes[i + 1].ny - nodes[i].ny) * segFrac
        );
        ctx.stroke();
      }
      ctx.restore();
    }

    // Node Cards
    nodes.forEach((node, idx) => {
      const nProg = easeOutBack((sceneElapsed - idx * 0.2) / 0.35);
      if (nProg <= 0) return;

      const cardW = isPortrait ? 180 : 196;
      const cardH = 70;
      const cx = Math.min(
        boardX + boardW - cardW - 12,
        Math.max(boardX + 12, node.nx - cardW / 2)
      );
      const cy = Math.min(
        boardTop + boardH - cardH - 12,
        Math.max(boardTop + 12, node.ny - cardH / 2)
      );

      ctx.save();
      ctx.globalAlpha = Math.min(1, nProg);
      ctx.fillStyle = '#141821';
      drawRoundedRect(ctx, cx, cy, cardW, cardH, 12);
      ctx.fill();
      ctx.strokeStyle = hexToRgba(scene.accentColor, 0.65);
      ctx.lineWidth = 1.5;
      drawRoundedRect(ctx, cx, cy, cardW, cardH, 12);
      ctx.stroke();

      // Pin Dot
      ctx.fillStyle = scene.accentColor;
      ctx.beginPath();
      ctx.arc(cx + cardW / 2, cy, 5, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = '700 16px Outfit, "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(node.label.slice(0, 20), cx + cardW / 2, cy + 26);

      ctx.font = '500 13px "JetBrains Mono", monospace';
      ctx.fillStyle = '#94A3B8';
      ctx.fillText(node.role.slice(0, 22), cx + cardW / 2, cy + 49);
      ctx.restore();
    });
  } else if (scene.layout === 'stat-stamp') {
    const centerY = (headerTop + contentBottom) / 2;

    if (scene.chapterLabel) {
      ctx.font = `700 17px "JetBrains Mono", monospace`;
      ctx.fillStyle = scene.accentColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(scene.chapterLabel.toUpperCase(), width / 2, centerY - 155);
    }

    const statStr = scene.bigStat ?? '100%';
    const statLen = statStr.length;
    const baseStatSize = isPortrait ? 118 : 132;
    const statSize =
      statLen > 8
        ? Math.round(baseStatSize * 0.62)
        : statLen > 5
          ? Math.round(baseStatSize * 0.8)
          : baseStatSize;

    const popScale = 0.84 + 0.16 * easeOutBack(sceneElapsed / 0.42);
    ctx.save();
    ctx.translate(width / 2, centerY - 38);
    ctx.scale(popScale, popScale);
    ctx.font = `700 ${statSize}px "JetBrains Mono", Outfit, monospace`;
    ctx.fillStyle = scene.accentColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(statStr, 0, 0);
    ctx.restore();

    const headSize = isPortrait ? 40 : 38;
    ctx.font = `700 ${headSize}px Outfit, "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const headLines = wrapTextLines(ctx, scene.headline, width - sidePad * 2.2, 2);
    headLines.forEach((line, idx) => {
      ctx.fillText(line, width / 2, centerY + 62 + idx * (headSize * 1.18));
    });

    if (scene.subtext) {
      ctx.font = `500 ${isPortrait ? 23 : 21}px "Plus Jakarta Sans", system-ui, sans-serif`;
      ctx.fillStyle = 'rgba(203, 213, 225, 0.86)';
      const subLines = wrapTextLines(ctx, scene.subtext, width - sidePad * 2.4, 2);
      subLines.forEach((line, idx) => {
        ctx.fillText(
          line,
          width / 2,
          centerY + 68 + headLines.length * (headSize * 1.18) + idx * 28
        );
      });
    }
  } else {
    // timeline-flow
    let trackTop = headerTop;
    if (scene.chapterLabel) {
      ctx.font = `700 16px "JetBrains Mono", monospace`;
      ctx.fillStyle = scene.accentColor;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(scene.chapterLabel.toUpperCase(), sidePad, trackTop);
      trackTop += 26;
    }

    const headSize = isPortrait ? 38 : 34;
    ctx.font = `700 ${headSize}px Outfit, "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const headLines = wrapTextLines(ctx, scene.headline, width - sidePad * 2, 2);
    headLines.forEach((l) => {
      ctx.fillText(l, sidePad, trackTop);
      trackTop += headSize * 1.15;
    });

    const nodes = (scene.nodes ?? []).slice(0, 5);
    const items =
      nodes.length > 0
        ? nodes
        : [
            { label: 'Phase 01', role: 'Start', x: 0.2, y: 0.5 },
            { label: 'Phase 02', role: 'Turning Point', x: 0.5, y: 0.5 },
            { label: 'Phase 03', role: 'Resolution', x: 0.8, y: 0.5 },
          ];

    const lineProg = easeOutCubic(sceneElapsed / 1.4);

    if (isPortrait) {
      const startY = trackTop + 36;
      const endY = contentBottom - 40;
      const lineX = sidePad + 28;

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(lineX, startY);
      ctx.lineTo(lineX, endY);
      ctx.stroke();

      ctx.strokeStyle = scene.accentColor;
      ctx.beginPath();
      ctx.moveTo(lineX, startY);
      ctx.lineTo(lineX, startY + (endY - startY) * lineProg);
      ctx.stroke();

      const stepY = items.length > 1 ? (endY - startY) / (items.length - 1) : 0;
      items.forEach((item, idx) => {
        const iy = startY + idx * stepY;
        const reached = lineProg >= idx / Math.max(1, items.length - 1) - 0.05;

        ctx.fillStyle = reached ? scene.accentColor : '#1E2538';
        ctx.beginPath();
        ctx.arc(lineX, iy, 10, 0, Math.PI * 2);
        ctx.fill();

        ctx.font = '700 16px "JetBrains Mono", monospace';
        ctx.fillStyle = reached ? scene.accentColor : '#64748B';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        ctx.fillText(item.role.toUpperCase(), lineX + 26, iy - 2);

        ctx.font = '600 24px Outfit, "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillStyle = reached ? '#FFFFFF' : '#94A3B8';
        ctx.textBaseline = 'top';
        ctx.fillText(item.label, lineX + 26, iy + 2);
      });
    } else {
      const midY = (trackTop + contentBottom) / 2 + 12;
      const startX = sidePad + 64;
      const endX = width - sidePad - 64;

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(startX, midY);
      ctx.lineTo(endX, midY);
      ctx.stroke();

      ctx.strokeStyle = scene.accentColor;
      ctx.beginPath();
      ctx.moveTo(startX, midY);
      ctx.lineTo(startX + (endX - startX) * lineProg, midY);
      ctx.stroke();

      const stepX = items.length > 1 ? (endX - startX) / (items.length - 1) : 0;
      items.forEach((item, idx) => {
        const ix = startX + idx * stepX;
        const reached = lineProg >= idx / Math.max(1, items.length - 1) - 0.05;
        const above = idx % 2 === 0;

        ctx.fillStyle = reached ? scene.accentColor : '#1E2538';
        ctx.beginPath();
        ctx.arc(ix, midY, 11, 0, Math.PI * 2);
        ctx.fill();

        ctx.font = '700 16px "JetBrains Mono", monospace';
        ctx.fillStyle = reached ? scene.accentColor : '#64748B';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(item.role.toUpperCase(), ix, midY + (above ? -56 : 34));

        ctx.font = '600 20px Outfit, "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillStyle = reached ? '#FFFFFF' : '#94A3B8';
        const wrapped = wrapTextLines(ctx, item.label, 190, 2);
        wrapped.forEach((l, li) => {
          ctx.fillText(
            l,
            ix,
            midY + (above ? -30 + li * 22 : 60 + li * 22)
          );
        });
      });
    }
  }

  // 4. Optional Documentary Stamp Badge Overlay
  if (scene.stamp) {
    drawStampBadge(
      ctx,
      scene.stamp,
      isPortrait ? width - 135 : width - 165,
      isPortrait ? headerTop + 26 : headerTop + 24,
      sceneElapsed,
      scene.accentColor,
      isPortrait
    );
  }

  ctx.restore(); // End Camera Motion Transform

  // 5. Top Story Progress Segments (Static HUD)
  ctx.save();
  const segGap = 8;
  const totalBarW = width - sidePad * 2;
  const segCount = project.scenes.length;
  const segW = (totalBarW - segGap * (segCount - 1)) / segCount;

  for (let i = 0; i < segCount; i++) {
    const sx = sidePad + i * (segW + segGap);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    drawRoundedRect(ctx, sx, topPad, segW, 5, 3);
    ctx.fill();

    let fillRatio = 0;
    if (i < activeIndex) fillRatio = 1;
    else if (i === activeIndex) fillRatio = sceneProgress;

    if (fillRatio > 0) {
      ctx.fillStyle = scene.accentColor;
      drawRoundedRect(ctx, sx, topPad, segW * fillRatio, 5, 3);
      ctx.fill();
    }
  }

  ctx.fillStyle = 'rgba(248, 250, 252, 0.72)';
  ctx.font = `600 ${isPortrait ? 18 : 16}px "JetBrains Mono", monospace`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(
    `SCENE ${String(activeIndex + 1).padStart(2, '0')} / ${String(segCount).padStart(2, '0')} · ${scene.layout.toUpperCase()}`,
    sidePad,
    topPad + 16
  );
  ctx.restore();

  // 6. Synced Bottom Caption Bar
  if (showCaptions && scene.caption) {
    ctx.save();
    ctx.globalAlpha = enterProgress * exitAlpha;
    const captionFontSize = isPortrait ? 25 : 22;
    ctx.font = `600 ${captionFontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
    const captionMaxW = width - sidePad * 2.4;
    const captionLines = wrapTextLines(ctx, scene.caption, captionMaxW, 2);
    const boxPadY = 16;
    const boxH = captionLines.length * (captionFontSize * 1.32) + boxPadY * 2;
    const boxW = Math.min(width - sidePad * 1.6, captionMaxW + 44);
    const boxX = (width - boxW) / 2;
    const boxY = height - boxH - (isPortrait ? 52 : 28);

    ctx.fillStyle = 'rgba(11, 13, 18, 0.88)';
    drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 14);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 1.5;
    drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 14);
    ctx.stroke();

    ctx.fillStyle = scene.accentColor;
    drawRoundedRect(ctx, boxX + 12, boxY, (boxW - 24) * sceneProgress, 3, 2);
    ctx.fill();

    ctx.fillStyle = '#F8FAFC';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    captionLines.forEach((line, idx) => {
      const ly = boxY + boxPadY + (idx + 0.5) * (captionFontSize * 1.32);
      ctx.fillText(line, width / 2, ly);
    });
    ctx.restore();
  }
}

function pickSupportedRecorderFormat(): { mimeType: string; ext: string } | null {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') {
    return null;
  }

  const candidates = [
    { mimeType: 'video/webm;codecs=vp9', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp8', ext: 'webm' },
    { mimeType: 'video/webm', ext: 'webm' },
    { mimeType: 'video/mp4', ext: 'mp4' },
  ];

  if (typeof MediaRecorder.isTypeSupported === 'function') {
    for (const candidate of candidates) {
      if (MediaRecorder.isTypeSupported(candidate.mimeType)) {
        return candidate;
      }
    }
  }

  return { mimeType: '', ext: 'webm' };
}

export function CanvasVideoPlayer({
  project,
  previewAspectRatio,
  isGenerating = false,
  voiceoverEnabled = false,
  onSpeakScene,
  onStopVoiceover,
}: CanvasVideoPlayerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(() => Boolean(project));
  const [currentTime, setCurrentTime] = useState(0);
  const [showCaptions, setShowCaptions] = useState(true);
  const [showCodeModal, setShowCodeModal] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const [isRecording, setIsRecording] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportSuccess, setExportSuccess] = useState(false);

  const timeRef = useRef(0);
  const lastFrameRef = useRef<number | null>(null);
  const isRecordingRef = useRef(false);
  const exportCancelledRef = useRef(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const lastSpokenSceneKeyRef = useRef<string | null>(null);

  const activeAspectRatio = project?.aspectRatio ?? previewAspectRatio;
  const dims = getCanvasDimensions(activeAspectRatio);

  useEffect(() => {
    return () => {
      exportCancelledRef.current = true;
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== 'inactive'
      ) {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore cleanup errors
        }
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
      onStopVoiceover?.();
    };
  }, [onStopVoiceover]);

  useEffect(() => {
    if (!isPlaying || !voiceoverEnabled || isRecording) {
      lastSpokenSceneKeyRef.current = null;
      onStopVoiceover?.();
    }
  }, [isPlaying, voiceoverEnabled, isRecording, onStopVoiceover]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !project || isGenerating) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr =
      typeof window !== 'undefined'
        ? Math.min(2, window.devicePixelRatio || 1)
        : 1;
    const targetW = Math.round(dims.width * dpr);
    const targetH = Math.round(dims.height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    let rafId = 0;

    const drawCurrent = (timeSec: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderDocumentarySceneFrame(
        ctx,
        project,
        timeSec,
        dims.width,
        dims.height,
        showCaptions
      );
    };

    const tick = (now: number) => {
      if (isPlaying) {
        if (lastFrameRef.current !== null) {
          const deltaSec = Math.min(0.1, (now - lastFrameRef.current) / 1000);
          const total = Math.max(1, project.totalDurationSec);

          if (isRecordingRef.current) {
            const nextSec = timeRef.current + deltaSec;
            if (nextSec >= total) {
              timeRef.current = total;
              setCurrentTime(total);
              setExportProgress(100);
              drawCurrent(total - 0.01);

              if (
                mediaRecorderRef.current &&
                mediaRecorderRef.current.state === 'recording'
              ) {
                mediaRecorderRef.current.stop();
              }
              setIsPlaying(false);
              return;
            }
            timeRef.current = nextSec;
            setCurrentTime(nextSec);
            setExportProgress(Math.min(99, Math.round((nextSec / total) * 100)));
          } else {
            timeRef.current = (timeRef.current + deltaSec) % total;
            setCurrentTime(timeRef.current);
          }
        }
        lastFrameRef.current = now;

        if (voiceoverEnabled && !isRecordingRef.current && onSpeakScene) {
          const activeIdx = getActiveSceneIndex(project, timeRef.current);
          const scene = project.scenes[activeIdx];
          const speakKey = `${project.id}:${scene.id}:${activeIdx}`;
          if (lastSpokenSceneKeyRef.current !== speakKey) {
            lastSpokenSceneKeyRef.current = speakKey;
            onSpeakScene(scene.caption || scene.headline);
          }
        }
      } else {
        lastFrameRef.current = null;
      }

      drawCurrent(timeRef.current);
      rafId = window.requestAnimationFrame(tick);
    };

    drawCurrent(timeRef.current);
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [
    project,
    isGenerating,
    isPlaying,
    dims.width,
    dims.height,
    showCaptions,
    voiceoverEnabled,
    onSpeakScene,
  ]);

  function handleSeek(nextSec: number) {
    if (!project || isRecording) return;
    const clamped = Math.min(project.totalDurationSec, Math.max(0, nextSec));
    timeRef.current = clamped;
    lastFrameRef.current = null;
    lastSpokenSceneKeyRef.current = null;
    onStopVoiceover?.();
    setCurrentTime(clamped);

    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      const dpr =
        typeof window !== 'undefined'
          ? Math.min(2, window.devicePixelRatio || 1)
          : 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderDocumentarySceneFrame(
        ctx,
        project,
        clamped,
        dims.width,
        dims.height,
        showCaptions
      );
    }
  }

  function handleRestart() {
    if (isRecording) return;
    handleSeek(0);
    setIsPlaying(true);
  }

  function handleCancelExport() {
    exportCancelledRef.current = true;
    isRecordingRef.current = false;
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== 'inactive'
    ) {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore stop errors
      }
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setIsRecording(false);
    setExportProgress(0);
  }

  function handleDownloadVideo() {
    if (!project || isRecording) return;
    setExportError(null);
    setExportSuccess(false);
    onStopVoiceover?.();

    const canvas = canvasRef.current;
    if (!canvas || typeof canvas.captureStream !== 'function') {
      setExportError(
        'Your browser does not support HTML5 Canvas video recording (captureStream). Try Chrome, Edge, or Firefox.'
      );
      return;
    }

    const format = pickSupportedRecorderFormat();
    if (!format) {
      setExportError(
        'MediaRecorder is not supported in this browser. You can still inspect and copy the generated Canvas code.'
      );
      return;
    }

    try {
      const stream = canvas.captureStream(30);
      streamRef.current = stream;

      const recorderOptions: MediaRecorderOptions = format.mimeType
        ? { mimeType: format.mimeType, videoBitsPerSecond: 4_500_000 }
        : { videoBitsPerSecond: 4_500_000 };

      const recorder = new MediaRecorder(stream, recorderOptions);
      mediaRecorderRef.current = recorder;
      const chunks: BlobPart[] = [];
      exportCancelledRef.current = false;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunks.push(event.data);
        }
      };

      recorder.onerror = () => {
        isRecordingRef.current = false;
        setIsRecording(false);
        stream.getTracks().forEach((track) => track.stop());
        setExportError('Video recording failed in this browser. Please try again.');
      };

      recorder.onstop = () => {
        isRecordingRef.current = false;
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        setIsRecording(false);

        if (exportCancelledRef.current || chunks.length === 0) {
          return;
        }

        const blobType = recorder.mimeType || format.mimeType || 'video/webm';
        const ext = blobType.includes('mp4') ? 'mp4' : 'webm';
        const blob = new Blob(chunks, { type: blobType });
        const url = URL.createObjectURL(blob);

        const slug = project.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '');
        const filename = `${slug || 'framescript-doc'}-${project.aspectRatio.replace(':', 'x')}.${ext}`;

        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        window.setTimeout(() => URL.revokeObjectURL(url), 1500);
        setExportSuccess(true);
        window.setTimeout(() => setExportSuccess(false), 3500);
      };

      timeRef.current = 0;
      lastFrameRef.current = null;
      setCurrentTime(0);
      setExportProgress(0);
      isRecordingRef.current = true;
      setIsRecording(true);
      setIsPlaying(true);

      recorder.start(250);
    } catch {
      isRecordingRef.current = false;
      setIsRecording(false);
      setExportError(
        'Could not start MediaRecorder in this browser. Try a modern Chromium or Firefox browser.'
      );
    }
  }

  async function handleCopyCode() {
    if (!project?.generatedCode) return;
    try {
      await navigator.clipboard.writeText(project.generatedCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  }

  const stageAspectClass =
    activeAspectRatio === '9:16'
      ? 'aspect-[9/16] w-full max-w-[270px] sm:max-w-[320px] mx-auto'
      : activeAspectRatio === '1:1'
        ? 'aspect-square w-full max-w-[320px] sm:max-w-[420px] mx-auto'
        : 'aspect-video w-full';

  const activeSceneIndex = project
    ? getActiveSceneIndex(project, currentTime)
    : 0;

  return (
    <div className="rounded-2xl bg-[#141821] border border-[#232938] p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-base sm:text-lg font-semibold text-white truncate">
            {isGenerating
              ? 'Directing Documentary Scenes...'
              : project
                ? project.title
                : 'Documentary Canvas Stage'}
          </h2>
          <p className="text-xs text-slate-400 font-mono tabular-nums">
            {activeAspectRatio} · {dims.width}×{dims.height}
            {project && !isGenerating ? ` · ${project.scenes.length} scenes` : ''}
          </p>
        </div>

        {project && !isGenerating && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {voiceoverEnabled && isPlaying && !isRecording && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-1.5 text-[11px] font-medium text-emerald-300">
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Voice</span>
              </span>
            )}

            <button
              type="button"
              onClick={() => setShowCaptions((prev) => !prev)}
              aria-pressed={showCaptions}
              className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1] ${
                showCaptions
                  ? 'bg-[#6366F1]/15 border-[#6366F1]/50 text-[#C4B5FD]'
                  : 'bg-[#1B2130] border-[#2B3347] text-slate-400 hover:text-white'
              }`}
            >
              {showCaptions ? (
                <>
                  <Captions className="h-4 w-4" aria-hidden="true" />
                  <span>Captions On</span>
                </>
              ) : (
                <>
                  <CaptionsOff className="h-4 w-4" aria-hidden="true" />
                  <span>Captions Off</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowCodeModal(true)}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-[#1B2130] hover:bg-[#232B3E] border border-[#2B3347] px-3 py-2 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1]"
            >
              <Code2 className="h-4 w-4 text-[#8B5CF6]" aria-hidden="true" />
              <span>View Code</span>
            </button>
          </div>
        )}
      </div>

      {/* Responsive Canvas Stage */}
      <div className="w-full rounded-xl bg-[#0B0D12] border border-[#232938] p-3 sm:p-4 flex items-center justify-center overflow-hidden">
        {isGenerating ? (
          <div
            aria-busy="true"
            aria-label="Generating documentary scenes"
            className={`${stageAspectClass} rounded-xl border border-[#232938] bg-[#101420] p-6 flex flex-col justify-between animate-pulse`}
          >
            <div className="flex gap-1.5">
              <div className="h-1.5 flex-1 rounded-full bg-[#232938]" />
              <div className="h-1.5 flex-1 rounded-full bg-[#232938]" />
              <div className="h-1.5 flex-1 rounded-full bg-[#232938]" />
              <div className="h-1.5 flex-1 rounded-full bg-[#232938]" />
            </div>
            <div className="space-y-3 my-auto">
              <div className="h-6 w-3/4 mx-auto rounded-lg bg-[#1D2336]" />
              <div className="h-4 w-1/2 mx-auto rounded-lg bg-[#191F30]" />
              <div className="flex items-center justify-center gap-2 pt-2 text-xs font-medium text-[#A5B4FC]">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Adapting documentary layouts &amp; scenes...</span>
              </div>
            </div>
            <div className="h-10 w-5/6 mx-auto rounded-xl bg-[#191F30]" />
          </div>
        ) : project ? (
          <div
            className={`${stageAspectClass} relative rounded-xl overflow-hidden shadow-2xl shadow-black/60 border border-[#232938]`}
          >
            <canvas ref={canvasRef} className="h-full w-full block" />
          </div>
        ) : (
          <div
            className={`${stageAspectClass} rounded-xl border border-dashed border-[#2A3245] bg-[#0E1118] flex flex-col items-center justify-center p-6 text-center space-y-3`}
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#141821] border border-[#232938] text-slate-400">
              <Film className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="space-y-1 max-w-xs">
              <p className="text-sm font-medium text-slate-200">
                Canvas Stage Ready ({previewAspectRatio})
              </p>
              <p className="text-xs text-slate-400">
                Generate a documentary to render animated map routes, evidence boards, comparisons, stats, and stamps.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Interactive Playback Controls + Export */}
      {project && !isGenerating && (
        <div className="space-y-3 pt-1">
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 sm:gap-3">
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsPlaying((prev) => !prev)}
                disabled={isRecording}
                aria-label={isPlaying ? 'Pause video' : 'Play video'}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] text-white hover:opacity-95 disabled:opacity-60 transition-opacity shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6]"
              >
                {isPlaying ? (
                  <Pause className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Play className="h-4 w-4 ml-0.5" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={handleRestart}
                disabled={isRecording}
                aria-label="Restart video"
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl bg-[#1B2130] hover:bg-[#232B3E] border border-[#2B3347] text-slate-200 disabled:opacity-50 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1]"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 min-w-[120px] px-1">
              <input
                type="range"
                aria-label="Seek video timeline"
                min={0}
                max={project.totalDurationSec}
                step={0.05}
                value={currentTime}
                disabled={isRecording}
                onChange={(e) => handleSeek(Number(e.target.value))}
                className="w-full h-2 rounded-lg appearance-none cursor-pointer bg-[#232938] accent-[#6366F1] disabled:opacity-60"
              />
            </div>

            <span className="text-[11px] sm:text-xs font-mono tabular-nums text-slate-300 whitespace-nowrap shrink-0">
              {formatClock(currentTime)} / {formatClock(project.totalDurationSec)}
            </span>
          </div>

          {/* Scene Jump Strip */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {project.scenes.map((scene, idx) => {
              const isCurrent = idx === activeSceneIndex;
              return (
                <button
                  key={scene.id}
                  type="button"
                  disabled={isRecording}
                  onClick={() => handleSeek(scene.startSec)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1] ${
                    isCurrent
                      ? 'bg-[#6366F1]/15 border-[#6366F1] text-white'
                      : 'bg-[#0B0D12] border-[#232938] text-slate-400 hover:text-white'
                  }`}
                >
                  <span className="font-mono tabular-nums mr-1.5">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <span>{scene.layout}</span>
                </button>
              );
            })}
          </div>

          {/* Download / Export Video Action Bar */}
          <div className="pt-1 space-y-2.5">
            {isRecording ? (
              <div className="rounded-xl bg-[#0B0D12] border border-[#6366F1]/40 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-medium text-white">
                    <Loader2 className="h-4 w-4 animate-spin text-[#8B5CF6]" aria-hidden="true" />
                    <span className="tabular-nums">
                      Recording video ({exportProgress}% · {formatClock(currentTime)} /{' '}
                      {formatClock(project.totalDurationSec)})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCancelExport}
                    className="min-h-[36px] rounded-lg border border-[#232938] bg-[#141821] hover:bg-[#1B2130] px-3 py-1 text-xs font-medium text-slate-300 transition-colors"
                  >
                    Cancel
                  </button>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#232938] overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] transition-all duration-150"
                    style={{ width: `${exportProgress}%` }}
                  />
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleDownloadVideo}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#1B2130] hover:bg-[#232B3E] border border-[#2B3347] px-4 py-2.5 text-sm font-medium text-white transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1]"
              >
                <Download className="h-4 w-4 text-[#8B5CF6]" aria-hidden="true" />
                <span>Download Video (.webm)</span>
              </button>
            )}

            {exportSuccess && (
              <div
                role="status"
                className="flex items-center gap-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-2.5 text-xs text-emerald-200"
              >
                <Check className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
                <span>Documentary video exported and downloaded to your device.</span>
              </div>
            )}

            {exportError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-200"
              >
                <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{exportError}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Generated Code Viewer Modal */}
      {showCodeModal && project && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Generated Documentary Canvas Code"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-2xl max-h-[85vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-[#141821] border border-[#232938] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[#232938]">
              <div className="min-w-0">
                <h3 className="font-display text-base font-semibold text-white truncate">
                  Generated Documentary Code
                </h3>
                <p className="text-xs text-slate-400 truncate">
                  {project.title} · {project.detectedStyle}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-[#1B2130] hover:bg-[#232B3E] border border-[#2B3347] px-3 py-2 text-xs font-medium text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1]"
                >
                  {copiedCode ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Copy Code</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setShowCodeModal(false)}
                  aria-label="Close code viewer"
                  className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-[#1B2130] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto p-4 sm:p-5 bg-[#0B0D12]">
              <pre className="text-xs font-mono text-slate-200 leading-relaxed whitespace-pre-wrap break-words">
                <code>{project.generatedCode}</code>
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
