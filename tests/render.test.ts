import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/core/balance.ts';
import { Bot, BOTS, MAX_RUN_MS } from '../src/core/bots.ts';
import type { Game } from '../src/core/game.ts';
import { INITIALS_KEYS, OPERATOR_CORNER } from '../src/core/layout.ts';
import { mulberry32 } from '../src/core/rng.ts';
import { makeHarness } from '../src/core/sim.ts';
import { renderBoardScreen } from '../src/render/boardScene.ts';
import { Fx, FX_LIMITS } from '../src/render/fx.ts';
import { renderGame } from '../src/render/scenes.ts';
import { skyColors } from '../src/render/sky.ts';
import { makeRecorder, type Recorder } from './helpers/fakeCanvas.ts';

const FRAME = 1000 / 60;

function draw(rec: Recorder, game: Game, fx: Fx): string {
  rec.reset();
  renderGame(rec.ctx, game, fx, { version: 'test', fps: 60 });
  expect(rec.depth, 'every save() needs a restore()').toBe(0);
  expect(rec.minDepth, 'restore() without save()').toBe(0);
  return rec.screenText();
}

describe('what each screen shows', () => {
  it('attract: title, call to action, the three drills, an empty board message and the demo', () => {
    const h = makeHarness(1);
    const rec = makeRecorder();
    const fx = new Fx();
    let now = 0;
    for (let i = 0; i < 300; i++) {
      now += FRAME;
      h.game.update(now);
    }
    const s = draw(rec, h.game, fx);
    expect(s).toContain('SKILL CEILING');
    expect(s).toContain('CLICK ANYWHERE TO PLAY');
    expect(s).toContain('LIFTOFF');
    expect(s).toContain('CLIMB');
    expect(s).toContain('SLIPSTREAM');
    expect(s).toContain('NO SCORES YET');
    expect(s).toContain('DEMO');
    expect(s).toContain('TEST'); // the event label
  });

  it('walks a whole run and shows the right words at each step', () => {
    const h = makeHarness(2);
    const g = h.game;
    const rec = makeRecorder();
    const fx = new Fx();
    const bot = new Bot(BOTS.skilled, mulberry32(3));
    const seen = new Set<string>();
    let now = 0;
    g.update(now);
    g.pointerDown(900, 600, 1);
    g.pointerUp(900, 600, 1);
    const end = now + MAX_RUN_MS;
    let frames = 0;
    while (g.inRun && now < end) {
      now += FRAME;
      g.update(now);
      bot.step(g, now);
      fx.consume(g.drainEvents(), now);
      const s = draw(rec, g, fx);
      frames++;
      for (const word of [
        'WAIT FOR GREEN. THEN CLICK!',
        'CLICK EVERY TARGET. FAST!',
        'KEEP YOUR CURSOR INSIDE THE RING',
        'WAIT',
        'GO!',
        'MS',
        'HITS',
        'COMBO ×',
        'ON TARGET',
        'STREAK ×',
        'TROPOSPHERE',
        'STRATOSPHERE',
        'MESOSPHERE',
        'DRILL 1 / 3',
        'DRILL 2 / 3',
        'DRILL 3 / 3',
        'SPACE',
      ]) {
        if (s.includes(word)) seen.add(word);
      }
      expect(fx.sparks.length).toBeLessThanOrEqual(FX_LIMITS.sparks);
      expect(fx.rings.length).toBeLessThanOrEqual(FX_LIMITS.rings);
      expect(fx.floaters.length).toBeLessThanOrEqual(FX_LIMITS.floaters);
    }
    expect(frames).toBeGreaterThan(2000);
    expect([...seen].sort()).toEqual(
      [
        'WAIT FOR GREEN. THEN CLICK!',
        'CLICK EVERY TARGET. FAST!',
        'KEEP YOUR CURSOR INSIDE THE RING',
        'WAIT',
        'GO!',
        'MS',
        'HITS',
        'COMBO ×',
        'ON TARGET',
        'STREAK ×',
        'TROPOSPHERE',
        'STRATOSPHERE',
        'MESOSPHERE',
        'DRILL 1 / 3',
        'DRILL 2 / 3',
        'DRILL 3 / 3',
        'SPACE',
      ].sort(),
    );

    // results
    expect(g.screen).toBe('results');
    now += 4000;
    g.update(now);
    let s = draw(rec, g, fx);
    expect(s).toContain('YOU REACHED');
    expect(s).toContain('NEW TOP SCORE!');
    expect(s).toContain('AVERAGE REACTION');
    expect(s).toContain('ACCURACY');
    expect(s).toContain('OF THE TIME ON TARGET');
    expect(s).toContain('CLICK TO ENTER YOUR INITIALS');
    expect(s).toMatch(/SHORT OF SPACE|YOU MADE IT TO SPACE!/);

    // initials
    g.pointerDown(900, 600, now);
    g.pointerUp(900, 600, now);
    now += 400;
    g.update(now);
    s = draw(rec, g, fx);
    expect(s).toContain('ENTER YOUR INITIALS');
    expect(s).toContain('SKIP');
    expect(s).toContain('SAVE');
    for (const k of INITIALS_KEYS) expect(s).toContain(k.id === 'DEL' ? '⌫' : k.label);

    g.keyDown('a', now);
    g.keyDown('s', now);
    g.keyDown('s', now);
    g.keyDown('Enter', now);
    s = draw(rec, g, fx);
    expect(s).toContain('TRY DIFFERENT INITIALS');

    g.keyDown('j', now);
    g.keyDown('e', now);
    g.keyDown('t', now);
    g.keyDown('Enter', now);

    // board
    expect(g.screen).toBe('board');
    now += 500;
    g.update(now);
    s = draw(rec, g, fx);
    expect(s).toContain('LEADERBOARD');
    expect(s).toContain('YOU ARE THE ONE TO BEAT');
    expect(s).toContain('JET');
    expect(s).toContain('CLICK TO PLAY AGAIN');
  });

  it('operator panel: shows the settings and the counters', () => {
    const h = makeHarness(3);
    const g = h.game;
    const rec = makeRecorder();
    g.update(0);
    g.pointerDown(OPERATOR_CORNER.w / 2, OPERATOR_CORNER.h / 2, 10);
    g.update(10 + BALANCE.ui.operatorHoldMs / 2);
    expect(draw(rec, g, new Fx())).toContain('CLICK ANYWHERE TO PLAY'); // still attract while holding
    g.update(20 + BALANCE.ui.operatorHoldMs);
    const s = draw(rec, g, new Fx());
    expect(s).toContain('OPERATOR');
    expect(s).toContain('SOUND: OFF');
    expect(s).toContain('FAIR RANDOM');
    expect(s).toContain('EXPORT SCORES AS CSV');
    expect(s).toContain('HOLD TO CLEAR THE BOARD');
    expect(s).toContain('0 SCORES ON THE BOARD');
    expect(s).toContain('VERSION test');
    expect(s).toContain('#board');
  });

  it('shows the player their own line when they finish below the visible rows', () => {
    const h = makeHarness(4);
    const g = h.game;
    for (let i = 0; i < 12; i++) {
      h.board.add({
        id: `s${i}`,
        initials: 'TOP',
        km: 500 + i,
        at: `2027-01-05T10:${String(i).padStart(2, '0')}:00.000Z`,
        stats: {
          reactionAvgMs: 200,
          reactionKm: 1,
          falseStarts: 0,
          flickHits: 1,
          flickAccuracy: 1,
          flickMaxCombo: 1,
          flickKm: 1,
          trackingRatio: 1,
          trackingBestStreakMs: 1,
          trackingKm: 1,
        },
      });
    }
    const rec = makeRecorder();
    const fx = new Fx();
    let now = 0;
    g.update(now);
    g.pointerDown(900, 600, 1);
    const bot = new Bot(BOTS.novice, mulberry32(8));
    while (g.screen !== 'results' && now < MAX_RUN_MS) {
      now += FRAME;
      g.update(now);
      bot.step(g, now);
    }
    let s = draw(rec, g, fx);
    now += 3500;
    g.update(now);
    s = draw(rec, g, fx);
    expect(s).toContain('THAT IS #13 ON THE BOARD');
    now += BALANCE.timeouts.resultsMs;
    g.update(now);
    g.keyDown('n', now);
    g.keyDown('e', now);
    g.keyDown('w', now);
    g.keyDown('Enter', now);
    s = draw(rec, g, fx);
    expect(s).toContain('YOU ARE #13');
    expect(s).toContain('NEW');
    expect(s).toContain('13');
  });
});

