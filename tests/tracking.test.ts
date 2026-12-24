import { describe, expect, it } from 'vitest';
import { BALANCE, FIELD } from '../src/core/balance.ts';
import { mulberry32 } from '../src/core/rng.ts';
import { TrackingDrill } from '../src/core/tracking.ts';
import type { GameEvent, Vec } from '../src/core/types.ts';

const B = BALANCE.tracking;
const FAR = { x: -900, y: -900 };

function run(seed: number, frameMs: number, pointerFor: (d: TrackingDrill, t: number) => Vec) {
  const events: GameEvent[] = [];
  const emit = (e: GameEvent) => events.push(e);
  const drill = new TrackingDrill(mulberry32(seed));
  drill.start(0);
  let t = 0;
  const path: Vec[] = [];
  while (!drill.done) {
    t += frameMs;
    drill.update(t, pointerFor(drill, t), emit);
    path.push({ ...drill.pos });
    if (t > B.durationMs + 1000) throw new Error('drill did not end');
  }
  return { drill, events, path, t };
}

describe('SLIPSTREAM (tracking drill)', () => {
  it('ends at the time limit and keeps the ring inside the field for many seeds', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const { drill, path, t } = run(seed, 1000 / 60, () => FAR);
      expect(t).toBeGreaterThanOrEqual(B.durationMs);
      expect(drill.gainedKm).toBe(0);
      for (const p of path) {
        expect(p.x).toBeGreaterThanOrEqual(FIELD.x + B.radiusEnd - 1e-6);
        expect(p.x).toBeLessThanOrEqual(FIELD.x + FIELD.w - B.radiusEnd + 1e-6);
        expect(p.y).toBeGreaterThanOrEqual(FIELD.y + B.radiusEnd - 1e-6);
        expect(p.y).toBeLessThanOrEqual(FIELD.y + FIELD.h - B.radiusEnd + 1e-6);
      }
      expect(drill.r).toBeCloseTo(B.radiusEnd, 0);
    }
  });

  it('actually moves the ring around', () => {
    const { path } = run(4, 1000 / 60, () => FAR);
    const xs = path.map((p) => p.x);
    const ys = path.map((p) => p.y);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(500);
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(300);
  });

  it('follows the same path at 30, 60 and 144 frames per second', () => {
    const end = (frameMs: number) => {
      const { drill } = run(11, frameMs, () => FAR);
      return drill.pos;
    };
    const a = end(1000 / 30);
    const b = end(1000 / 60);
    const c = end(1000 / 144);
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(1);
    expect(Math.hypot(c.x - b.x, c.y - b.y)).toBeLessThan(1);
  });

  it('pays a perfect follower the same at any frame rate', () => {
    const km = (frameMs: number) => run(21, frameMs, (d) => d.pos).drill.gainedKm;
    const k30 = km(1000 / 30);
    const k60 = km(1000 / 60);
    const k144 = km(1000 / 144);
    expect(Math.abs(k30 - k60) / k60).toBeLessThan(0.01);
    expect(Math.abs(k144 - k60) / k60).toBeLessThan(0.01);
  });

  it('ramps the rate while the streak holds, up to the cap', () => {
    const { drill } = run(5, 1000 / 60, (d) => d.pos);
    const seconds = B.durationMs / 1000;
    const floor = B.kmPerSec * seconds * 0.98;
    const ceiling = B.kmPerSec * B.streakMaxMult * seconds;
    expect(drill.gainedKm).toBeGreaterThan(floor);
    expect(drill.gainedKm).toBeLessThanOrEqual(ceiling + 1e-6);
    expect(drill.streakMult()).toBeCloseTo(B.streakMaxMult);
    expect(drill.bestStreakMs).toBeGreaterThan(B.durationMs - 100);
    expect(drill.onTargetRatio(B.durationMs)).toBeGreaterThan(0.99);
  });

  it('resets the streak when the cursor leaves the ring', () => {
    const events: GameEvent[] = [];
    const emit = (e: GameEvent) => events.push(e);
    const drill = new TrackingDrill(mulberry32(2));
    drill.start(0);
    let t = 0;
    for (; t < 4000; t += 16) drill.update(t, drill.pos, emit);
    expect(drill.streakMult()).toBeCloseTo(B.streakMaxMult);
    drill.update(t + 16, FAR, emit);
    expect(drill.inside).toBe(false);
    expect(drill.streakMs).toBe(0);
    expect(drill.streakMult()).toBe(1);
    expect(events.map((e) => e.type)).toEqual(['lock', 'unlock']);
    drill.update(t + 32, drill.pos, emit);
    expect(events.at(-1)).toEqual({ type: 'lock' });
  });

  it('earns nothing for a frame that stuttered', () => {
    const emit = () => {};
    const drill = new TrackingDrill(mulberry32(8));
    drill.start(0);
    drill.update(16, drill.pos, emit);
    const before = drill.gainedKm;
    drill.update(16 + B.maxFrameMs + 400, drill.pos, emit); // a half-second hitch
    expect(drill.gainedKm).toBe(before);
  });

  it('ignores clicks', () => {
    const drill = new TrackingDrill(mulberry32(8));
    drill.start(0);
    drill.pointerDown(10, drill.pos, () => {});
    expect(drill.gainedKm).toBe(0);
  });
});
