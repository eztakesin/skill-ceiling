import { STAGE } from '../core/balance.ts';
import { Game } from '../core/game.ts';
import { Leaderboard } from '../core/leaderboard.ts';
import { isBoardMode, newestUnseen, parseSettings } from '../core/settings.ts';
import type { GameEvent } from '../core/types.ts';
import { renderBoardScreen } from '../render/boardScene.ts';
import { Fx } from '../render/fx.ts';
import { renderGame } from '../render/scenes.ts';
import { Sfx } from './audio.ts';
import { type Fit, fitStage, toStage } from './fit.ts';
import { BrowserBoardStorage, onBoardChange, readKey, saveSettings, SETTINGS_KEY } from './storage.ts';

declare const __APP_VERSION__: string;
const VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev';

const canvas = document.getElementById('stage') as HTMLCanvasElement;
const ctx = canvas.getContext('2d', { alpha: false }) as CanvasRenderingContext2D;
const settings = parseSettings(readKey(SETTINGS_KEY), new URLSearchParams(window.location.search));
const board = new Leaderboard(new BrowserBoardStorage());

let fit: Fit = fitStage(window.innerWidth, window.innerHeight, window.devicePixelRatio);

function resize(): void {
  fit = fitStage(window.innerWidth, window.innerHeight, window.devicePixelRatio);
  canvas.width = Math.round(window.innerWidth * fit.dpr);
  canvas.height = Math.round(window.innerHeight * fit.dpr);
}

/** Clear the window, then set up the transform so drawing code can work in stage coordinates. */
function beginFrame(): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#030a18';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const k = fit.scale * fit.dpr;
  ctx.setTransform(k, 0, 0, k, fit.offX * fit.dpr, fit.offY * fit.dpr);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, STAGE.w, STAGE.h);
  ctx.clip();
}

function endFrame(): void {
  ctx.restore();
}

function toggleFullscreen(): void {
  // Some embedded browsers refuse or lack fullscreen; the operator can use the browser's own key.
  const ignore = (): void => {};
  try {
    if (document.fullscreenElement) document.exitFullscreen().catch(ignore);
    else document.documentElement.requestFullscreen().catch(ignore);
  } catch {
    ignore();
  }
}

function downloadCsv(): void {
  const blob = new Blob([board.toCsv()], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const day = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `skill-ceiling-scores-${day}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Event timestamps and frame timestamps share a clock in modern browsers; fall back if not. */
function stamp(e: Event): number {
  const now = performance.now();
  return Math.abs(e.timeStamp - now) < 5000 ? e.timeStamp : now;
}

function blockBrowserGestures(): void {
  for (const type of ['contextmenu', 'dragstart', 'selectstart', 'gesturestart']) {
    window.addEventListener(type, (e) => e.preventDefault());
  }
  window.addEventListener('wheel', (e) => e.preventDefault(), { passive: false });
}

// ---------------------------------------------------------------- the game window

function startGame(): void {
  const game = new Game({
    board,
    settings,
    randomSeed: () => {
      const buf = new Uint32Array(1);
      window.crypto.getRandomValues(buf);
      return buf[0] as number;
    },
    wallClock: () => new Date(),
  });
  const fx = new Fx();
  const sfx = new Sfx(() => settings.sound);
  let fps = 60;
  let last = performance.now();

  const pump = (now: number): void => {
    const events: GameEvent[] = game.drainEvents();
    if (events.length === 0) return;
    for (const e of events) {
      if (e.type !== 'operator') continue;
      if (e.action === 'settings') saveSettings(settings);
      else if (e.action === 'export') downloadCsv();
      else if (e.action === 'fullscreen') toggleFullscreen();
    }
    sfx.play(events);
    fx.consume(events, now);
  };

  const frame = (now: number): void => {
    const dt = now - last;
    last = now;
    if (dt > 0 && dt < 1000) fps = fps * 0.95 + (1000 / dt) * 0.05;
    game.update(now);
    pump(now);
    beginFrame();
    renderGame(ctx, game, fx, { version: VERSION, fps });
    endFrame();
    window.requestAnimationFrame(frame);
  };

  canvas.addEventListener('pointermove', (e) => {
    const p = toStage(fit, e.clientX, e.clientY);
    game.pointerMove(p.x, p.y, stamp(e));
  });
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    canvas.focus();
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // capture is optional
    }
    sfx.unlock();
    const t = stamp(e);
    const p = toStage(fit, e.clientX, e.clientY);
    game.pointerDown(p.x, p.y, t);
    pump(t); // handle fullscreen / download while the click still counts as a user gesture
  });
  const up = (e: PointerEvent): void => {
    const p = toStage(fit, e.clientX, e.clientY);
    game.pointerUp(p.x, p.y, stamp(e));
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === ' ' || e.key === 'Backspace' || e.key === 'Enter') e.preventDefault();
    sfx.unlock();
    const t = stamp(e);
    game.keyDown(e.key, t);
    pump(t);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) game.interrupt('hidden', performance.now());
  });

  window.requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- the second-screen board

function startBoard(): void {
  document.title = 'Skill Ceiling: Leaderboard';
  let seen = new Set(board.all().map((e) => e.id));
  let newestId: string | null = null;
  let newestAt = -Infinity;

  onBoardChange(() => {
    board.reload();
    const all = board.all();
    const fresh = newestUnseen(seen, all);
    if (fresh) {
      newestId = fresh.id;
      newestAt = performance.now();
    }
    seen = new Set(all.map((e) => e.id));
  });

  canvas.style.cursor = 'none';
  canvas.addEventListener('pointerdown', () => toggleFullscreen());

  const frame = (now: number): void => {
    beginFrame();
    renderBoardScreen(ctx, { entries: board.top(10), eventLabel: settings.eventLabel, now, newestId, newestAt });
    endFrame();
    window.requestAnimationFrame(frame);
  };
  window.requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- boot

resize();
window.addEventListener('resize', resize);
blockBrowserGestures();
window.addEventListener('hashchange', () => window.location.reload());
if (isBoardMode(window.location.hash)) startBoard();
else startGame();
