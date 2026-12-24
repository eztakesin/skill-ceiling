import { describe, expect, it } from 'vitest';
import { BALANCE, tierIndex } from '../src/core/balance.ts';
import { Bot, BOTS, MAX_RUN_MS } from '../src/core/bots.ts';
import { tournamentSeed } from '../src/core/game.ts';
import { INITIALS_KEYS, INITIALS_OK, INITIALS_SKIP, OPERATOR_CORNER, operatorButtonRect } from '../src/core/layout.ts';
import { ANONYMOUS } from '../src/core/leaderboard.ts';
import { mulberry32 } from '../src/core/rng.ts';
import { idle, makeHarness, simulateRun } from '../src/core/sim.ts';
import type { Game } from '../src/core/game.ts';
import type { GameEvent, Rect } from '../src/core/types.ts';

const T = BALANCE.timeouts;

function center(r: Rect) {
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
}

function click(game: Game, r: Rect, now: number) {
  const c = center(r);
  game.pointerDown(c.x, c.y, now);
  game.pointerUp(c.x, c.y, now);
}

function keyRect(letter: string): Rect {
  return INITIALS_KEYS.find((k) => k.id === letter)!.rect;
}

function typeInitials(game: Game, letters: string, from: number): number {
  let now = from + 300;
  game.update(now);
  for (const ch of letters) {
    click(game, keyRect(ch), now);
    now += 120;
    game.update(now);
  }
  return now;
}

