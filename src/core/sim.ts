import { type Bot, MAX_RUN_MS } from './bots.ts';
import { Game, type GameDeps, type Settings } from './game.ts';
import { Leaderboard, MemoryStorage } from './leaderboard.ts';
import { mulberry32 } from './rng.ts';

/**
 * Headless helpers: build a game with an in-memory board and a fake clock, and let a bot
 * play a full run through the real state machine. Used by the tests and by `npm run calibrate`.
 */

export interface Harness {
  game: Game;
  board: Leaderboard;
  storage: MemoryStorage;
  settings: Settings;
}

export function makeHarness(seed = 1, overrides: Partial<GameDeps> = {}): Harness {
  const storage = new MemoryStorage();
  const board = new Leaderboard(storage);
  const settings: Settings = { sound: false, seedMode: 'fair', eventLabel: 'TEST' };
  const seeds = mulberry32(seed);
  let wall = Date.UTC(2027, 0, 5, 12, 0, 0);
  const game = new Game({
    board,
    settings,
    randomSeed: () => Math.floor(seeds() * 0xffffffff),
    wallClock: () => new Date((wall += 1000)),
    ...overrides,
  });
  return { game, board, storage, settings };
}

/**
 * Start a run (from the attract or board screen) and let `bot` play it to the results screen.
 * Returns the fake-clock time at which the run ended.
 */
export function simulateRun(game: Game, bot: Bot, startAt: number, frameMs = 1000 / 60): number {
  let now = startAt;
  game.update(now);
  if (game.screen === 'board') now += 1000; // past the click guard
  game.update(now);
  game.pointerDown(960, 600, now);
  game.pointerUp(960, 600, now);
  const deadline = now + MAX_RUN_MS;
  while ((game.screen === 'brief' || game.screen === 'drill') && now < deadline) {
    now += frameMs;
    game.update(now);
    bot.step(game, now);
  }
  return now;
}

/** Advance the clock with no input at all. */
export function idle(game: Game, from: number, ms: number, frameMs = 1000 / 60): number {
  let now = from;
  const end = from + ms;
  while (now < end) {
    now = Math.min(end, now + frameMs);
    game.update(now);
  }
  return now;
}
