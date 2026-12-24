import { STAGE } from '../core/balance.ts';
import { mulberry32 } from '../core/rng.ts';
import { smoothstep } from './draw.ts';
import type { Ctx } from './theme.ts';

/**
 * The background is the score: as altitude rises the sky goes from daylight blue through
 * deep indigo to black, clouds drop away, stars come out, an aurora appears near 85 km and
 * the curve of the planet shows once the player is in space.
 */

type Rgb = [number, number, number];

const KEYS: Array<{ km: number; top: Rgb; bottom: Rgb }> = [
  { km: 0, top: [30, 108, 204], bottom: [118, 186, 242] },
  { km: 12, top: [21, 86, 182], bottom: [84, 160, 234] },
  { km: 30, top: [13, 52, 128], bottom: [48, 126, 214] },
  { km: 50, top: [8, 26, 76], bottom: [24, 76, 160] },
  { km: 85, top: [4, 9, 32], bottom: [12, 42, 104] },
  { km: 100, top: [1, 3, 14], bottom: [7, 24, 66] },
  { km: 135, top: [0, 0, 5], bottom: [3, 10, 32] },
];

function mix(a: Rgb, b: Rgb, t: number): string {
  const c = (i: 0 | 1 | 2) => Math.round(a[i] + (b[i] - a[i]) * t);
  return `rgb(${c(0)},${c(1)},${c(2)})`;
}

export function skyColors(km: number): { top: string; bottom: string } {
  const first = KEYS[0] as (typeof KEYS)[number];
  const last = KEYS[KEYS.length - 1] as (typeof KEYS)[number];
  if (km <= first.km) return { top: mix(first.top, first.top, 0), bottom: mix(first.bottom, first.bottom, 0) };
  if (km >= last.km) return { top: mix(last.top, last.top, 0), bottom: mix(last.bottom, last.bottom, 0) };
  for (let i = 0; i < KEYS.length - 1; i++) {
    const a = KEYS[i] as (typeof KEYS)[number];
    const b = KEYS[i + 1] as (typeof KEYS)[number];
    if (km >= a.km && km <= b.km) {
      const t = (km - a.km) / (b.km - a.km);
      return { top: mix(a.top, b.top, t), bottom: mix(a.bottom, b.bottom, t) };
    }
  }
  return { top: mix(last.top, last.top, 0), bottom: mix(last.bottom, last.bottom, 0) };
}

interface Star {
  x: number;
  y: number;
  r: number;
  phase: number;
}

interface Cloud {
  x: number;
  y: number;
  s: number;
  speed: number;
}

const starRng = mulberry32(20270112);
const STARS: Star[] = Array.from({ length: 150 }, () => ({
  x: starRng() * STAGE.w,
  y: starRng() * STAGE.h,
  r: 0.8 + starRng() * 1.9,
  phase: starRng() * Math.PI * 2,
}));
const CLOUDS: Cloud[] = Array.from({ length: 9 }, (_, i) => ({
  x: starRng() * STAGE.w,
  y: (i / 9) * STAGE.h * 1.2,
  s: 0.7 + starRng() * 1.1,
  speed: 8 + starRng() * 14,
}));

function drawCloud(ctx: Ctx, x: number, y: number, s: number): void {
  ctx.beginPath();
  ctx.ellipse(x, y, 150 * s, 44 * s, 0, 0, Math.PI * 2);
  ctx.ellipse(x - 70 * s, y - 26 * s, 76 * s, 46 * s, 0, 0, Math.PI * 2);
  ctx.ellipse(x + 46 * s, y - 38 * s, 92 * s, 58 * s, 0, 0, Math.PI * 2);
  ctx.ellipse(x + 120 * s, y - 10 * s, 64 * s, 36 * s, 0, 0, Math.PI * 2);
  ctx.fill();
}

/** Paints the whole stage. `km` is the altitude to show, `now` drives slow drift and twinkle. */
export function drawSky(ctx: Ctx, km: number, now: number): void {
  const { top, bottom } = skyColors(km);
  const g = ctx.createLinearGradient(0, 0, 0, STAGE.h);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, STAGE.w, STAGE.h);

  // Stars fade in through the stratosphere.
  const starAlpha = smoothstep(28, 88, km);
  if (starAlpha > 0.01) {
    ctx.save();
    ctx.fillStyle = '#ffffff';
    for (const s of STARS) {
      const tw = 0.55 + 0.45 * Math.sin(now / 900 + s.phase);
      ctx.globalAlpha = starAlpha * tw;
      ctx.fillRect(s.x - s.r / 2, s.y - s.r / 2, s.r, s.r);
    }
    ctx.restore();
  }

  // Aurora in the thermosphere.
  const aurora = smoothstep(72, 90, km) * (1 - smoothstep(112, 135, km));
  if (aurora > 0.01) {
    ctx.save();
    for (let band = 0; band < 2; band++) {
      const baseY = 640 + band * 130;
      const grad = ctx.createLinearGradient(0, baseY - 200, 0, baseY + 60);
      grad.addColorStop(0, 'rgba(92,242,165,0)');
      grad.addColorStop(0.6, band === 0 ? 'rgba(92,242,165,0.22)' : 'rgba(169,155,255,0.20)');
      grad.addColorStop(1, 'rgba(92,242,165,0)');
      ctx.globalAlpha = aurora;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, baseY + 60);
      for (let x = 0; x <= STAGE.w; x += 48) {
        const y = baseY - 150 + 46 * Math.sin(x / 260 + now / 2600 + band * 1.7) + 22 * Math.sin(x / 97 + now / 1500);
        ctx.lineTo(x, y);
      }
      ctx.lineTo(STAGE.w, baseY + 60);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // The curve of the planet, once you are nearly in space.
  const limb = smoothstep(78, 125, km);
  if (limb > 0.01) {
    const R = 3400;
    const rise = 30 + 190 * limb;
    const cy = STAGE.h + R - rise;
    ctx.save();
    const glow = ctx.createRadialGradient(STAGE.w / 2, cy, R - 4, STAGE.w / 2, cy, R + 70);
    glow.addColorStop(0, 'rgba(110,200,255,0.55)');
    glow.addColorStop(1, 'rgba(110,200,255,0)');
    ctx.globalAlpha = limb;
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(STAGE.w / 2, cy, R + 70, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0a2c63';
    ctx.beginPath();
    ctx.arc(STAGE.w / 2, cy, R, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Clouds live in the troposphere and fall away below you as you climb.
  const cloudAlpha = 1 - smoothstep(9, 24, km);
  if (cloudAlpha > 0.01) {
    ctx.save();
    ctx.fillStyle = '#ffffff';
    const span = STAGE.h * 1.25;
    for (const c of CLOUDS) {
      const x = ((c.x + (now / 1000) * c.speed) % (STAGE.w + 600)) - 300;
      const y = ((c.y + km * 70 * c.s) % span) - 80;
      ctx.globalAlpha = cloudAlpha * (0.22 + 0.16 * c.s);
      drawCloud(ctx, x, y, c.s);
    }
    ctx.restore();
  }
}
