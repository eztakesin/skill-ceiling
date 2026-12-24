import type { SeedMode, Settings } from './game.ts';
import type { BoardEntry } from './leaderboard.ts';

/** Booth configuration: what is stored, and what the page address can override. */

export const DEFAULT_SETTINGS: Settings = { sound: true, seedMode: 'fair', eventLabel: '' };

const MAX_LABEL = 28;

function cleanLabel(raw: string): string {
  // Printable characters only; this text is drawn on a public screen.
  return raw
    .replace(/[^\p{L}\p{N} .,'&+\-!#]/gu, '')
    .trim()
    .slice(0, MAX_LABEL);
}

/**
 * Settings come from three places, later ones winning:
 *   defaults  <  what the operator panel saved  <  the page address
 *
 * Address options:  ?event=Demo%20Day   ?mode=tournament|fair   ?sound=0|1
 */
export function parseSettings(stored: string | null, params: URLSearchParams): Settings {
  const out: Settings = { ...DEFAULT_SETTINGS };
  if (stored) {
    try {
      const s = JSON.parse(stored) as Partial<Record<keyof Settings, unknown>>;
      if (typeof s.sound === 'boolean') out.sound = s.sound;
      if (s.seedMode === 'fair' || s.seedMode === 'tournament') out.seedMode = s.seedMode;
      if (typeof s.eventLabel === 'string') out.eventLabel = cleanLabel(s.eventLabel);
    } catch {
      // Unreadable settings are ignored; defaults apply.
    }
  }
  const event = params.get('event');
  if (event !== null) out.eventLabel = cleanLabel(event);
  const mode = params.get('mode');
  if (mode === 'fair' || mode === 'tournament') out.seedMode = mode satisfies SeedMode;
  const sound = params.get('sound');
  if (sound === '0' || sound === 'off') out.sound = false;
  if (sound === '1' || sound === 'on') out.sound = true;
  return out;
}

/** The second-screen board is the same page with `#board` at the end of the address. */
export function isBoardMode(hash: string): boolean {
  return hash.replace(/^#/, '').toLowerCase() === 'board';
}

/** The newest entry that the second screen has not shown yet, if any. */
export function newestUnseen(seen: ReadonlySet<string>, entries: readonly BoardEntry[]): BoardEntry | null {
  let newest: BoardEntry | null = null;
  for (const e of entries) {
    if (seen.has(e.id)) continue;
    if (newest === null || e.at > newest.at) newest = e;
  }
  return newest;
}
