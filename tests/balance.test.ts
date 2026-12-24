import { describe, expect, it } from 'vitest';
import { BALANCE, formatKm, SPACE_KM, TIERS, tierIndex } from '../src/core/balance.ts';
import { Bot, type BotName, BOTS, MAX_RUN_MS } from '../src/core/bots.ts';
import { mulberry32 } from '../src/core/rng.ts';
import { makeHarness, simulateRun } from '../src/core/sim.ts';

function median(xs: number[]): number {
  const s = xs.slice().sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] as number;
}

function sample(name: BotName, runs: number) {
  const totals: number[] = [];
  const durations: number[] = [];
  const reaction: number[] = [];
  const flick: number[] = [];
  const tracking: number[] = [];
  for (let i = 0; i < runs; i++) {
    const h = makeHarness(500 + i);
    const end = simulateRun(h.game, new Bot(BOTS[name], mulberry32(900 + i)), 0);
    const s = h.game.summary;
    if (!s) throw new Error('run did not finish');
    totals.push(s.km);
    durations.push(end);
    reaction.push(s.kmByDrill.reaction);
    flick.push(s.kmByDrill.flick);
    tracking.push(s.kmByDrill.tracking);
  }
  return { totals, durations, reaction, flick, tracking };
}

describe('altitude tiers', () => {
  it('maps altitude to the right layer', () => {
    expect(TIERS[tierIndex(0)]!.name).toBe('TROPOSPHERE');
    expect(TIERS[tierIndex(11.99)]!.name).toBe('TROPOSPHERE');
    expect(TIERS[tierIndex(12)]!.name).toBe('STRATOSPHERE');
    expect(TIERS[tierIndex(49.9)]!.name).toBe('STRATOSPHERE');
    expect(TIERS[tierIndex(50)]!.name).toBe('MESOSPHERE');
    expect(TIERS[tierIndex(85)]!.name).toBe('THERMOSPHERE');
    expect(TIERS[tierIndex(99.99)]!.name).toBe('THERMOSPHERE');
    expect(TIERS[tierIndex(SPACE_KM)]!.name).toBe('SPACE');
    expect(TIERS[tierIndex(9999)]!.name).toBe('SPACE');
    expect(TIERS[tierIndex(-3)]!.name).toBe('TROPOSPHERE');
  });

  it('formats altitude to one decimal', () => {
    expect(formatKm(0)).toBe('0.0');
    expect(formatKm(57.349)).toBe('57.3');
    expect(formatKm(57.35)).toBe('57.4');
    expect(formatKm(104)).toBe('104.0');
  });
});

describe('scoring separates weak and strong (simulated) players', () => {
  const RUNS = 40;
  const data = Object.fromEntries((Object.keys(BOTS) as BotName[]).map((n) => [n, sample(n, RUNS)])) as Record<BotName, ReturnType<typeof sample>>;

  it('ranks the four player models in order with clear gaps', () => {
    const m = (n: BotName) => median(data[n].totals);
    expect(m('novice')).toBeLessThan(m('casual') - 10);
    expect(m('casual')).toBeLessThan(m('skilled') - 15);
    expect(m('skilled')).toBeLessThan(m('pro') - 15);
  });

  it('puts each model in its intended layer', () => {
    const tier = (n: BotName) => TIERS[tierIndex(median(data[n].totals))]!.name;
    expect(tier('novice')).toBe('STRATOSPHERE');
    expect(tier('casual')).toBe('MESOSPHERE');
    expect(tier('skilled')).toBe('THERMOSPHERE');
    expect(tier('pro')).toBe('SPACE');
  });

  it('makes space rare: out of reach for average play, routine only for the best', () => {
    const share = (n: BotName) => data[n].totals.filter((k) => k >= SPACE_KM).length / RUNS;
    expect(share('novice')).toBe(0);
    expect(share('casual')).toBe(0);
    expect(share('skilled')).toBeLessThan(0.25);
    expect(share('pro')).toBeGreaterThan(0.9);
  });

  it('rewards every drill: each one pays more to the stronger model', () => {
    for (const part of ['reaction', 'flick', 'tracking'] as const) {
      const m = (n: BotName) => median(data[n][part]);
      expect(m('novice'), part).toBeLessThan(m('casual'));
      expect(m('casual'), part).toBeLessThan(m('skilled'));
      expect(m('skilled'), part).toBeLessThan(m('pro'));
    }
  });

  it('never lets one drill decide the result alone', () => {
    for (const n of Object.keys(BOTS) as BotName[]) {
      const total = median(data[n].totals);
      for (const part of ['reaction', 'flick', 'tracking'] as const) {
        expect(median(data[n][part]) / total, `${n} ${part}`).toBeLessThan(0.6);
      }
    }
  });

  it('keeps a run short enough for a queue: well under three minutes', () => {
    for (const n of Object.keys(BOTS) as BotName[]) {
      const longest = Math.max(...data[n].durations);
      expect(longest, n).toBeLessThan(75000);
      expect(longest, n).toBeLessThan(MAX_RUN_MS);
    }
    const withMenus = MAX_RUN_MS + BALANCE.timeouts.resultsMs + BALANCE.timeouts.initialsIdleMs + BALANCE.timeouts.boardMs;
    expect(withMenus).toBeLessThan(180000);
  });
});
