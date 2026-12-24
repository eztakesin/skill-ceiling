import { FIELD, formatKm } from '../core/balance.ts';
import type { GameEvent } from '../core/types.ts';
import { circle, easeOutCubic, text } from './draw.ts';
import { C, type Ctx } from './theme.ts';

/**
 * Short-lived visual effects: sparks, expanding rings and "+1.4 km" pop-ups.
 * Purely cosmetic and strictly bounded, so hours of booth play cannot grow memory.
 */

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  born: number;
  life: number;
  color: string;
}

interface Ring {
  x: number;
  y: number;
  born: number;
  life: number;
  from: number;
  to: number;
  color: string;
}

interface Floater {
  x: number;
  y: number;
  born: number;
  life: number;
  label: string;
  color: string;
  size: number;
}

export const FX_LIMITS = { sparks: 240, rings: 24, floaters: 24 } as const;

const CENTER = { x: FIELD.x + FIELD.w / 2, y: FIELD.y + FIELD.h / 2 };

export class Fx {
  sparks: Spark[] = [];
  rings: Ring[] = [];
  floaters: Floater[] = [];
  /** Smoothed altitude the sky is drawn at, so the background glides instead of jumping. */
  skyKm = 0;
  private lastSkyAt = -1;
  private n = 0;

  /** Glide the sky toward `targetKm`. */
  followSky(targetKm: number, now: number): number {
    if (this.lastSkyAt < 0) {
      this.skyKm = targetKm;
    } else {
      const dt = Math.min(200, Math.max(0, now - this.lastSkyAt));
      this.skyKm += (targetKm - this.skyKm) * (1 - Math.exp(-dt / 380));
    }
    this.lastSkyAt = now;
    return this.skyKm;
  }

  clear(): void {
    this.sparks.length = 0;
    this.rings.length = 0;
    this.floaters.length = 0;
  }

  consume(events: readonly GameEvent[], now: number): void {
    for (const e of events) {
      switch (e.type) {
        case 'hit': {
          const hot = e.combo >= 5;
          this.burst(e.x, e.y, now, hot ? C.amber : C.cyan, hot ? 14 : 9);
          this.ring(e.x, e.y, now, 20, 90, hot ? C.amber : C.cyan);
          this.floater(e.x, e.y - 30, now, `+${formatKm(e.km)}`, hot ? C.amber : C.white, 40);
          break;
        }
        case 'miss':
          this.floater(e.x, e.y, now, '×', C.pink, 54);
          break;
        case 'expire':
          this.ring(e.x, e.y, now, 40, 10, C.faint);
          break;
        case 'go':
          this.ring(CENTER.x, CENTER.y, now, 170, 420, C.green);
          break;
        case 'react':
          this.burst(CENTER.x, CENTER.y, now, C.green, 16);
          break;
        case 'abort':
        case 'runStart':
          this.clear();
          break;
        default:
          break;
      }
    }
  }

  draw(ctx: Ctx, now: number): void {
    this.sparks = this.sparks.filter((s) => now - s.born < s.life);
    this.rings = this.rings.filter((r) => now - r.born < r.life);
    this.floaters = this.floaters.filter((f) => now - f.born < f.life);

    ctx.save();
    for (const s of this.sparks) {
      const t = (now - s.born) / s.life;
      const d = easeOutCubic(t);
      ctx.globalAlpha = 1 - t;
      ctx.fillStyle = s.color;
      circle(ctx, s.x + s.vx * d, s.y + s.vy * d, 5 * (1 - t) + 1.5);
      ctx.fill();
    }
    for (const r of this.rings) {
      const t = (now - r.born) / r.life;
      ctx.globalAlpha = (1 - t) * 0.8;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 6 * (1 - t) + 1;
      circle(ctx, r.x, r.y, r.from + (r.to - r.from) * easeOutCubic(t));
      ctx.stroke();
    }
    ctx.restore();
    for (const f of this.floaters) {
      const t = (now - f.born) / f.life;
      text(ctx, f.label, f.x, f.y - 60 * easeOutCubic(t), { size: f.size, weight: 800, color: f.color, alpha: 1 - t * t });
    }
  }

  private burst(x: number, y: number, now: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      // Cheap deterministic scatter; no need for real randomness in sparks.
      this.n = (this.n * 1103515245 + 12345) >>> 0;
      const a = (this.n / 4294967296) * Math.PI * 2;
      this.n = (this.n * 1103515245 + 12345) >>> 0;
      const sp = 60 + (this.n / 4294967296) * 120;
      this.sparks.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, born: now, life: 420, color });
    }
    if (this.sparks.length > FX_LIMITS.sparks) this.sparks.splice(0, this.sparks.length - FX_LIMITS.sparks);
  }

  private ring(x: number, y: number, now: number, from: number, to: number, color: string): void {
    this.rings.push({ x, y, born: now, life: 380, from, to, color });
    if (this.rings.length > FX_LIMITS.rings) this.rings.splice(0, this.rings.length - FX_LIMITS.rings);
  }

  private floater(x: number, y: number, now: number, label: string, color: string, size: number): void {
    this.floaters.push({ x, y, born: now, life: 700, label, color, size });
    if (this.floaters.length > FX_LIMITS.floaters) this.floaters.splice(0, this.floaters.length - FX_LIMITS.floaters);
  }
}