describe('game flow', () => {
  it('plays a complete loop: attract, three drills, results, initials, board, attract', () => {
    const h = makeHarness(1);
    const g = h.game;
    const seen: GameEvent[] = [];
    g.update(0);
    expect(g.screen).toBe('attract');

    let now = simulateRun(g, new Bot(BOTS.casual, mulberry32(5)), 100);
    seen.push(...g.drainEvents());
    expect(g.screen).toBe('results');
    expect(g.summary).not.toBeNull();
    const s = g.summary!;
    expect(s.km).toBeGreaterThan(10);
    expect(s.km).toBeCloseTo(s.kmByDrill.reaction + s.kmByDrill.flick + s.kmByDrill.tracking);
    expect(s.tier).toBe(tierIndex(s.km));
    expect(s.rank).toBe(1);
    expect(g.altitudeKm).toBeCloseTo(s.km);
    expect(seen.filter((e) => e.type === 'brief').map((e) => (e as { drill: string }).drill)).toEqual([
      'reaction',
      'flick',
      'tracking',
    ]);
    expect(seen.filter((e) => e.type === 'drillEnd')).toHaveLength(3);
    expect(seen.at(-1)).toMatchObject({ type: 'results' });

    // A click right after the results appear is ignored (it may be a leftover drill click).
    g.pointerDown(900, 500, now + 100);
    expect(g.screen).toBe('results');
    now += BALANCE.ui.clickGuardMs + 50;
    g.update(now);
    g.pointerDown(900, 500, now);
    g.pointerUp(900, 500, now);
    expect(g.screen).toBe('initials');

    now = typeInitials(g, 'AMA', now);
    expect(g.initials).toBe('AMA');
    click(g, INITIALS_OK.rect, now);
    expect(g.screen).toBe('board');
    expect(h.board.size).toBe(1);
    expect(h.board.best()).toMatchObject({ initials: 'AMA', km: s.km });
    expect(g.lastRank).toBe(1);
    expect(g.lastEntryId).toBe(h.board.best()!.id);
    expect(h.storage.value).toContain('AMA');

    now = idle(g, now, T.boardMs + 100);
    expect(g.screen).toBe('attract');
    expect(g.summary).toBeNull();
    expect(g.altitudeKm).toBe(0);
    expect(g.runsStarted).toBe(1);
    expect(g.runsCompleted).toBe(1);
  });

  it('lets the next player start straight from the board', () => {
    const h = makeHarness(2);
    const g = h.game;
    let now = simulateRun(g, new Bot(BOTS.skilled, mulberry32(1)), 0);
    now = idle(g, now, T.resultsMs + 10);
    expect(g.screen).toBe('initials');
    click(g, INITIALS_SKIP.rect, now + 300);
    expect(g.screen).toBe('board');
    expect(h.board.best()?.initials).toBe(ANONYMOUS);

    now = simulateRun(g, new Bot(BOTS.novice, mulberry32(2)), now + 400);
    expect(g.screen).toBe('results');
    expect(g.runsStarted).toBe(2);
    expect(g.summary!.rank).toBe(2);
  });

  it('ignores clicks on the instruction card', () => {
    const h = makeHarness(3);
    const g = h.game;
    g.update(0);
    g.pointerDown(900, 600, 10);
    expect(g.screen).toBe('brief');
    for (let t = 20; t < BALANCE.brief.durationMs - 50; t += 100) {
      g.pointerDown(900, 600, t);
      g.pointerUp(900, 600, t);
      g.update(t);
      expect(g.screen).toBe('brief');
    }
    g.update(10 + BALANCE.brief.durationMs);
    expect(g.screen).toBe('drill');
    expect(g.drill?.kind).toBe('reaction');
    expect(g.drill && 'rounds' in g.drill ? g.drill.rounds.length : -1).toBe(0);
  });

  it('accepts typed initials, backspace and enter as well as clicks', () => {
    const h = makeHarness(4);
    const g = h.game;
    let now = simulateRun(g, new Bot(BOTS.casual, mulberry32(3)), 0);
    now = idle(g, now, T.resultsMs + 10);
    g.keyDown('x', now);
    g.keyDown('Y', now);
    g.keyDown('Backspace', now);
    g.keyDown('q', now);
    g.keyDown('7', now);
    g.keyDown('z', now);
    g.keyDown('k', now); // a fourth letter is ignored
    expect(g.initials).toBe('XQZ');
    g.keyDown('Enter', now);
    expect(g.screen).toBe('board');
    expect(h.board.best()?.initials).toBe('XQZ');
  });

  it('refuses blocked initials, clears them and waits for another try', () => {
    const h = makeHarness(5);
    const g = h.game;
    let now = simulateRun(g, new Bot(BOTS.casual, mulberry32(3)), 0);
    now = idle(g, now, T.resultsMs + 10);
    now = typeInitials(g, 'ASS', now);
    g.drainEvents();
    click(g, INITIALS_OK.rect, now);
    expect(g.screen).toBe('initials');
    expect(g.initials).toBe('');
    expect(g.initialsRefusedAt).toBe(now);
    expect(g.drainEvents()).toContainEqual({ type: 'ui', sound: 'deny' });
    expect(h.board.size).toBe(0);

    // Two letters are not enough either, but they are kept so the player can finish.
    now = typeInitials(g, 'AB', now);
    click(g, INITIALS_OK.rect, now);
    expect(g.screen).toBe('initials');
    expect(g.initials).toBe('AB');
  });

  it('gives every drill its own random stream from the run seed', () => {
    const a = makeHarness(77).game;
    const b = makeHarness(77).game;
    a.update(0);
    b.update(0);
    a.pointerDown(900, 600, 1);
    b.pointerDown(900, 600, 1);
    const end = 1 + BALANCE.brief.durationMs;
    a.update(end);
    b.update(end);
    // Same seed, same run: identical wait order.
    const waits = (g: Game) => {
      const out: number[] = [];
      let t = end;
      const d = g.drill!;
      for (let i = 0; i < 3; i++) {
        const began = t;
        while (d.kind === 'reaction' && d.phase !== 'go') {
          t += 1;
          g.update(t);
          g.pointerMove(900 + (t % 7), 600, t);
        }
        out.push(t - began);
        g.pointerDown(900, 600, t + 200);
        g.pointerUp(900, 600, t + 200);
        while (d.kind === 'reaction' && d.phase === 'feedback') {
          t += 1;
          g.update(t);
        }
      }
      return out;
    };
    expect(waits(a)).toEqual(waits(b));
  });

  it('tournament mode gives everyone the same run for the day', () => {
    const day = new Date(2027, 2, 15, 9, 0, 0);
    const later = new Date(2027, 2, 15, 18, 30, 0);
    const next = new Date(2027, 2, 16, 9, 0, 0);
    expect(tournamentSeed('GDC', day)).toBe(tournamentSeed('GDC', later));
    expect(tournamentSeed('GDC', day)).not.toBe(tournamentSeed('GDC', next));
    expect(tournamentSeed('GDC', day)).not.toBe(tournamentSeed('PAX', day));

    const seeds: number[] = [];
    const h = makeHarness(9, { wallClock: () => day });
    h.settings.seedMode = 'tournament';
    for (let i = 0; i < 3; i++) {
      h.game.update(i * 100000);
      h.game.startRun(i * 100000);
      const e = h.game.drainEvents().find((x) => x.type === 'runStart') as { seed: number };
      seeds.push(e.seed);
      h.game.interrupt('hidden', i * 100000 + 10);
    }
    expect(new Set(seeds).size).toBe(1);
    expect(seeds[0]).toBe(tournamentSeed('TEST', day));
  });
});

