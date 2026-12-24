import type { Rect } from '../core/types.ts';
import { C, type Ctx, font } from './theme.ts';

/** Small drawing helpers shared by every scene. */

export function roundRect(ctx: Ctx, r: Rect, radius: number): void {
  const rad = Math.min(radius, r.w / 2, r.h / 2);
  ctx.beginPath();
  ctx.moveTo(r.x + rad, r.y);
  ctx.lineTo(r.x + r.w - rad, r.y);
  ctx.arcTo(r.x + r.w, r.y, r.x + r.w, r.y + rad, rad);
  ctx.lineTo(r.x + r.w, r.y + r.h - rad);
  ctx.arcTo(r.x + r.w, r.y + r.h, r.x + r.w - rad, r.y + r.h, rad);
  ctx.lineTo(r.x + rad, r.y + r.h);
  ctx.arcTo(r.x, r.y + r.h, r.x, r.y + r.h - rad, rad);
  ctx.lineTo(r.x, r.y + rad);
  ctx.arcTo(r.x, r.y, r.x + rad, r.y, rad);
  ctx.closePath();
}

export interface TextOpts {
  size: number;
  weight?: number;
  color?: string;
  align?: CanvasTextAlign;
  baseline?: CanvasTextBaseline;
  alpha?: number;
  /** Extra space between letters, in px. Drawn letter by letter so it works on every canvas. */
  spacing?: number;
  /** Dark outline behind the text, for legibility over a bright sky. */
  shadow?: boolean;
}

export function text(ctx: Ctx, str: string, x: number, y: number, o: TextOpts): void {
  ctx.save();
  ctx.font = font(o.size, o.weight ?? 700);
  ctx.textBaseline = o.baseline ?? 'middle';
  ctx.globalAlpha *= o.alpha ?? 1;
  const align = o.align ?? 'center';
  const spacing = o.spacing ?? 0;
  if (o.shadow !== false) {
    ctx.shadowColor = 'rgba(3,10,24,0.55)';
    ctx.shadowBlur = Math.max(4, o.size * 0.12);
    ctx.shadowOffsetY = Math.max(1, o.size * 0.03);
  }
  ctx.fillStyle = o.color ?? C.white;
  if (spacing === 0) {
    ctx.textAlign = align;
    ctx.fillText(str, x, y);
  } else if (supportsLetterSpacing(ctx)) {
    // One draw call (and one shadow) for the whole string. The browser adds the spacing after
    // every letter, the last one included, so shift by that trailing gap to keep it optically aligned.
    const trail = align === 'center' ? spacing / 2 : align === 'right' || align === 'end' ? spacing : 0;
    (ctx as unknown as { letterSpacing: string }).letterSpacing = `${spacing}px`;
    ctx.textAlign = align;
    ctx.fillText(str, x + trail, y);
    (ctx as unknown as { letterSpacing: string }).letterSpacing = '0px';
  } else {
    const width = textWidth(ctx, str, spacing);
    let cx = align === 'center' ? x - width / 2 : align === 'right' || align === 'end' ? x - width : x;
    ctx.textAlign = 'left';
    for (const ch of str) {
      ctx.fillText(ch, cx, y);
      cx += ctx.measureText(ch).width + spacing;
    }
  }
  ctx.restore();
}

/** Newer canvases can space letters natively; older ones get the letter-by-letter fallback. */
function supportsLetterSpacing(ctx: Ctx): boolean {
  return typeof (ctx as unknown as { letterSpacing?: unknown }).letterSpacing === 'string';
}

/** Width of `str` in the context's current font, including letter spacing. */
export function textWidth(ctx: Ctx, str: string, spacing = 0): number {
  if (spacing === 0) return ctx.measureText(str).width;
  let w = 0;
  let n = 0;
  for (const ch of str) {
    w += ctx.measureText(ch).width;
    n++;
  }
  return w + spacing * Math.max(0, n - 1);
}

export function panel(ctx: Ctx, r: Rect, radius = 28, fill: string = C.panel, stroke: string | null = C.line): void {
  ctx.save();
  roundRect(ctx, r, radius);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.lineWidth = 2;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
  ctx.restore();
}

export function circle(ctx: Ctx, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
}

export function easeOutCubic(t: number): number {
  const u = 1 - Math.min(1, Math.max(0, t));
  return 1 - u * u * u;
}

export function smoothstep(a: number, b: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** 0..1..0 pulse with the given period, for "click here" prompts. */
export function pulse(now: number, periodMs: number): number {
  return 0.5 + 0.5 * Math.sin((now / periodMs) * Math.PI * 2);
}
