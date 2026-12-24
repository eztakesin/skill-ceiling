import { describe, expect, it } from 'vitest';
import { BALANCE, FIELD } from '../src/core/balance.ts';
import { comboMult, FlickDrill, speedMult } from '../src/core/flick.ts';
import { mulberry32 } from '../src/core/rng.ts';
import type { GameEvent } from '../src/core/types.ts';

const B = BALANCE.flick;
const FAR = { x: -500, y: -500 };

function setup(seed = 1) {
  const events: GameEvent[] = [];
  const emit = (e: GameEvent) => events.push(e);
  const drill = new FlickDrill(mulberry32(seed));
  drill.start(0);
  drill.update(0, FAR, emit);
  return { drill, events, emit };
}

describe('CLIMB (flick drill)', () => {
  it('shows a target straight away', () => {
    const { drill } = setup();
    expect(drill.target).not.toBeNull();
    expect(drill.target?.r).toBeCloseTo(B.radiusStart);
  });

  it('pays more for faster hits and for longer combos, within caps', () => {
    expect(speedMult(0)).toBeCloseTo(B.fastMult);
    expect(speedMult(B.fastMs)).toBeCloseTo(B.fastMult);
    expect(speedMult(B.slowMs)).toBeCloseTo(B.slowMult);
    expect(speedMult(5000)).toBeCloseTo(B.slowMult);
    expect(speedMult(500)).toBeGreaterThan(speedMult(900));
    expect(comboMult(0)).toBe(1);
    expect(comboMult(5)).toBeCloseTo(1 + 5 * B.comboStep);
    expect(comboMult(1000)).toBe(B.comboCap);
  });

  it('scores a hit, builds the combo and brings the next target', () => {
    const { drill, events, emit } = setup();
    const first = drill.target!;
    drill.pointerDown(400, { x: first.x, y: first.y }, emit);
    expect(drill.hits).toBe(1);
    expect(drill.combo).toBe(1);
    expect(drill.gainedKm).toBeCloseTo(B.baseKm * speedMult(400) * comboMult(0));
    expect(events.at(-1)).toMatchObject({ type: 'hit', combo: 1, ms: 400 });
    expect(drill.target).toBeNull();
    drill.update(400 + B.spawnDelayMs, FAR, emit);
    expect(drill.target).not.toBeNull();
    expect(drill.target!.id).not.toBe(first.id);
  });

  it('counts the edge of the target as a hit and just outside as a miss', () => {
    const a = setup(3);
    const t = a.drill.target!;
    a.drill.pointerDown(300, { x: t.x + t.r - 0.01, y: t.y }, a.emit);
    expect(a.drill.hits).toBe(1);

    const b = setup(3);
    const u = b.drill.target!;
    b.drill.pointerDown(300, { x: u.x + u.r + 0.5, y: u.y }, b.emit);
    expect(b.drill.hits).toBe(0);
    expect(b.drill.clicks).toBe(1);
    expect(b.events.at(-1)).toMatchObject({ type: 'miss' });
    expect(b.drill.target).not.toBeNull(); // the target stays up after a miss
  });

  it('a miss breaks the combo and costs altitude, but never below zero', () => {
    const { drill, emit } = setup();
    drill.pointerDown(200, FAR, emit);
    expect(drill.gainedKm).toBe(0);

    let t = 200;
    for (let i = 0; i < 3; i++) {
      t += 400;
      drill.update(t, FAR, emit);
      const tg = drill.target!;
      drill.pointerDown(t + 300, { x: tg.x, y: tg.y }, emit);
      t += 300;
    }
    expect(drill.combo).toBe(3);
    const before = drill.gainedKm;
    drill.update(t + 100, FAR, emit);
    drill.pointerDown(t + 120, FAR, emit);
    expect(drill.combo).toBe(0);
    expect(drill.maxCombo).toBe(3);
    expect(drill.gainedKm).toBeCloseTo(before - B.missPenaltyKm);
    expect(drill.accuracy()).toBeCloseTo(3 / 5);
  });

  it('does not count a click in the gap between two targets', () => {
    const { drill, emit } = setup();
    const tg = drill.target!;
    drill.pointerDown(300, { x: tg.x, y: tg.y }, emit);
    drill.pointerDown(310, { x: tg.x, y: tg.y }, emit); // double-click, no target on screen
    expect(drill.clicks).toBe(1);
    expect(drill.combo).toBe(1);
  });

  it('lets an ignored target expire, which breaks the combo', () => {
    const { drill, events, emit } = setup();
    const tg = drill.target!;
    drill.pointerDown(300, { x: tg.x, y: tg.y }, emit);
    drill.update(400, FAR, emit);
    const second = drill.target!;
    drill.update(second.bornAt + B.targetLifeMs, FAR, emit);
    expect(drill.expired).toBe(1);
    expect(drill.combo).toBe(0);
    expect(events.some((e) => e.type === 'expire')).toBe(true);
  });

  it('shrinks targets over the drill and stops at the time limit', () => {
    const { drill, emit } = setup();
    let t = 0;
    let lastR = Infinity;
    while (!drill.done) {
      t += 16;
      drill.update(t, FAR, emit);
      const tg = drill.target;
      if (tg) {
        expect(tg.r).toBeLessThanOrEqual(lastR + 1e-9);
        lastR = tg.r;
        drill.pointerDown(t, { x: tg.x, y: tg.y }, emit);
      }
      if (t > B.durationMs + 1000) throw new Error('drill did not end');
    }
    expect(t).toBeGreaterThanOrEqual(B.durationMs);
    expect(drill.target).toBeNull();
    expect(lastR).toBeLessThan(B.radiusStart);
    const hits = drill.hits;
    drill.pointerDown(t + 5, FAR, emit);
    expect(drill.hits).toBe(hits);
    expect(drill.clicks).toBe(hits);
  });

  it('keeps every target inside the field and exactly the scheduled distance apart', () => {
    for (let seed = 1; seed <= 150; seed++) {
      const { drill, emit } = setup(seed);
      let prev = { x: FIELD.x + FIELD.w / 2, y: FIELD.y + FIELD.h / 2 };
      let t = 0;
      const jumps: number[] = [];
      while (!drill.done) {
        t += 20;
        drill.update(t, FAR, emit);
        const tg = drill.target;
        if (!tg) continue;
        expect(tg.x - tg.r).toBeGreaterThanOrEqual(FIELD.x - 1e-6);
        expect(tg.x + tg.r).toBeLessThanOrEqual(FIELD.x + FIELD.w + 1e-6);
        expect(tg.y - tg.r).toBeGreaterThanOrEqual(FIELD.y - 1e-6);
        expect(tg.y + tg.r).toBeLessThanOrEqual(FIELD.y + FIELD.h + 1e-6);
        jumps.push(Math.round(Math.hypot(tg.x - prev.x, tg.y - prev.y)));
        prev = { x: tg.x, y: tg.y };
        drill.pointerDown(t, { x: tg.x, y: tg.y }, emit);
      }
      // Fairness: each block of twelve targets uses each scheduled jump exactly once.
      const scheduled = [...B.jumpsPx].sort((a, b) => a - b);
      for (let i = 0; i + 12 <= jumps.length; i += 12) {
        expect(jumps.slice(i, i + 12).sort((a, b) => a - b)).toEqual(scheduled);
      }
      expect(jumps.length).toBeGreaterThan(24);
    }
  });
});
