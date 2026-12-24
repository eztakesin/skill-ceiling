import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/core/balance.ts';
import { Bot, type BotName, BOTS } from '../src/core/bots.ts';
import type { Game, Screen } from '../src/core/game.ts';
import { INITIALS_KEYS, INITIALS_OK, INITIALS_SKIP } from '../src/core/layout.ts';
import { mulberry32 } from '../src/core/rng.ts';
import { makeHarness } from '../src/core/sim.ts';
import { Fx, FX_LIMITS } from '../src/render/fx.ts';
import { renderGame } from '../src/render/scenes.ts';
import { makeRecorder } from './helpers/fakeCanvas.ts';

const FRAME = 1000 / 60;

/**
 * A long booth day in a few seconds: hundreds of visitors of mixed skill, some of whom walk
 * away mid-run, mash the mouse on menus, enter rude initials or skip them. After every
 * visitor the machine must be back in a clean state.
 */
describe('booth soak', () => {
  it('survives 250 back-to-back visitors and stays within its limits', () => {
    const h = makeHarness(4242);
    const g: Game = h.game;
    const fx = new Fx();
    const rec = makeRecorder();
    const dice = mulberry32(99);
    const names = Object.keys(BOTS) as BotName[];
    let now = 0;
    let frames = 0;
    let completed = 0;
    let walkedAway = 0;
    let maxEvents = 0;

    const step = (bot: Bot | null): void => {
      now += FRAME;
      g.update(now);
      bot?.step(g, now);
      const events = g.drainEvents();
      maxEvents = Math.max(maxEvents, events.length);
      fx.consume(events, now);
      frames++;
      if (frames % 20 === 0) {
        rec.reset();
        renderGame(rec.ctx, g, fx, {});
        if (rec.depth !== 0) throw new Error('unbalanced save/restore');
      }
    };
    // Read through a function so TypeScript does not assume the screen stays what it last saw.
    const screen = (): Screen => g.screen;
    const click = (x: number, y: number): void => {
      g.pointerDown(x, y, now);
      g.pointerUp(x, y, now);
    };

    for (let visitor = 0; visitor < 250; visitor++) {
      // Some idle time between visitors: the attract demo keeps running.
      const gap = Math.floor(dice() * 240);
      for (let i = 0; i < gap; i++) step(null);
      expect(['attract', 'board']).toContain(screen());
      if (screen() === 'board') for (let i = 0; i < 60; i++) step(null);

      const bot = new Bot(BOTS[names[Math.floor(dice() * names.length)] as BotName], mulberry32(visitor));
      click(400 + dice() * 1100, 300 + dice() * 600);
      expect(g.inRun).toBe(true);

      const leavesAt = dice() < 0.15 ? now + 3000 + dice() * 40000 : Infinity;
      while (g.inRun) {
        const here = now < leavesAt;
        step(here ? bot : null);
      }

      if (screen() === 'attract') {
        walkedAway++;
        continue;
      }
      expect(screen()).toBe('results');
      const s = g.summary;
      expect(s).not.toBeNull();
      for (const v of [s!.km, s!.stats.reactionKm, s!.stats.flickKm, s!.stats.trackingKm, s!.stats.flickAccuracy, s!.stats.trackingRatio]) {
        expect(Number.isFinite(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(0);
      }
      expect(s!.stats.flickAccuracy).toBeLessThanOrEqual(1);
      expect(s!.stats.trackingRatio).toBeLessThanOrEqual(1.001);
      completed++;

      // Menu behaviour varies by visitor.
      const style = dice();
      if (style < 0.2) {
        // Walks off: every menu times out by itself.
        while (screen() !== 'attract') step(null);
      } else {
        // Mashes the mouse on the results screen (must not skip past the click guard early).
        for (let i = 0; i < 80 && screen() === 'results'; i++) {
          if (i % 6 === 0) click(900, 500);
          step(null);
        }
        while (screen() === 'results') step(null);
        expect(screen()).toBe('initials');
        for (let i = 0; i < 20; i++) step(null);
        if (style < 0.4) {
          click(INITIALS_SKIP.rect.x + 20, INITIALS_SKIP.rect.y + 20);
        } else {
          const word = style < 0.5 ? 'ASS' : [0, 1, 2].map(() => String.fromCharCode(65 + Math.floor(dice() * 26))).join('');
          for (const ch of word + 'QQ') {
            const k = INITIALS_KEYS.find((x) => x.id === ch)!;
            click(k.rect.x + 30, k.rect.y + 30);
            step(null);
          }
          click(INITIALS_OK.rect.x + 30, INITIALS_OK.rect.y + 30);
          if (screen() === 'initials') {
            // Refused: give up and let it time out to an anonymous save.
            while (screen() === 'initials') step(null);
          }
        }
        expect(screen()).toBe('board');
      }

      expect(fx.sparks.length).toBeLessThanOrEqual(FX_LIMITS.sparks);
      expect(fx.rings.length).toBeLessThanOrEqual(FX_LIMITS.rings);
      expect(fx.floaters.length).toBeLessThanOrEqual(FX_LIMITS.floaters);
      expect(h.board.size).toBeLessThanOrEqual(BALANCE.leaderboard.keep);
    }

    expect(completed + walkedAway).toBe(250);
    expect(walkedAway).toBeGreaterThan(10);
    expect(g.runsStarted).toBe(250);
    expect(g.runsCompleted).toBe(completed);
    expect(g.runsAborted).toBe(walkedAway);
    expect(h.board.size).toBe(Math.min(completed, BALANCE.leaderboard.keep));
    expect(maxEvents).toBeLessThan(40);
    // No rude initials made it onto the board, and the order is right.
    const all = h.board.all();
    expect(all.some((e) => e.initials === 'ASS')).toBe(false);
    for (let i = 1; i < all.length; i++) expect(all[i - 1]!.km).toBeGreaterThanOrEqual(all[i]!.km);
    // The stored copy can be read back in full.
    const stored = JSON.parse(h.storage.value!) as { entries: unknown[] };
    expect(stored.entries).toHaveLength(h.board.size);
    // More than three hours of simulated booth time.
    expect(now).toBeGreaterThan(3 * 3600 * 1000);
  }, 120000);
});