describe('booth safety: nobody can leave the game stuck', () => {
  it('cancels a run when the player walks away mid-drill, and saves nothing', () => {
    const h = makeHarness(10);
    const g = h.game;
    g.update(0);
    g.pointerDown(900, 600, 10);
    g.pointerUp(900, 600, 10);
    const now = idle(g, 10, BALANCE.brief.durationMs + T.drillIdleMs + 200);
    expect(g.screen).toBe('attract');
    expect(g.runsAborted).toBe(1);
    expect(h.board.size).toBe(0);
    expect(g.drainEvents()).toContainEqual({ type: 'abort', reason: 'idle' });
    expect(now).toBeGreaterThan(0);
  });

  it('does not cancel a player who is merely waiting for the signal', () => {
    const h = makeHarness(11);
    const g = h.game;
    const now = simulateRun(g, new Bot(BOTS.novice, mulberry32(4)), 0);
    expect(g.screen).toBe('results');
    expect(g.runsAborted).toBe(0);
    expect(now).toBeLessThan(MAX_RUN_MS);
  });

  it('returns to the attract screen from every screen with no input at all', () => {
    // results -> initials -> (anonymous save) -> board -> attract
    const h = makeHarness(12);
    const g = h.game;
    let now = simulateRun(g, new Bot(BOTS.casual, mulberry32(6)), 0);
    const visited: string[] = [g.screen];
    const limit = now + T.resultsMs + T.initialsIdleMs + T.boardMs + 2000;
    while (g.screen !== 'attract' && now < limit) {
      now += 50;
      g.update(now);
      if (visited.at(-1) !== g.screen) visited.push(g.screen);
    }
    expect(visited).toEqual(['results', 'initials', 'board', 'attract']);
    // The finished run still counts: it is saved without initials.
    expect(h.board.size).toBe(1);
    expect(h.board.best()?.initials).toBe(ANONYMOUS);
  });

  it('cancels the run if the page is hidden mid-run, but keeps a finished score', () => {
    const a = makeHarness(13);
    a.game.update(0);
    a.game.pointerDown(900, 600, 5);
    a.game.interrupt('hidden', 500);
    expect(a.game.screen).toBe('attract');
    expect(a.board.size).toBe(0);

    const b = makeHarness(13);
    const now = simulateRun(b.game, new Bot(BOTS.casual, mulberry32(6)), 0);
    b.game.interrupt('hidden', now + 10);
    expect(b.game.screen).toBe('attract');
    expect(b.board.size).toBe(1);
  });

  it('never lets the clock run backwards', () => {
    const h = makeHarness(14);
    h.game.update(5000);
    h.game.update(1000);
    expect(h.game.now).toBe(5000);
  });

  it('keeps the event queue bounded even if nobody drains it', () => {
    const h = makeHarness(15);
    const g = h.game;
    let now = 0;
    for (let i = 0; i < 6; i++) {
      now = simulateRun(g, new Bot(BOTS.pro, mulberry32(i)), now + 100);
      g.interrupt('hidden', now + 1);
    }
    expect(g.drainEvents().length).toBeLessThanOrEqual(256);
    expect(g.drainEvents()).toHaveLength(0);
  });
});

