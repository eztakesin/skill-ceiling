import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/core/balance.ts';
import { ReactionDrill, reactionKm } from '../src/core/reaction.ts';
import { mulberry32 } from '../src/core/rng.ts';
import type { GameEvent } from '../src/core/types.ts';

const B = BALANCE.reaction;
const P = { x: 0, y: 0 };

function setup(seed = 1) {
  const events: GameEvent[] = [];
  const drill = new ReactionDrill(mulberry32(seed));
  drill.start(0);
  return { drill, events, emit: (e: GameEvent) => events.push(e) };
}

/** Advance in 1 ms steps until the drill shows GO; returns that time. */
function waitForGo(drill: ReactionDrill, from: number, emit: (e: GameEvent) => void): number {
  let t = from;
  while (drill.phase !== 'go') {
    t += 1;
    drill.update(t, P, emit);
    if (t - from > 10000) throw new Error('GO never came');
  }
  return t;
}

function waitForNextRound(drill: ReactionDrill, from: number, emit: (e: GameEvent) => void): number {
  let t = from;
  while (drill.phase === 'feedback') {
    t += 1;
    drill.update(t, P, emit);
  }
  return t;
}

describe('LIFTOFF (reaction drill)', () => {
  it('scores a reaction linearly between the best and worst thresholds', () => {
    expect(reactionKm(B.bestMs)).toBeCloseTo(B.maxKm);
    expect(reactionKm(B.bestMs - 50)).toBeCloseTo(B.maxKm);
    expect(reactionKm(B.worstMs)).toBeCloseTo(B.minKm);
    expect(reactionKm(B.worstMs + 400)).toBeCloseTo(B.minKm);
    const mid = (B.bestMs + B.worstMs) / 2;
    expect(reactionKm(mid)).toBeCloseTo((B.maxKm + B.minKm) / 2);
    expect(reactionKm(250)).toBeGreaterThan(reactionKm(300));
  });

  it('measures the time from GO to the click', () => {
    const { drill, events, emit } = setup();
    const go = waitForGo(drill, 0, emit);
    drill.pointerDown(go + 243, P, emit);
    expect(drill.last).toMatchObject({ ms: 243, outcome: 'ok' });
    expect(drill.gainedKm).toBeCloseTo(reactionKm(243));
    expect(events.some((e) => e.type === 'react' && e.ms === 243)).toBe(true);
  });

  it('treats a click before GO as a false start worth nothing', () => {
    const { drill, events, emit } = setup();
    drill.update(300, P, emit);
    drill.pointerDown(320, P, emit);
    expect(drill.last).toMatchObject({ ms: null, outcome: 'falseStart', km: 0 });
    expect(drill.gainedKm).toBe(0);
    expect(events.at(-1)).toEqual({ type: 'falseStart' });
  });

  it('treats an impossibly fast click after GO as a guess, not a reaction', () => {
    const { drill, emit } = setup();
    const go = waitForGo(drill, 0, emit);
    drill.pointerDown(go + B.minHumanMs - 1, P, emit);
    expect(drill.last?.outcome).toBe('falseStart');
  });

  it('times out when nobody clicks', () => {
    const { drill, events, emit } = setup();
    const go = waitForGo(drill, 0, emit);
    drill.update(go + B.timeoutMs, P, emit);
    expect(drill.last).toMatchObject({ ms: null, outcome: 'tooSlow', km: 0 });
    expect(events.at(-1)).toEqual({ type: 'tooSlow' });
  });

  it('ignores clicks while feedback is showing', () => {
    const { drill, emit } = setup();
    const go = waitForGo(drill, 0, emit);
    drill.pointerDown(go + 200, P, emit);
    drill.pointerDown(go + 220, P, emit);
    drill.pointerDown(go + 260, P, emit);
    expect(drill.rounds).toHaveLength(1);
  });

  it('runs exactly five rounds and then finishes', () => {
    const { drill, emit } = setup(9);
    let t = 0;
    for (let i = 0; i < B.delaysMs.length; i++) {
      const go = waitForGo(drill, t, emit);
      drill.pointerDown(go + 250, P, emit);
      t = waitForNextRound(drill, go + 250, emit);
    }
    expect(drill.done).toBe(true);
    expect(drill.rounds).toHaveLength(5);
    expect(drill.averageMs()).toBeCloseTo(250);
    expect(drill.bestMs()).toBe(250);
    expect(drill.falseStarts()).toBe(0);
    expect(drill.gainedKm).toBeCloseTo(5 * reactionKm(250));
    drill.pointerDown(t + 10, P, emit); // no effect once done
    expect(drill.rounds).toHaveLength(5);
  });

  it('is fair: every seed waits the same total time, only the order changes', () => {
    const orders = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      const { drill, emit } = setup(seed);
      const waits: number[] = [];
      let t = 0;
      for (let i = 0; i < 5; i++) {
        const began = t;
        const go = waitForGo(drill, t, emit);
        waits.push(go - began);
        drill.pointerDown(go + 200, P, emit);
        t = waitForNextRound(drill, go + 200, emit);
      }
      expect(waits.slice().sort((a, b) => a - b)).toEqual([...B.delaysMs]);
      orders.add(waits.join(','));
    }
    expect(orders.size).toBeGreaterThan(10);
  });

  it('reports no average when every round was a false start', () => {
    const { drill, emit } = setup();
    let t = 0;
    for (let i = 0; i < 5; i++) {
      t += 50;
      drill.update(t, P, emit);
      drill.pointerDown(t, P, emit);
      t = waitForNextRound(drill, t, emit);
    }
    expect(drill.done).toBe(true);
    expect(drill.averageMs()).toBeNull();
    expect(drill.bestMs()).toBeNull();
    expect(drill.falseStarts()).toBe(5);
    expect(drill.gainedKm).toBe(0);
  });
});
