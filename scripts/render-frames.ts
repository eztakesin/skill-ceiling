/**
 * Renders every screen of the game to PNG files, with no browser.
 *
 *   npm run shots            -> shots/*.png
 *
 * The game draws through the standard Canvas 2D API, so the same drawing code that runs in
 * the browser can paint onto a Node canvas here. Used to check the look of each screen and
 * to produce stills for the README. Needs Node 22.18+ and the dev dependency @napi-rs/canvas.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';
import { BALANCE, STAGE } from '../src/core/balance.ts';
import { Bot, BOTS } from '../src/core/bots.ts';
import type { Game } from '../src/core/game.ts';
import { INITIALS_KEYS, OPERATOR_CORNER } from '../src/core/layout.ts';
import type { RunStats } from '../src/core/leaderboard.ts';
import { mulberry32 } from '../src/core/rng.ts';
import { makeHarness } from '../src/core/sim.ts';
import { renderBoardScreen } from '../src/render/boardScene.ts';
import { Fx } from '../src/render/fx.ts';
import { renderGame } from '../src/render/scenes.ts';

const OUT = new URL('../shots/', import.meta.url);
mkdirSync(OUT, { recursive: true });
const version = (JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }).version;
const FRAME = 1000 / 60;

function save(name: string, paint: (ctx: CanvasRenderingContext2D) => void): void {
  const canvas = createCanvas(STAGE.w, STAGE.h);
  const ctx = canvas.getContext('2d') as unknown as CanvasRenderingContext2D;
  paint(ctx);
  writeFileSync(new URL(`${name}.png`, OUT), canvas.toBuffer('image/png'));
  console.log(`shots/${name}.png`);
}

const STATS: RunStats = {
  reactionAvgMs: 250,
  reactionKm: 18,
  falseStarts: 0,
  flickHits: 30,
  flickAccuracy: 0.9,
  flickMaxCombo: 12,
  flickKm: 40,
  trackingRatio: 0.7,
  trackingBestStreakMs: 3200,
  trackingKm: 25,
};

/** Sample scores for the stills only. They are made up and never ship with the game. */
function seedBoard(h: ReturnType<typeof makeHarness>): void {
  const sample: Array<[string, number]> = [
    ['NOV', 104.6],
    ['KAI', 91.3],
    ['ZED', 77.8],
    ['MIA', 63.2],
    ['LEO', 58.9],
    ['AVA', 44.1],
    ['SAM', 31.7],
  ];
  sample.forEach(([initials, km], i) => {
    h.board.add({ id: `sample-${i}`, initials, km, at: `2027-01-05T10:0${i}:00.000Z`, stats: STATS });
  });
}

/** Step the game with a bot until `until` is true, feeding effects as the browser loop does. */
function play(game: Game, bot: Bot | null, fx: Fx, from: number, until: (g: Game, now: number) => boolean, maxMs = 120000): number {
  let now = from;
  const end = from + maxMs;
  while (now < end) {
    now += FRAME;
    game.update(now);
    bot?.step(game, now);
    fx.consume(game.drainEvents(), now);
    if (until(game, now)) return now;
  }
  throw new Error('condition never reached');
}

// ---- attract (empty board, then with scores)
{
  const h = makeHarness(3);
  const fx = new Fx();
  const now = play(h.game, null, fx, 0, (g) => g.demo?.drill?.kind === 'flick' && g.demo.screen === 'drill' && g.demo.drill.hits >= 6 && g.demo.drill.target !== null && g.now - g.demo.drill.target.bornAt > 150);
  save('01-attract-empty', (ctx) => renderGame(ctx, h.game, fx, { version, cursor: false }));
  seedBoard(h);
  h.settings.eventLabel = 'Demo Day';
  const later = play(h.game, null, fx, now, (g) => g.demo?.drill?.kind === 'tracking' && g.demo.screen === 'drill' && g.now - g.demo.screenStart > 6000);
  save('02-attract-board', (ctx) => renderGame(ctx, h.game, fx, { version, cursor: false }));
  void later;
}

