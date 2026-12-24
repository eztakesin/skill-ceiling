import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/core/balance.ts';
import { ANONYMOUS, checkInitials, Leaderboard, MemoryStorage, type RunStats } from '../src/core/leaderboard.ts';

const STATS: RunStats = {
  reactionAvgMs: 251.4,
  reactionKm: 17,
  falseStarts: 1,
  flickHits: 22,
  flickAccuracy: 0.88,
  flickMaxCombo: 9,
  flickKm: 20,
  trackingRatio: 0.61,
  trackingBestStreakMs: 3200,
  trackingKm: 16,
};

function entry(id: string, initials: string, km: number, at = '2027-01-05T12:00:00.000Z') {
  return { id, initials, km, at, stats: STATS };
}

describe('initials', () => {
  it('accepts exactly three letters and uppercases them', () => {
    expect(checkInitials('abc')).toEqual({ ok: true, initials: 'ABC' });
    expect(checkInitials('a-b c')).toEqual({ ok: true, initials: 'ABC' });
  });

  it('rejects the wrong length', () => {
    expect(checkInitials('')).toEqual({ ok: false, reason: 'length' });
    expect(checkInitials('AB')).toEqual({ ok: false, reason: 'length' });
    expect(checkInitials('ABCD')).toEqual({ ok: false, reason: 'length' });
    expect(checkInitials('123')).toEqual({ ok: false, reason: 'length' });
  });

  it('rejects combinations a public board should not show', () => {
    expect(checkInitials('ass')).toEqual({ ok: false, reason: 'blocked' });
    expect(checkInitials('KKK')).toEqual({ ok: false, reason: 'blocked' });
  });
});

describe('leaderboard', () => {
  it('orders by altitude, highest first, and reports ranks', () => {
    const board = new Leaderboard(new MemoryStorage());
    expect(board.add(entry('a', 'AAA', 40))).toBe(1);
    expect(board.add(entry('b', 'BBB', 90))).toBe(1);
    expect(board.add(entry('c', 'CCC', 60))).toBe(2);
    expect(board.top(3).map((e) => e.initials)).toEqual(['BBB', 'CCC', 'AAA']);
    expect(board.rankOf('a')).toBe(3);
    expect(board.rankOf('missing')).toBe(0);
    expect(board.best()?.id).toBe('b');
    expect(board.rankFor(95)).toBe(1);
    expect(board.rankFor(60)).toBe(3); // a tie goes behind the earlier run
    expect(board.rankFor(1)).toBe(4);
  });

  it('keeps the earlier run ahead on a tie', () => {
    const board = new Leaderboard(new MemoryStorage());
    board.add(entry('late', 'LAT', 50, '2027-01-05T13:00:00.000Z'));
    board.add(entry('early', 'ERL', 50, '2027-01-05T12:00:00.000Z'));
    expect(board.top(2).map((e) => e.id)).toEqual(['early', 'late']);
  });

  it('fills in the tier from the altitude', () => {
    const board = new Leaderboard(new MemoryStorage());
    board.add(entry('a', 'AAA', 5));
    board.add(entry('b', 'BBB', 101));
    expect(board.top(2).map((e) => e.tier)).toEqual([4, 0]);
  });

  it('never grows past its cap and drops the lowest scores', () => {
    const board = new Leaderboard(new MemoryStorage());
    const keep = BALANCE.leaderboard.keep;
    for (let i = 0; i < keep + 50; i++) board.add(entry(`e${i}`, 'AAA', i));
    expect(board.size).toBe(keep);
    expect(board.best()?.km).toBe(keep + 49);
    expect(board.all().at(-1)?.km).toBe(50);
    expect(board.add(entry('low', 'LOW', 0.5))).toBe(0); // did not make the board
  });

  it('survives a reload from storage', () => {
    const storage = new MemoryStorage();
    const first = new Leaderboard(storage);
    first.add(entry('a', 'AAA', 40));
    first.add(entry('b', 'BBB', 90));
    const second = new Leaderboard(storage);
    expect(second.top(5).map((e) => e.initials)).toEqual(['BBB', 'AAA']);
    expect(second.recovered).toBe(false);
  });

  it('picks up entries another window saved', () => {
    const storage = new MemoryStorage();
    const game = new Leaderboard(storage);
    const screen = new Leaderboard(storage);
    game.add(entry('a', 'AAA', 40));
    expect(screen.size).toBe(0);
    screen.reload();
    expect(screen.size).toBe(1);
  });

  it('starts clean instead of crashing when stored data is damaged', () => {
    for (const bad of ['{not json', '[]', '{"v":2,"entries":[]}', '{"v":1,"entries":"nope"}', 'null']) {
      const storage = new MemoryStorage();
      storage.value = bad;
      const board = new Leaderboard(storage);
      expect(board.size).toBe(0);
      expect(board.recovered).toBe(true);
      board.add(entry('a', 'AAA', 10));
      expect(board.size).toBe(1);
    }
  });

  it('drops damaged rows but keeps the good ones, and cleans stored initials', () => {
    const storage = new MemoryStorage();
    storage.value = JSON.stringify({
      v: 1,
      entries: [
        entry('ok', 'abc', 30),
        { id: 'broken' },
        { ...entry('nan', 'NAN', 1), km: 'high' },
        entry('rude', 'ASS', 20),
        entry('html', '<b>', 10),
        entry('anon', ANONYMOUS, 5),
      ],
    });
    const board = new Leaderboard(storage);
    expect(board.all().map((e) => [e.id, e.initials])).toEqual([
      ['ok', 'ABC'],
      ['rude', ANONYMOUS],
      ['html', ANONYMOUS],
      ['anon', ANONYMOUS],
    ]);
    expect(board.recovered).toBe(false);
  });

  it('keeps working when storage throws', () => {
    const board = new Leaderboard({
      load: () => {
        throw new Error('blocked');
      },
      save: () => {
        throw new Error('quota');
      },
    });
    expect(board.add(entry('a', 'AAA', 10))).toBe(1);
    expect(board.size).toBe(1);
  });

  it('clears', () => {
    const storage = new MemoryStorage();
    const board = new Leaderboard(storage);
    board.add(entry('a', 'AAA', 10));
    board.clear();
    expect(board.size).toBe(0);
    expect(new Leaderboard(storage).size).toBe(0);
  });

  it('exports a CSV a spreadsheet can open safely', () => {
    const board = new Leaderboard(new MemoryStorage());
    board.add(entry('a', 'AAA', 40.126));
    board.add({ ...entry('b', ANONYMOUS, 90), stats: { ...STATS, reactionAvgMs: null } });
    const lines = board.toCsv().trimEnd().split('\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toBe(
      'rank,initials,km,tier,reaction_avg_ms,false_starts,flick_hits,flick_accuracy,flick_max_combo,tracking_on_target,finished_at',
    );
    expect(lines[1]).toBe(`1,"'---",90.00,3,,1,22,0.880,9,0.610,2027-01-05T12:00:00.000Z`);
    expect(lines[2]).toBe('2,AAA,40.13,1,251,1,22,0.880,9,0.610,2027-01-05T12:00:00.000Z');
  });
});
