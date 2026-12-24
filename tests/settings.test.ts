import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, isBoardMode, newestUnseen, parseSettings } from '../src/core/settings.ts';
import type { BoardEntry } from '../src/core/leaderboard.ts';

const q = (s: string) => new URLSearchParams(s);

describe('settings', () => {
  it('uses defaults when nothing is stored', () => {
    expect(parseSettings(null, q(''))).toEqual(DEFAULT_SETTINGS);
  });

  it('reads what the operator panel saved', () => {
    const stored = JSON.stringify({ sound: false, seedMode: 'tournament', eventLabel: 'Booth 12' });
    expect(parseSettings(stored, q(''))).toEqual({ sound: false, seedMode: 'tournament', eventLabel: 'Booth 12' });
  });

  it('lets the page address override stored values', () => {
    const stored = JSON.stringify({ sound: false, seedMode: 'tournament', eventLabel: 'Old' });
    expect(parseSettings(stored, q('event=GDC%202027&mode=fair&sound=1'))).toEqual({ sound: true, seedMode: 'fair', eventLabel: 'GDC 2027' });
    expect(parseSettings(null, q('sound=off')).sound).toBe(false);
    expect(parseSettings(null, q('sound=on')).sound).toBe(true);
  });

  it('ignores damaged or wrong-typed values', () => {
    expect(parseSettings('{oops', q(''))).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings(JSON.stringify({ sound: 'yes', seedMode: 'chaos', eventLabel: 42 }), q('mode=chaos&sound=maybe'))).toEqual(DEFAULT_SETTINGS);
  });

  it('cleans the event label: it is drawn on a public screen', () => {
    expect(parseSettings(null, q('event=' + encodeURIComponent('<script>alert(1)</script>'))).eventLabel).toBe('scriptalert1script');
    expect(parseSettings(null, q('event=' + 'A'.repeat(200))).eventLabel).toHaveLength(28);
    expect(parseSettings(null, q('event=' + encodeURIComponent('  Tokyo ゲームショウ 2027  '))).eventLabel).toBe('Tokyo ゲームショウ 2027');
    expect(parseSettings(null, q('event=')).eventLabel).toBe('');
  });

  it('recognises the second-screen address', () => {
    expect(isBoardMode('#board')).toBe(true);
    expect(isBoardMode('#BOARD')).toBe(true);
    expect(isBoardMode('board')).toBe(true);
    expect(isBoardMode('')).toBe(false);
    expect(isBoardMode('#boards')).toBe(false);
  });

  it('finds the newest score the second screen has not shown yet', () => {
    const e = (id: string, at: string) => ({ id, at }) as BoardEntry;
    const all = [e('a', '2027-01-05T10:00:00Z'), e('b', '2027-01-05T10:05:00Z'), e('c', '2027-01-05T10:03:00Z')];
    expect(newestUnseen(new Set(['a', 'b', 'c']), all)).toBeNull();
    expect(newestUnseen(new Set(['a']), all)?.id).toBe('b');
    expect(newestUnseen(new Set(['a', 'b']), all)?.id).toBe('c');
    expect(newestUnseen(new Set(), [])).toBeNull();
  });
});
