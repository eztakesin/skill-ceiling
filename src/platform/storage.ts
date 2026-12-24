import type { Settings } from '../core/game.ts';
import type { BoardStorage } from '../core/leaderboard.ts';

export const BOARD_KEY = 'skill-ceiling.board.v1';
export const SETTINGS_KEY = 'skill-ceiling.settings.v1';
const CHANNEL = 'skill-ceiling';

function channel(): BroadcastChannel | null {
  try {
    return typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL);
  } catch {
    return null;
  }
}

export function readKey(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null; // private mode or storage disabled: play on with an in-memory board
  }
}

/** The board lives in this browser's localStorage. Nothing leaves the machine. */
export class BrowserBoardStorage implements BoardStorage {
  private readonly bc = channel();

  load(): string | null {
    return readKey(BOARD_KEY);
  }

  save(json: string): void {
    window.localStorage.setItem(BOARD_KEY, json);
    this.bc?.postMessage('board');
  }
}

export function saveSettings(settings: Settings): void {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // not fatal
  }
}

/**
 * Tell the second-screen board when the game window saved a score. Three independent
 * signals, because booth browsers vary: the storage event, a BroadcastChannel message,
 * and a slow poll as the fallback.
 */
export function onBoardChange(cb: () => void): void {
  window.addEventListener('storage', (e) => {
    if (e.key === null || e.key === BOARD_KEY) cb();
  });
  const bc = channel();
  if (bc) bc.onmessage = () => cb();
  window.setInterval(cb, 2000);
}
