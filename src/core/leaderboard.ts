import { BALANCE, tierIndex } from './balance.ts';

/** One finished run on the board. */
export interface BoardEntry {
  id: string;
  initials: string;
  km: number;
  tier: number;
  /** ISO timestamp of when the run finished. */
  at: string;
  /** Skill breakdown shown on the results screen and exported in the CSV. */
  stats: RunStats;
}

export interface RunStats {
  reactionAvgMs: number | null;
  reactionKm: number;
  falseStarts: number;
  flickHits: number;
  flickAccuracy: number;
  flickMaxCombo: number;
  flickKm: number;
  trackingRatio: number;
  /** Longest unbroken time inside the ring, in ms. */
  trackingBestStreakMs: number;
  trackingKm: number;
}

/** Where the board is kept. The browser build uses localStorage; tests use a Map. */
export interface BoardStorage {
  load(): string | null;
  save(json: string): void;
}

export class MemoryStorage implements BoardStorage {
  value: string | null = null;
  load(): string | null {
    return this.value;
  }
  save(json: string): void {
    this.value = json;
  }
}

export const ANONYMOUS = '---';

/**
 * Three-letter combinations a public leaderboard should not show.
 * Short on purpose: it only needs to stop the obvious ones at a family-friendly booth.
 */
const BLOCKED = new Set([
  'ASS', 'FUK', 'FUC', 'FUQ', 'FCK', 'SEX', 'CUM', 'TIT', 'DIK', 'DIC', 'COK', 'COC', 'KKK', 'NIG', 'FAG', 'JIZ', 'PIS', 'SHT', 'CNT', 'KYS', 'WTF', 'POO', 'PEE', 'BUM', 'VAG', 'PUS', 'NAZ', 'SUK', 'SUC',
]);

export type InitialsCheck = { ok: true; initials: string } | { ok: false; reason: 'length' | 'blocked' };

/** Uppercase A to Z only, exactly three letters, not on the blocked list. */
export function checkInitials(raw: string): InitialsCheck {
  const letters = raw.toUpperCase().replace(/[^A-Z]/g, '');
  if (letters.length !== 3) return { ok: false, reason: 'length' };
  if (BLOCKED.has(letters)) return { ok: false, reason: 'blocked' };
  return { ok: true, initials: letters };
}

interface StoredBoard {
  v: 1;
  entries: BoardEntry[];
}

function isEntry(x: unknown): x is BoardEntry {
  if (typeof x !== 'object' || x === null) return false;
  const e = x as Record<string, unknown>;
  return (
    typeof e.id === 'string' &&
    typeof e.initials === 'string' &&
    typeof e.km === 'number' &&
    Number.isFinite(e.km) &&
    typeof e.at === 'string' &&
    typeof e.stats === 'object' &&
    e.stats !== null
  );
}

/**
 * The local high-score board. Lives entirely on the booth machine: no server, no network.
 *
 * Sorted by altitude, highest first; on a tie the earlier run stays ahead.
 */
export class Leaderboard {
  private entries: BoardEntry[] = [];
  private readonly storage: BoardStorage;
  /** Set when stored data could not be read and the board started empty. Shown in the operator panel. */
  recovered = false;

  constructor(storage: BoardStorage) {
    this.storage = storage;
    this.reload();
  }

  /** Re-read from storage. The second-screen board calls this when the game window saves. */
  reload(): void {
    let raw: string | null = null;
    try {
      raw = this.storage.load();
    } catch {
      raw = null;
    }
    if (raw === null || raw === '') {
      this.entries = [];
      return;
    }
    try {
      const parsed = JSON.parse(raw) as Partial<StoredBoard>;
      if (parsed.v !== 1 || !Array.isArray(parsed.entries)) throw new Error('unknown board format');
      this.entries = parsed.entries.filter(isEntry).map((e) => ({
        ...e,
        initials: sanitizeStoredInitials(e.initials),
        tier: tierIndex(e.km),
      }));
      this.sort();
    } catch {
      // Damaged data must never stop the booth. Start clean and say so in the operator panel.
      this.entries = [];
      this.recovered = true;
    }
  }

  get size(): number {
    return this.entries.length;
  }

  top(n: number): BoardEntry[] {
    return this.entries.slice(0, n);
  }

  all(): BoardEntry[] {
    return this.entries.slice();
  }

  best(): BoardEntry | null {
    return this.entries[0] ?? null;
  }

  /** 1-based rank a score of `km` would get if it were added now. */
  rankFor(km: number): number {
    let rank = 1;
    for (const e of this.entries) {
      if (e.km >= km) rank++;
      else break;
    }
    return rank;
  }

  /** 1-based rank of a stored entry, or 0 if it is not on the board. */
  rankOf(id: string): number {
    const i = this.entries.findIndex((e) => e.id === id);
    return i + 1;
  }

  add(entry: Omit<BoardEntry, 'tier'>): number {
    const full: BoardEntry = { ...entry, tier: tierIndex(entry.km) };
    this.entries.push(full);
    this.sort();
    if (this.entries.length > BALANCE.leaderboard.keep) {
      this.entries.length = BALANCE.leaderboard.keep;
    }
    this.persist();
    return this.rankOf(full.id);
  }

  clear(): void {
    this.entries = [];
    this.recovered = false;
    this.persist();
  }

  toCsv(): string {
    const head = 'rank,initials,km,tier,reaction_avg_ms,false_starts,flick_hits,flick_accuracy,flick_max_combo,tracking_on_target,finished_at';
    const rows = this.entries.map((e, i) => {
      const s = e.stats;
      return [
        i + 1,
        e.initials,
        e.km.toFixed(2),
        e.tier,
        s.reactionAvgMs === null ? '' : Math.round(s.reactionAvgMs),
        s.falseStarts,
        s.flickHits,
        s.flickAccuracy.toFixed(3),
        s.flickMaxCombo,
        s.trackingRatio.toFixed(3),
        e.at,
      ]
        .map(csvCell)
        .join(',');
    });
    return [head, ...rows].join('\n') + '\n';
  }

  private sort(): void {
    this.entries.sort((a, b) => (b.km !== a.km ? b.km - a.km : a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  }

  private persist(): void {
    const data: StoredBoard = { v: 1, entries: this.entries };
    try {
      this.storage.save(JSON.stringify(data));
    } catch {
      // Storage full or blocked: keep playing with the in-memory board.
    }
  }
}

function sanitizeStoredInitials(raw: string): string {
  if (raw === ANONYMOUS) return ANONYMOUS;
  const c = checkInitials(raw);
  return c.ok ? c.initials : ANONYMOUS;
}

function csvCell(v: string | number): string {
  const s = String(v);
  // Quote anything a spreadsheet could misread, and defuse formula-looking cells.
  if (/^[=+\-@]/.test(s) && !/^-?\d/.test(s)) return `"'${s.replace(/"/g, '""')}"`;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
