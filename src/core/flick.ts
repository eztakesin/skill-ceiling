import { BALANCE, FIELD } from './balance.ts';
import { type Rng, shuffle } from './rng.ts';
import { clamp, dist, type Emit, lerp, type Vec } from './types.ts';

const B = BALANCE.flick;

export interface FlickTarget {
  id: number;
  x: number;
  y: number;
  r: number;
  bornAt: number;
}

/** Multiplier for how quickly the target was hit after it appeared. */
export function speedMult(ms: number): number {
  const t = clamp((ms - B.fastMs) / (B.slowMs - B.fastMs), 0, 1);
  return lerp(B.fastMult, B.slowMult, t);
}

/** Multiplier for the number of consecutive hits before this one. */
export function comboMult(comboBefore: number): number {
  return Math.min(B.comboCap, 1 + B.comboStep * comboBefore);
}

/**
 * Drill 2: one target at a time; click it, the next one appears a set distance away.
 *
 * Hits build a combo. A click that misses, or a target left to expire, breaks the combo.
 */
export class FlickDrill {
  readonly kind = 'flick' as const;
  target: FlickTarget | null = null;
  hits = 0;
  clicks = 0;
  expired = 0;
  combo = 0;
  maxCombo = 0;
  gainedKm = 0;
  done = false;
  startedAt = 0;
  /** Sum of time-to-hit over all hits, for the average on the results screen. */
  hitMsSum = 0;

  private readonly rng: Rng;
  private jumps: number[] = [];
  private last: Vec = { x: FIELD.x + FIELD.w / 2, y: FIELD.y + FIELD.h / 2 };
  private nextSpawnAt = 0;
  private nextId = 1;

  constructor(rng: Rng) {
    this.rng = rng;
  }

  start(now: number): void {
    this.startedAt = now;
    this.nextSpawnAt = now;
  }

  /** 0..1 through the drill. */
  progress(now: number): number {
    return clamp((now - this.startedAt) / B.durationMs, 0, 1);
  }

  update(now: number, _pointer: Vec, emit: Emit): void {
    if (this.done) return;
    if (now - this.startedAt >= B.durationMs) {
      this.done = true;
      this.target = null;
      return;
    }
    if (this.target && now - this.target.bornAt >= B.targetLifeMs) {
      emit({ type: 'expire', x: this.target.x, y: this.target.y });
      this.expired++;
      this.combo = 0;
      this.clearTarget(now);
    }
    if (!this.target && now >= this.nextSpawnAt) {
      this.spawn(now);
    }
  }

  pointerDown(now: number, p: Vec, emit: Emit): void {
    if (this.done || !this.target) return; // a click in the gap between targets is not a miss
    this.clicks++;
    const t = this.target;
    if (dist(p, t) <= t.r) {
      const ms = Math.max(0, now - t.bornAt);
      const km = B.baseKm * speedMult(ms) * comboMult(this.combo);
      this.combo++;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      this.hits++;
      this.hitMsSum += ms;
      this.gainedKm += km;
      emit({ type: 'hit', x: t.x, y: t.y, km, combo: this.combo, ms });
      this.clearTarget(now);
    } else {
      this.combo = 0;
      this.gainedKm = Math.max(0, this.gainedKm - B.missPenaltyKm);
      emit({ type: 'miss', x: p.x, y: p.y });
    }
  }

  accuracy(): number {
    return this.clicks === 0 ? 0 : this.hits / this.clicks;
  }

  averageHitMs(): number | null {
    return this.hits === 0 ? null : this.hitMsSum / this.hits;
  }

  private clearTarget(now: number): void {
    if (this.target) this.last = { x: this.target.x, y: this.target.y };
    this.target = null;
    this.nextSpawnAt = now + B.spawnDelayMs;
  }

  private spawn(now: number): void {
    if (this.jumps.length === 0) this.jumps = shuffle(this.rng, B.jumpsPx);
    const jump = this.jumps.pop() as number;
    const r = lerp(B.radiusStart, B.radiusEnd, this.progress(now));
    const pos = this.place(jump, r);
    this.target = { id: this.nextId++, x: pos.x, y: pos.y, r, bornAt: now };
  }

  /** A point `jump` pixels from the previous target, inside the field. */
  private place(jump: number, r: number): Vec {
    const minX = FIELD.x + r;
    const maxX = FIELD.x + FIELD.w - r;
    const minY = FIELD.y + r;
    const maxY = FIELD.y + FIELD.h - r;
    const start = this.rng() * Math.PI * 2;
    // Walk round the circle from a random start angle and take the first direction that stays inside.
    const steps = 180;
    for (let i = 0; i < steps; i++) {
      const a = start + (i * Math.PI * 2) / steps;
      const x = this.last.x + Math.cos(a) * jump;
      const y = this.last.y + Math.sin(a) * jump;
      if (x >= minX && x <= maxX && y >= minY && y <= maxY) return { x, y };
    }
    // No direction fits (cannot happen with the shipped jump set; kept so a retune cannot break the drill).
    const a = start;
    return {
      x: clamp(this.last.x + Math.cos(a) * jump, minX, maxX),
      y: clamp(this.last.y + Math.sin(a) * jump, minY, maxY),
    };
  }
}
