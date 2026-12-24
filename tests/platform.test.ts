import { afterEach, describe, expect, it, vi } from 'vitest';
import { BALANCE } from '../src/core/balance.ts';
import { INITIALS_KEYS, INITIALS_OK, OPERATOR_CORNER, operatorButtonRect } from '../src/core/layout.ts';
import type { Rect } from '../src/core/types.ts';
import { fitStage, MAX_BACKING_WIDTH, toStage } from '../src/platform/fit.ts';
import { bootPage, type FakePage } from './helpers/fakeDom.ts';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const mid = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

/** A player who clicks on GO and otherwise just keeps the mouse moving. */
function playThrough(page: FakePage): string {
  page.click(960, 600);
  let wiggle = 0;
  let sinceGo = -1;
  return page.framesUntil((text) => {
    wiggle += 0.05;
    page.pointer('pointermove', 1000 + 200 * Math.cos(wiggle), 600 + 150 * Math.sin(wiggle));
    if (text.includes('GO!')) {
      sinceGo++;
      if (sinceGo === 14) page.click(1000, 600); // about 230 ms after the signal
    } else {
      sinceGo = -1;
    }
    return text.includes('YOU REACHED');
  });
}

describe('fitting the stage into a window', () => {
  it('scales to fit and centres with bars on the long side', () => {
    const wide = fitStage(1600, 720, 1);
    expect(wide.scale).toBeCloseTo(720 / 1080);
    expect(wide.offX).toBeCloseTo(160);
    expect(wide.offY).toBeCloseTo(0);
    const tall = fitStage(960, 1080, 1);
    expect(tall.scale).toBeCloseTo(0.5);
    expect(tall.offX).toBeCloseTo(0);
    expect(tall.offY).toBeCloseTo(270);
  });

  it('maps window coordinates back to stage coordinates', () => {
    const fit = fitStage(1600, 720, 2);
    expect(toStage(fit, 160, 0)).toEqual({ x: 0, y: 0 });
    const c = toStage(fit, 800, 360);
    expect(c.x).toBeCloseTo(960);
    expect(c.y).toBeCloseTo(540);
  });

  it('caps the backing resolution on very large or dense screens and survives odd input', () => {
    expect(fitStage(3840, 2160, 2).dpr * 3840).toBeLessThanOrEqual(MAX_BACKING_WIDTH);
    expect(fitStage(1280, 720, 2).dpr).toBe(2);
    expect(fitStage(1280, 720, 0).dpr).toBe(1);
    const zero = fitStage(0, 0, 1);
    expect(Number.isFinite(zero.scale)).toBe(true);
    expect(zero.scale).toBeGreaterThan(0);
  });
});