describe('second-screen board', () => {
  it('invites the first player when the board is empty', () => {
    const rec = makeRecorder();
    renderBoardScreen(rec.ctx, { entries: [], eventLabel: 'Demo Day', now: 1000, newestId: null, newestAt: -Infinity });
    const s = rec.screenText();
    expect(rec.depth).toBe(0);
    expect(s).toContain('SKILL CEILING');
    expect(s).toContain('LEADERBOARD');
    expect(s).toContain('DEMO DAY');
    expect(s).toContain('NO SCORES YET');
  });

  it('lists the scores and announces a new one for a while', () => {
    const h = makeHarness(5);
    const g = h.game;
    let now = 0;
    g.update(now);
    g.pointerDown(900, 600, 1);
    const bot = new Bot(BOTS.casual, mulberry32(8));
    while (g.screen !== 'results' && now < MAX_RUN_MS) {
      now += FRAME;
      g.update(now);
      bot.step(g, now);
    }
    now += BALANCE.timeouts.resultsMs + 10;
    g.update(now);
    for (const k of ['z', 'o', 'e', 'Enter']) g.keyDown(k, now);
    const rec = makeRecorder();
    const state = { entries: h.board.top(10), eventLabel: '', now: 50000, newestId: g.lastEntryId, newestAt: 49000 };
    renderBoardScreen(rec.ctx, state);
    let s = rec.screenText();
    expect(s).toContain('ZOE');
    expect(s).toContain('NEW: ZOE REACHED');
    expect(s).toContain('#1');

    rec.reset();
    renderBoardScreen(rec.ctx, { ...state, now: 49000 + 21000 });
    s = rec.screenText();
    expect(s).toContain('ZOE');
    expect(s).not.toContain('NEW: ZOE REACHED');
  });
});

describe('sky', () => {
  it('gets darker as you climb and never produces an invalid colour', () => {
    const brightness = (c: string) => {
      const m = /^rgb\((\d+),(\d+),(\d+)\)$/.exec(c);
      expect(m, c).not.toBeNull();
      return Number(m![1]) + Number(m![2]) + Number(m![3]);
    };
    let prev = Infinity;
    for (let km = -5; km <= 200; km += 2.5) {
      const { top, bottom } = skyColors(km);
      const b = brightness(top) + brightness(bottom);
      expect(b).toBeLessThanOrEqual(prev);
      prev = b;
    }
    expect(prev).toBeLessThan(60);
  });
});
