import { formatKm, STAGE } from '../core/balance.ts';
import type { BoardEntry } from '../core/leaderboard.ts';
import { ANONYMOUS } from '../core/leaderboard.ts';
import { panel, pulse, text } from './draw.ts';
import { drawBoardRows, GAME_TITLE } from './scenes.ts';
import { drawSky } from './sky.ts';
import { C, type Ctx } from './theme.ts';

export interface BoardScreenState {
  entries: readonly BoardEntry[];
  eventLabel: string;
  now: number;
  /** The most recently saved run and when this screen first saw it, for the "new" banner. */
  newestId: string | null;
  newestAt: number;
}

const BANNER_MS = 20000;

/**
 * The second-screen leaderboard: a display for a TV facing the crowd.
 * It only reads the board; all input happens on the game screen.
 */
export function renderBoardScreen(ctx: Ctx, s: BoardScreenState): void {
  const best = s.entries[0];
  // The sky sits at the altitude of the top score: the board shows how high the day has gone.
  drawSky(ctx, best ? best.km : 0, s.now);

  text(ctx, GAME_TITLE, 110, 104, { size: 92, weight: 900, align: 'left', spacing: 8 });
  text(ctx, 'LEADERBOARD', 114, 182, { size: 38, weight: 800, color: C.cyan, align: 'left', spacing: 12 });
  if (s.eventLabel) {
    text(ctx, s.eventLabel.toUpperCase(), STAGE.w - 110, 104, { size: 44, weight: 900, color: C.dim, align: 'right', spacing: 4 });
  }
  text(ctx, 'REACH 100 KM TO HIT SPACE', STAGE.w - 110, 180, { size: 30, weight: 800, color: C.amber, align: 'right', spacing: 4 });

  const fresh = s.newestId !== null && s.now - s.newestAt < BANNER_MS;
  drawBoardRows(ctx, s.entries, {
    x: 110,
    y: 244,
    w: STAGE.w - 220,
    rowH: 76,
    rows: 10,
    highlightId: fresh ? s.newestId : null,
    now: s.now,
  });

  if (s.entries.length === 0) {
    const r = { x: STAGE.w / 2 - 520, y: 470, w: 1040, h: 200 };
    panel(ctx, r, 36, C.panelStrong, C.line);
    text(ctx, 'NO SCORES YET', STAGE.w / 2, r.y + 76, { size: 64, weight: 900, spacing: 6 });
    text(ctx, 'STEP UP AND SET THE FIRST ONE', STAGE.w / 2, r.y + 146, { size: 34, weight: 800, color: C.cyan, spacing: 5, alpha: 0.6 + 0.4 * pulse(s.now, 1400) });
    return;
  }

  if (fresh) {
    const e = s.entries.find((x) => x.id === s.newestId);
    if (e) {
      const rank = s.entries.indexOf(e) + 1;
      const who = e.initials === ANONYMOUS ? 'A NEW PILOT' : e.initials;
      text(ctx, `NEW: ${who} REACHED ${formatKm(e.km)} KM  ·  #${rank}`, STAGE.w / 2, 1042, {
        size: 34,
        weight: 900,
        color: C.cyan,
        spacing: 4,
        alpha: 0.6 + 0.4 * pulse(s.now, 1000),
      });
    }
  }
}