describe('operator panel', () => {
  function open(seed: number) {
    const h = makeHarness(seed);
    const g = h.game;
    g.update(0);
    const c = center(OPERATOR_CORNER);
    g.pointerDown(c.x, c.y, 100);
    idle(g, 100, BALANCE.ui.operatorHoldMs + 50);
    return h;
  }

  it('does not start a run when the corner is tapped, and opens only after a long hold', () => {
    const h = makeHarness(20);
    const g = h.game;
    g.update(0);
    const c = center(OPERATOR_CORNER);
    g.pointerDown(c.x, c.y, 100);
    idle(g, 100, BALANCE.ui.operatorHoldMs - 300);
    g.pointerUp(c.x, c.y, 100 + BALANCE.ui.operatorHoldMs - 300);
    idle(g, 100 + BALANCE.ui.operatorHoldMs - 300, 1000);
    expect(g.screen).toBe('attract');
    expect(g.runsStarted).toBe(0);

    expect(open(20).game.screen).toBe('operator');
  });

  it('toggles sound and run order, and asks the platform to export or go fullscreen', () => {
    const h = open(21);
    const g = h.game;
    g.pointerUp(0, 0, 3000);
    g.drainEvents();
    click(g, operatorButtonRect('sound'), 3100);
    expect(h.settings.sound).toBe(true);
    click(g, operatorButtonRect('mode'), 3200);
    expect(h.settings.seedMode).toBe('tournament');
    click(g, operatorButtonRect('mode'), 3300);
    expect(h.settings.seedMode).toBe('fair');
    click(g, operatorButtonRect('export'), 3400);
    click(g, operatorButtonRect('fullscreen'), 3500);
    const actions = g
      .drainEvents()
      .filter((e) => e.type === 'operator')
      .map((e) => (e as { action: string }).action);
    expect(actions).toEqual(['settings', 'settings', 'settings', 'export', 'fullscreen']);
    click(g, operatorButtonRect('close'), 3600);
    expect(g.screen).toBe('attract');
  });

  it('clears the board only when the reset button is held', () => {
    const h = open(22);
    const g = h.game;
    g.pointerUp(0, 0, 3000);
    h.board.add({
      id: 'x',
      initials: 'AAA',
      km: 10,
      at: 'now',
      stats: {
        reactionAvgMs: null,
        reactionKm: 0,
        falseStarts: 0,
        flickHits: 0,
        flickAccuracy: 0,
        flickMaxCombo: 0,
        flickKm: 0,
        trackingRatio: 0,
        trackingBestStreakMs: 0,
        trackingKm: 0,
      },
    });
    const c = center(operatorButtonRect('reset'));

    // A tap is not enough.
    g.pointerDown(c.x, c.y, 3100);
    g.update(3300);
    g.pointerUp(c.x, c.y, 3300);
    idle(g, 3300, BALANCE.ui.resetHoldMs + 500);
    expect(h.board.size).toBe(1);

    // A hold is.
    const t = 3300 + BALANCE.ui.resetHoldMs + 600;
    g.pointerDown(c.x, c.y, t);
    idle(g, t, BALANCE.ui.resetHoldMs + 50);
    expect(h.board.size).toBe(0);
    expect(g.drainEvents()).toContainEqual({ type: 'operator', action: 'reset' });
  });

  it('closes by itself if the operator walks away', () => {
    const h = open(23);
    const g = h.game;
    g.pointerUp(0, 0, 3000);
    idle(g, 3000, T.operatorIdleMs + 500);
    expect(g.screen).toBe('attract');
  });
});

describe('attract demo', () => {
  it('plays itself in a loop without ever touching the board', () => {
    const h = makeHarness(30);
    const g = h.game;
    const screens = new Set<string>();
    const kinds = new Set<string>();
    let now = 0;
    const end = 3 * MAX_RUN_MS;
    while (now < end) {
      now += 1000 / 60;
      g.update(now);
      screens.add(g.demo!.screen);
      if (g.demo!.drill) kinds.add(g.demo!.drill.kind);
    }
    expect(g.screen).toBe('attract');
    expect(kinds).toEqual(new Set(['reaction', 'flick', 'tracking']));
    expect(screens.has('results')).toBe(false);
    expect(g.demo!.runsStarted).toBeGreaterThanOrEqual(3);
    expect(h.board.size).toBe(0);
    expect(g.runsStarted).toBe(0);
    expect(g.drainEvents()).toHaveLength(0);
  });

  it('restarts cleanly after a player finishes', () => {
    const h = makeHarness(31);
    const g = h.game;
    idle(g, 0, 5000);
    expect(g.demo!.runsStarted).toBe(1);
    let now = simulateRun(g, new Bot(BOTS.casual, mulberry32(1)), 5000);
    const playerDone = now;
    // While a player is on the machine the demo is parked.
    expect(g.demo!.runsStarted).toBe(1);
    now = idle(g, now, T.resultsMs + T.initialsIdleMs + T.boardMs + 500);
    expect(g.screen).toBe('attract');
    idle(g, now, 4000);
    // Back on the attract screen the demo starts a fresh run instead of resuming a stale one.
    expect(g.demo!.runsStarted).toBe(2);
    expect(g.demo!.inRun).toBe(true);
    expect(g.demo!.screenStart).toBeGreaterThan(playerDone);
  });
});
