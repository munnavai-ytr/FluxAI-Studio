export const CANONICAL_S = 1080;

export type TypeRole = 'display' | 'headline' | 'title' | 'body' | 'caption' | 'ui';

export const TYPE_SCALE = {
  display: 0.115,
  headline: 0.085,
  title: 0.065,
  body: 0.048,
  caption: 0.036,
  ui: 0.032,
} as const satisfies Record<TypeRole, number>;

export const TYPE_FLOORS = {
  display: 0.095,
  headline: 0.07,
  title: 0.055,
  body: 0.04,
  caption: 0.032,
  ui: 0.028,
} as const satisfies Record<TypeRole, number>;

export const SPACING = {
  xs: 0.02,
  sm: 0.04,
  md: 0.06,
  lg: 0.1,
} as const;

export const CORNER_RADIUS_TOKEN = 0.03;
export const CORNER_RADIUS_SM_TOKEN = 0.02;
export const CORNER_RADIUS_PILL_TOKEN = 0.036;
export const STROKE_TOKEN = 0.006;
export const STROKE_THIN_TOKEN = 0.003;

export const HERO_TOKENS = {
  icon: 0.3,
  iconFloor: 0.28,
  iconCompact: 0.28,
  uiIcon: 0.036,
  badgeIcon: 0.032,
  cursorSize: 0.048,
  chartMinWidthFrac: 0.6,
  uiFrameMinWidthFrac: 0.7,
  artMinWidthFrac: 0.5,
} as const;

export interface TokenSizeContext {
  S?: number;
  width: number;
  height: number;
  fontScale?: number;
}

export function getShortSide(width: number, height: number): number {
  return Math.max(1, Math.min(width, height));
}

export function resolveS(ctxOrS?: number | TokenSizeContext): number {
  if (typeof ctxOrS === 'number') {
    return Math.max(1, ctxOrS);
  }
  if (ctxOrS) {
    return ctxOrS.S ?? getShortSide(ctxOrS.width, ctxOrS.height);
  }
  return CANONICAL_S;
}

/**
 * Converts a normalized S-token ratio into concrete pixels for the given S or compile context.
 */
export function px(token: number, ctxOrS?: number | TokenSizeContext): number {
  return Math.round(token * resolveS(ctxOrS));
}

/**
 * Converts a normalized S-token ratio into canonical 1080p renderer units.
 * `src/lib/renderer.ts` scales `fontSize`, `size`, `radius`, and `strokeWidth`
 * by `Math.min(renderW, renderH) / 1080`, so layer values expressed in CANONICAL_S
 * render at the exact same S-fraction across 360p, 480p, 720p, and 1080p.
 */
export function layerPx(token: number): number {
  return Math.round(token * CANONICAL_S);
}

export function layerStroke(token = STROKE_TOKEN): number {
  return Number((token * CANONICAL_S).toFixed(1));
}

export function sizeFor(role: TypeRole, ctxOrS?: number | TokenSizeContext): number {
  return px(TYPE_SCALE[role], ctxOrS);
}

export function floorFor(role: TypeRole, ctxOrS?: number | TokenSizeContext): number {
  return Math.ceil(TYPE_FLOORS[role] * resolveS(ctxOrS));
}

export function layerFontFor(role: TypeRole, fontScale = 1, boostToken?: number): number {
  const targetRatio = boostToken ?? TYPE_SCALE[role];
  const scaled = Math.round(targetRatio * CANONICAL_S * fontScale);
  const floor = Math.ceil(TYPE_FLOORS[role] * CANONICAL_S);
  return Math.max(floor, scaled);
}

/**
 * Converts an S-relative spacing token into normalized X (0..1 of width).
 */
export function normX(token: number, ctx: { S?: number; width: number; height: number }): number {
  const s = resolveS(ctx);
  return (token * s) / Math.max(1, ctx.width);
}

/**
 * Converts an S-relative spacing token into normalized Y (0..1 of height).
 */
export function normY(token: number, ctx: { S?: number; width: number; height: number }): number {
  const s = resolveS(ctx);
  return (token * s) / Math.max(1, ctx.height);
}

export function inferTextRoleFromLayerId(layerId: string): TypeRole {
  if (layerId.startsWith('stat_num_') || layerId.startsWith('donut_pct_')) {
    return 'display';
  }
  if (
    layerId.startsWith('title_') ||
    layerId.startsWith('fb_main_') ||
    layerId.startsWith('fallback_')
  ) {
    return 'headline';
  }
  if (
    layerId.startsWith('quote_txt_') ||
    layerId.startsWith('sg_val_') ||
    layerId.startsWith('ban_t_') ||
    layerId.startsWith('bchart_t_') ||
    layerId.startsWith('lchart_t_') ||
    layerId.startsWith('lchart_end_') ||
    layerId.startsWith('cmp_at_') ||
    layerId.startsWith('cmp_bt_')
  ) {
    return 'title';
  }
  if (
    layerId.startsWith('browser_url_') ||
    layerId.startsWith('window_url_') ||
    layerId.startsWith('appbar_t_') ||
    layerId.startsWith('btn_lbl_') ||
    layerId.startsWith('inp_txt_') ||
    layerId.startsWith('tog_lbl_') ||
    layerId.startsWith('tab_txt_') ||
    layerId.startsWith('prof_') ||
    layerId.startsWith('vc_') ||
    layerId.startsWith('tc_') ||
    layerId.startsWith('lst_t_') ||
    layerId.startsWith('notif_txt_') ||
    layerId.startsWith('chat_t_') ||
    layerId.startsWith('pbar_') ||
    layerId.startsWith('ban_s_')
  ) {
    return 'ui';
  }
  if (
    layerId.startsWith('cap_') ||
    layerId.startsWith('badge_txt_') ||
    layerId.startsWith('quote_auth_') ||
    layerId.startsWith('tbl_cell_') ||
    layerId.startsWith('step_num_') ||
    layerId.startsWith('cmp_vs_') ||
    layerId.startsWith('sg_lbl_')
  ) {
    return 'caption';
  }
  return 'body';
}
