import { BALANCE, FIELD } from './balance.ts';
import { type Rng } from './rng.ts';
import { clamp, dist, type Emit, lerp, type Vec } from './types.ts';

const B = BALANCE.tracking;

/**
 * Drill 3: keep the cursor inside a ring that drifts, speeds up and shrinks.
 *
 * The ring's path is advanced in fixed 8 ms steps, so it is the same path on a 60 Hz booth
 * monitor and a 240 Hz one. Every run has the same speed profile and the same turning
 * strength; only the turning phases come from the seed.
 */
export class TrackingDrill {
  readonly kind = 'tracking' as const;
  pos: Vec = { x: FIELD.x + FIELD.w / 2, y: FIELD.y + FIELD.h / 2 };
  r: number = B.radiusStart;
  inside = false;
  insideMs = 0;
  streakMs = 0;
  bestStreakMs = 0;
  gainedKm = 0;
  done = false;
  startedAt = 0;
  /** Recent ring positions, newest last; rendering draws them as a trail. */
  trail: Vec[] = [];

  private heading: number;
  private readonly phases: [number, number, number];
  private simTime = 0; // ms of path already simulated
  private lastUpdate = 0;
  private trailAcc = 0;

  constructor(rng: Rng) {
    this.heading = rng() * Math.PI * 2;
    this.phases = [rng() * Math.PI * 2, rng() * Math.PI * 2, rng() * Math.PI * 2];
  }

  start(now: number): void {
    this.startedAt = now;
    this.lastUpdate = now;
  }

  progress(now: number): number {
    return clamp((now - this.startedAt) / B.durationMs, 0, 1);
  }

  /** Current rate multiplier from the unbroken streak. */
  streakMult(): number {
    return 1 + (B.streakMaxMult - 1) * Math.min(1, this.streakMs / B.streakRampMs);
  }

  onTargetRatio(now: number): number {
    const elapsed = Math.min(B.durationMs, now - this.startedAt);
    return elapsed <= 0 ? 0 : clamp(this.insideMs / elapsed, 0, 1);
  }

  update(now: number, pointer: Vec, emit: Emit): void {
    if (this.done) return;
    const end = this.startedAt + B.durationMs;
    const t = Math.min(now, end);
    const dt = Math.max(0, t - this.lastUpdate);
    this.lastUpdate = t;

    // Advance the ring to time t in fixed steps.
    const targetSim = t - this.startedAt;
    while (this.simTime + B.stepMs <= targetSim) {
      this.step(B.stepMs);
    }

    const isIn = dist(pointer, this.pos) <= this.r;
    if (isIn !== this.inside) {
      this.inside = isIn;
      emit({ type: isIn ? 'lock' : 'unlock' });
    }
    if (isIn && dt <= B.maxFrameMs) {
      this.streakMs += dt;
      this.insideMs += dt;
      this.bestStreakMs = Math.max(this.bestStreakMs, this.streakMs);
      this.gainedKm += (B.kmPerSec * this.streakMult() * dt) / 1000;
    } else if (!isIn) {
      this.streakMs = 0;
    }

    if (now >= end) this.done = true;
  }

  pointerDown(_now: number, _p: Vec, _emit: Emit): void {
    // Clicking does nothing here: this drill is about where the cursor is, not when it clicks.
  }

  private step(stepMs: number): void {
    this.simTime += stepMs;
    const tSec = this.simTime / 1000;
    const u = clamp(this.simTime / B.durationMs, 0, 1);
    const ease = Math.min(1, this.simTime / B.easeInMs);
    const speed = lerp(B.speedStartPx, B.speedEndPx, u) * ease;
    // Smooth, never-repeating steering: three sine waves at unrelated rates.
    const turn =
      1.3 * Math.sin(1.1 * tSec + this.phases[0]) +
      0.9 * Math.sin(2.3 * tSec + this.phases[1]) +
      0.5 * Math.sin(3.7 * tSec + this.phases[2]);
    const dtSec = stepMs / 1000;
    this.heading += turn * dtSec;
    this.r = lerp(B.radiusStart, B.radiusEnd, u);

    let x = this.pos.x + Math.cos(this.heading) * speed * dtSec;
    let y = this.pos.y + Math.sin(this.heading) * speed * dtSec;
    const minX = FIELD.x + this.r;
    const maxX = FIELD.x + FIELD.w - this.r;
    const minY = FIELD.y + this.r;
    const maxY = FIELD.y + FIELD.h - this.r;
    if (x < minX) {
      x = minX + (minX - x);
      this.heading = Math.PI - this.heading;
    } else if (x > maxX) {
      x = maxX - (x - maxX);
      this.heading = Math.PI - this.heading;
    }
    if (y < minY) {
      y = minY + (minY - y);
      this.heading = -this.heading;
    } else if (y > maxY) {
      y = maxY - (y - maxY);
      this.heading = -this.heading;
    }
    this.pos = { x: clamp(x, minX, maxX), y: clamp(y, minY, maxY) };

    this.trailAcc += stepMs;
    if (this.trailAcc >= 32) {
      this.trailAcc = 0;
      this.trail.push({ x: this.pos.x, y: this.pos.y });
      if (this.trail.length > 14) this.trail.shift();
    }
  }
}