describe('the real page script, driven through browser events', () => {
  it('boots to the attract screen and sizes the canvas to the window', async () => {
    const page = await bootPage({ width: 1600, height: 720 });
    const text = page.frame();
    expect(page.canvas.width).toBe(1600);
    expect(page.canvas.height).toBe(720);
    expect(text).toContain('SKILL CEILING');
    expect(text).toContain('CLICK ANYWHERE TO PLAY');
    expect(page.rec.calls.get('setTransform')).toBe(2);
    expect(page.rec.calls.get('clip')).toBeGreaterThanOrEqual(1);
  });

  it('plays a full run by mouse, saves initials to this browser, and returns to attract', async () => {
    const page = await bootPage({ width: 1600, height: 720 });
    page.frame();
    const results = playThrough(page);
    expect(results).toMatch(/\d+\.\d/);

    page.frame(BALANCE.ui.clickGuardMs + 100);
    page.click(960, 500);
    page.framesUntil((t) => t.includes('ENTER YOUR INITIALS'));
    page.frame(400);
    for (const ch of 'BEN') {
      const k = mid(INITIALS_KEYS.find((x) => x.id === ch)!.rect);
      page.click(k.x, k.y);
      page.frame();
    }
    const ok = mid(INITIALS_OK.rect);
    page.click(ok.x, ok.y);
    const boardText = page.framesUntil((t) => t.includes('LEADERBOARD'));
    expect(boardText).toContain('BEN');
    expect(boardText).toContain('YOU ARE THE ONE TO BEAT');

    const saved = JSON.parse(page.storage.get('skill-ceiling.board.v1')!) as { v: number; entries: Array<{ initials: string; km: number }> };
    expect(saved.v).toBe(1);
    expect(saved.entries).toHaveLength(1);
    expect(saved.entries[0]!.initials).toBe('BEN');
    expect(saved.entries[0]!.km).toBeGreaterThan(5);

    const attract = page.framesUntil((t) => t.includes('CLICK ANYWHERE TO PLAY'), BALANCE.timeouts.boardMs + 1000);
    expect(attract).toContain('BEN'); // now listed under TOP PILOTS
  });

  it('cancels the run and goes back to attract when the tab is hidden', async () => {
    const page = await bootPage();
    page.frame();
    page.click(960, 600);
    page.framesUntil((t) => t.includes('WAIT FOR GREEN'));
    page.setHidden(true);
    expect(page.frame()).toContain('CLICK ANYWHERE TO PLAY');
    expect(page.storage.has('skill-ceiling.board.v1')).toBe(false);
  });

  it('abandons a run when the player stops touching the mouse', async () => {
    const page = await bootPage();
    page.frame();
    page.click(960, 600);
    const started = page.now;
    page.framesUntil((t) => t.includes('CLICK WHEN IT TURNS GREEN')); // the drill itself, not the instruction card
    const text = page.framesUntil((t) => t.includes('CLICK ANYWHERE TO PLAY'), BALANCE.timeouts.drillIdleMs + 2000);
    expect(text).toContain('NO SCORES YET');
    const waited = page.now - started;
    expect(waited).toBeGreaterThan(BALANCE.brief.durationMs + BALANCE.timeouts.drillIdleMs - 50);
    expect(waited).toBeLessThan(BALANCE.brief.durationMs + BALANCE.timeouts.drillIdleMs + 200);
  });

  it('operator panel: export, fullscreen and settings reach the browser', async () => {
    const page = await bootPage();
    page.frame();
    const corner = mid(OPERATOR_CORNER);
    page.pointer('pointerdown', corner.x, corner.y);
    const panel = page.framesUntil((t) => t.includes('OPERATOR'), BALANCE.ui.operatorHoldMs + 500);
    expect(panel).toContain('SOUND: ON');
    expect(panel).toContain('VERSION 9.9.9');
    page.pointer('pointerup', corner.x, corner.y);

    const exp = mid(operatorButtonRect('export'));
    page.click(exp.x, exp.y);
    await Promise.resolve();
    expect(page.downloads).toHaveLength(1);
    expect(page.downloads[0]!.name).toMatch(/^skill-ceiling-scores-\d{4}-\d{2}-\d{2}\.csv$/);

    const fs = mid(operatorButtonRect('fullscreen'));
    page.click(fs.x, fs.y);
    expect(page.fullscreenCalls).toBe(1);

    const snd = mid(operatorButtonRect('sound'));
    page.click(snd.x, snd.y);
    expect(page.frame()).toContain('SOUND: OFF');
    expect(JSON.parse(page.storage.get('skill-ceiling.settings.v1')!)).toMatchObject({ sound: false, seedMode: 'fair' });

    const close = mid(operatorButtonRect('close'));
    page.click(close.x, close.y);
    expect(page.frame()).toContain('CLICK ANYWHERE TO PLAY');
  });

  it('reads the event name and options from the page address', async () => {
    const page = await bootPage({ search: '?event=Demo%20Day&sound=0&mode=tournament' });
    expect(page.frame()).toContain('DEMO DAY');
    const corner = mid(OPERATOR_CORNER);
    page.pointer('pointerdown', corner.x, corner.y);
    const panel = page.framesUntil((t) => t.includes('OPERATOR'), BALANCE.ui.operatorHoldMs + 500);
    expect(panel).toContain('SOUND: OFF');
    expect(panel).toContain('TOURNAMENT');
  });

  it('starts cleanly when the stored board is damaged, and tells the operator', async () => {
    const page = await bootPage({ storage: { 'skill-ceiling.board.v1': '{broken', 'skill-ceiling.settings.v1': 'also broken' } });
    expect(page.frame()).toContain('CLICK ANYWHERE TO PLAY');
    const corner = mid(OPERATOR_CORNER);
    page.pointer('pointerdown', corner.x, corner.y);
    const panel = page.framesUntil((t) => t.includes('OPERATOR'), BALANCE.ui.operatorHoldMs + 500);
    expect(panel).toContain('OLD DATA WAS UNREADABLE');
  });

  it('second screen (#board): shows scores saved by the game window as they arrive', async () => {
    const page = await bootPage({ hash: '#board', search: '?event=Demo%20Day' });
    let text = page.frame();
    expect(text).toContain('LEADERBOARD');
    expect(text).toContain('NO SCORES YET');
    expect(text).toContain('DEMO DAY');
    expect(text).not.toContain('CLICK ANYWHERE TO PLAY');

    const entry = {
      id: 'e1',
      initials: 'IVY',
      km: 88.4,
      tier: 3,
      at: '2027-01-05T12:00:00.000Z',
      stats: { reactionAvgMs: 240, reactionKm: 18, falseStarts: 0, flickHits: 30, flickAccuracy: 0.9, flickMaxCombo: 10, flickKm: 40, trackingRatio: 0.7, trackingBestStreakMs: 3000, trackingKm: 30 },
    };
    page.storage.set('skill-ceiling.board.v1', JSON.stringify({ v: 1, entries: [entry] }));
    page.fireStorage('skill-ceiling.board.v1');
    text = page.frame();
    expect(text).toContain('IVY');
    expect(text).toContain('88.4');
    expect(text).toContain('NEW: IVY REACHED 88.4 KM');

    // The slow poll picks up a change even if no storage event arrives.
    page.storage.set('skill-ceiling.board.v1', JSON.stringify({ v: 1, entries: [entry, { ...entry, id: 'e2', initials: 'MAX', km: 120.5, at: '2027-01-05T12:05:00.000Z' }] }));
    page.runIntervals();
    text = page.frame();
    expect(text).toContain('MAX');
    expect(text).toContain('NEW: MAX REACHED 120.5 KM');

    // A click on the second screen only toggles fullscreen.
    page.click(960, 540);
    expect(page.fullscreenCalls).toBe(1);
  });
});