// ---- a full run, stopping at the interesting moments
{
  const h = makeHarness(8);
  seedBoard(h);
  const g = h.game;
  const fx = new Fx();
  const bot = new Bot(BOTS.skilled, mulberry32(4));
  let now = 0;
  g.update(now);
  g.pointerDown(900, 620, 10);
  g.pointerUp(900, 620, 10);
  now = play(g, bot, fx, now, (x) => x.screen === 'brief' && x.now - x.screenStart > 900);
  save('03-brief-liftoff', (ctx) => renderGame(ctx, g, fx, { version }));

  now = play(g, bot, fx, now, (x) => x.screen === 'drill' && x.drill?.kind === 'reaction' && x.drill.phase === 'waiting' && x.now - x.drill.phaseStart > 500);
  g.pointerMove(1260, 800, now);
  save('04-liftoff-wait', (ctx) => renderGame(ctx, g, fx, { version }));
  now = play(g, bot, fx, now, (x) => x.drill?.kind === 'reaction' && x.drill.phase === 'go' && x.now - x.drill.goAt > 90);
  save('05-liftoff-go', (ctx) => renderGame(ctx, g, fx, { version }));
  now = play(g, bot, fx, now, (x) => x.drill?.kind === 'reaction' && x.drill.phase === 'feedback' && x.now - x.drill.phaseStart > 200);
  save('06-liftoff-feedback', (ctx) => renderGame(ctx, g, fx, { version }));

  now = play(g, bot, fx, now, (x) => x.screen === 'brief' && x.drill?.kind === 'flick' && x.now - x.screenStart > 900);
  save('07-brief-climb', (ctx) => renderGame(ctx, g, fx, { version }));
  now = play(g, bot, fx, now, (x) => x.screen === 'drill' && x.drill?.kind === 'flick' && x.drill.hits >= 9 && x.drill.target !== null && x.now - x.drill.target.bornAt > 120);
  save('08-climb', (ctx) => renderGame(ctx, g, fx, { version }));

  now = play(g, bot, fx, now, (x) => x.screen === 'brief' && x.drill?.kind === 'tracking' && x.now - x.screenStart > 900);
  save('09-brief-slipstream', (ctx) => renderGame(ctx, g, fx, { version }));
  now = play(g, bot, fx, now, (x) => x.screen === 'drill' && x.drill?.kind === 'tracking' && x.drill.inside && x.drill.streakMs > 1100 && x.now - x.screenStart > 5000);
  save('10-slipstream-locked', (ctx) => renderGame(ctx, g, fx, { version }));
  now = play(g, null, fx, now, (x) => x.drill?.kind === 'tracking' && !x.drill.inside);
  now = play(g, null, fx, now, (x) => x.now - now > 250);
  save('11-slipstream-lost', (ctx) => renderGame(ctx, g, fx, { version }));

  now = play(g, bot, fx, now, (x) => x.screen === 'results' && x.now - x.screenStart > 3600);
  g.pointerMove(1500, 940, now);
  save('12-results', (ctx) => renderGame(ctx, g, fx, { version }));

  g.pointerDown(900, 600, now);
  g.pointerUp(900, 600, now);
  now += 400;
  g.update(now);
  for (const ch of 'AM') {
    const k = INITIALS_KEYS.find((x) => x.id === ch)!;
    g.pointerDown(k.rect.x + 50, k.rect.y + 50, now);
    g.pointerUp(k.rect.x + 50, k.rect.y + 50, now);
    now += 200;
    g.update(now);
  }
  const hoverKey = INITIALS_KEYS.find((x) => x.id === 'A')!;
  g.pointerMove(hoverKey.rect.x + 80, hoverKey.rect.y + 70, now);
  save('13-initials', (ctx) => renderGame(ctx, g, fx, { version }));

  g.keyDown('A', now);
  g.keyDown('Enter', now);
  now += 700;
  g.update(now);
  g.pointerMove(1560, 980, now);
  save('14-board', (ctx) => renderGame(ctx, g, fx, { version }));

  // second screen
  save('16-second-screen', (ctx) =>
    renderBoardScreen(ctx, { entries: h.board.top(10), eventLabel: 'Demo Day', now, newestId: g.lastEntryId, newestAt: now - 3000 }),
  );

  // operator panel
  now += BALANCE.timeouts.boardMs + 100;
  g.update(now);
  g.pointerDown(OPERATOR_CORNER.w / 2, OPERATOR_CORNER.h / 2, now);
  now += BALANCE.ui.operatorHoldMs + 50;
  g.update(now);
  g.pointerUp(OPERATOR_CORNER.w / 2, OPERATOR_CORNER.h / 2, now);
  g.pointerMove(980, 420, now);
  save('15-operator', (ctx) => renderGame(ctx, g, fx, { version, fps: 60 }));
}

// ---- a top run: what "space" looks like
{
  const h = makeHarness(21);
  seedBoard(h);
  const g = h.game;
  const fx = new Fx();
  const bot = new Bot(BOTS.pro, mulberry32(9));
  g.update(0);
  g.pointerDown(900, 620, 10);
  g.pointerUp(900, 620, 10);
  let now = play(g, bot, fx, 0, (x) => x.screen === 'drill' && x.drill?.kind === 'tracking' && x.altitudeKm > 104 && x.drill.inside);
  save('17-space', (ctx) => renderGame(ctx, g, fx, { version }));
  now = play(g, bot, fx, now, (x) => x.screen === 'results' && x.now - x.screenStart > 3600);
  save('18-results-space', (ctx) => renderGame(ctx, g, fx, { version, cursor: false }));
}
