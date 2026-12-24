import { BALANCE, FIELD, formatKm, SPACE_KM, STAGE, TIERS, tierIndex } from '../core/balance.ts';
import type { FlickDrill } from '../core/flick.ts';
import { DRILL_ORDER, type Game } from '../core/game.ts';
import {
  DELETE_KEY,
  INITIALS_KEYS,
  INITIALS_OK,
  INITIALS_SKIP,
  INITIALS_SLOTS,
  OPERATOR_BUTTON_IDS,
  OPERATOR_PANEL,
  type OperatorButtonId,
  operatorButtonRect,
} from '../core/layout.ts';
import { ANONYMOUS, type BoardEntry } from '../core/leaderboard.ts';
import type { ReactionDrill } from '../core/reaction.ts';
import type { TrackingDrill } from '../core/tracking.ts';
import { clamp, type DrillKind, inRect, type Rect, type Vec } from '../core/types.ts';
import { circle, easeOutCubic, panel, pulse, roundRect, text } from './draw.ts';
import type { Fx } from './fx.ts';
import { drawSky } from './sky.ts';
import { C, type Ctx } from './theme.ts';

export const GAME_TITLE = 'SKILL CEILING';

export const DRILL_INFO: Record<DrillKind, { name: string; hint: string; skill: string; length: string }> = {
  reaction: { name: 'LIFTOFF', hint: 'WAIT FOR GREEN. THEN CLICK!', skill: 'REACTION', length: '5 SIGNALS' },
  flick: { name: 'CLIMB', hint: 'CLICK EVERY TARGET. FAST!', skill: 'FLICK AIM', length: '20 SECONDS' },
  tracking: { name: 'SLIPSTREAM', hint: 'KEEP YOUR CURSOR INSIDE THE RING', skill: 'TRACKING', length: '18 SECONDS' },
};

export interface RenderOpts {
  version?: string;
  fps?: number;
  /** Draw the in-game cursor. On by default; the page hides the system cursor. */
  cursor?: boolean;
}

const CENTER: Vec = { x: FIELD.x + FIELD.w / 2, y: FIELD.y + FIELD.h / 2 };
const ALT = { x: 172, yBottom: 950, yTop: 222, maxKm: 130 };

function tierName(km: number): string {
  return (TIERS[tierIndex(km)] as (typeof TIERS)[number]).name;
}

function altY(km: number): number {
  return ALT.yBottom - (ALT.yBottom - ALT.yTop) * clamp(km / ALT.maxKm, 0, 1);
}

/** Draw one full frame of the game onto a 1920 x 1080 logical stage. */
export function renderGame(ctx: Ctx, game: Game, fx: Fx, opts: RenderOpts = {}): void {
  const now = game.now;
  const skyTarget =
    game.screen === 'attract' && game.demo ? game.demo.altitudeKm : game.screen === 'operator' ? 0 : game.altitudeKm;
  drawSky(ctx, fx.followSky(skyTarget, now), now);

  switch (game.screen) {
    case 'attract':
      drawAttract(ctx, game);
      break;
    case 'brief':
    case 'drill':
      drawRun(ctx, game, fx);
      break;
    case 'results':
      drawResults(ctx, game);
      break;
    case 'initials':
      drawInitials(ctx, game);
      break;
    case 'board':
      drawBoardScreen(ctx, game);
      break;
    case 'operator':
      drawOperator(ctx, game, opts);
      break;
  }
  if (opts.cursor !== false) drawCursor(ctx, game.pointer, game.screen === 'drill');
}

// ------------------------------------------------------------------ shared pieces

function drawCursor(ctx: Ctx, p: Vec, crosshair: boolean): void {
  ctx.save();
  ctx.lineCap = 'round';
  for (const pass of [0, 1] as const) {
    ctx.strokeStyle = pass === 0 ? 'rgba(3,10,24,0.75)' : C.white;
    ctx.lineWidth = pass === 0 ? 8 : 3.5;
    circle(ctx, p.x, p.y, crosshair ? 13 : 11);
    ctx.stroke();
    if (crosshair) {
      ctx.beginPath();
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        ctx.moveTo(p.x + dx * 19, p.y + dy * 19);
        ctx.lineTo(p.x + dx * 30, p.y + dy * 30);
      }
      ctx.stroke();
    }
  }
  ctx.fillStyle = crosshair ? C.pink : C.white;
  circle(ctx, p.x, p.y, 3.5);
  ctx.fill();
  ctx.restore();
}

function drawAltimeter(ctx: Ctx, km: number, best: BoardEntry | null): void {
  const x = ALT.x;
  ctx.save();
  // Track.
  roundRect(ctx, { x: x - 9, y: ALT.yTop - 9, w: 18, h: ALT.yBottom - ALT.yTop + 18 }, 9);
  ctx.fillStyle = 'rgba(6,16,31,0.45)';
  ctx.fill();
  ctx.strokeStyle = C.line;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Filled part.
  const y = altY(km);
  const fill = ctx.createLinearGradient(0, ALT.yBottom, 0, ALT.yTop);
  fill.addColorStop(0, '#55d6ff');
  fill.addColorStop(0.75, '#a99bff');
  fill.addColorStop(1, '#ffbf47');
  roundRect(ctx, { x: x - 5, y, w: 10, h: ALT.yBottom - y + 5 }, 5);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();

  // Layer boundaries.
  for (const tier of TIERS) {
    if (tier.minKm === 0) continue;
    const ty = altY(tier.minKm);
    const space = tier.minKm === SPACE_KM;
    ctx.save();
    ctx.strokeStyle = space ? C.amber : C.faint;
    ctx.lineWidth = space ? 3 : 2;
    ctx.beginPath();
    ctx.moveTo(x - 26, ty);
    ctx.lineTo(x + 26, ty);
    ctx.stroke();
    ctx.restore();
    text(ctx, String(tier.minKm), x - 38, ty, { size: 26, weight: 700, color: space ? C.amber : C.dim, align: 'right' });
    if (space) text(ctx, 'SPACE', x - 38, ty - 30, { size: 22, weight: 800, color: C.amber, align: 'right', spacing: 2 });
  }
  text(ctx, 'KM', x, ALT.yTop - 36, { size: 22, weight: 800, color: C.dim, spacing: 2 });

  // The score to beat.
  if (best) {
    const by = altY(best.km);
    ctx.save();
    ctx.fillStyle = C.amber;
    ctx.beginPath();
    ctx.moveTo(x + 14, by);
    ctx.lineTo(x + 30, by - 10);
    ctx.lineTo(x + 30, by + 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    text(ctx, 'TOP', x + 38, by - 13, { size: 18, weight: 800, color: C.amber, align: 'left', spacing: 1 });
    text(ctx, formatKm(best.km), x + 38, by + 11, { size: 22, weight: 800, color: C.amber, align: 'left' });
  }

  // You.
  ctx.save();
  ctx.shadowColor = 'rgba(85,214,255,0.9)';
  ctx.shadowBlur = 18;
  ctx.fillStyle = C.white;
  circle(ctx, x, y, 11);
  ctx.fill();
  ctx.restore();
}

function drawFieldFrame(ctx: Ctx): void {
  ctx.save();
  roundRect(ctx, { x: FIELD.x - 12, y: FIELD.y - 12, w: FIELD.w + 24, h: FIELD.h + 24 }, 30);
  ctx.fillStyle = 'rgba(6,16,31,0.30)';
  ctx.fill();
  ctx.strokeStyle = C.line;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function drawHud(ctx: Ctx, game: Game): void {
  const km = game.altitudeKm;
  const d = game.drill;
  const idx = clamp(game.drillIndex, 0, DRILL_ORDER.length - 1);
  if (d) {
    text(ctx, `DRILL ${idx + 1} / ${DRILL_ORDER.length}`, FIELD.x, 62, { size: 30, weight: 700, color: C.dim, align: 'left', spacing: 3 });
    text(ctx, DRILL_INFO[d.kind].name, FIELD.x, 118, { size: 60, weight: 900, align: 'left', spacing: 2 });
  }
  // Altitude: the score.
  const num = formatKm(km);
  ctx.save();
  ctx.font = `800 112px "Inter", "Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif`;
  const w = ctx.measureText(num).width;
  ctx.restore();
  text(ctx, num, CENTER.x - 34, 88, { size: 112, weight: 800 });
  text(ctx, 'KM', CENTER.x - 34 + w / 2 + 14, 104, { size: 44, weight: 800, color: C.dim, align: 'left' });
  text(ctx, tierName(km), CENTER.x, 160, { size: 28, weight: 800, color: C.cyan, spacing: 5 });
}

function drawTimeBar(ctx: Ctx, progress: number): void {
  const r: Rect = { x: FIELD.x + FIELD.w - 360, y: 108, w: 360, h: 18 };
  ctx.save();
  roundRect(ctx, r, 9);
  ctx.fillStyle = 'rgba(6,16,31,0.5)';
  ctx.fill();
  const left = 1 - clamp(progress, 0, 1);
  if (left > 0.004) {
    roundRect(ctx, { x: r.x, y: r.y, w: Math.max(18, r.w * left), h: r.h }, 9);
    ctx.fillStyle = left < 0.2 ? C.amber : C.cyan;
    ctx.fill();
  }
  ctx.restore();
}

// ------------------------------------------------------------------ drills

function drawReaction(ctx: Ctx, d: ReactionDrill, now: number): void {
  const R = 178;
  const { x, y } = CENTER;
  const t = now - d.phaseStart;

  // Round pips.
  const total = d.totalRounds;
  for (let i = 0; i < total; i++) {
    const px = FIELD.x + FIELD.w - 24 - (total - 1 - i) * 52;
    const round = d.rounds[i];
    ctx.save();
    circle(ctx, px, 100, 17);
    if (round) {
      ctx.fillStyle = round.outcome === 'ok' ? C.green : round.outcome === 'falseStart' ? C.pink : C.amber;
      ctx.fill();
    } else {
      ctx.strokeStyle = i === d.rounds.length ? C.white : C.faint;
      ctx.lineWidth = 4;
      ctx.stroke();
    }
    ctx.restore();
  }
  text(ctx, 'SIGNALS', FIELD.x + FIELD.w, 56, { size: 24, weight: 700, color: C.dim, align: 'right', spacing: 3 });

  ctx.save();
  if (d.phase === 'waiting') {
    const breathe = 1 + 0.02 * Math.sin(now / 240);
    circle(ctx, x, y, R * breathe);
    ctx.fillStyle = 'rgba(255,191,71,0.14)';
    ctx.fill();
    ctx.lineWidth = 16;
    ctx.strokeStyle = C.amber;
    ctx.stroke();
    ctx.restore();
    text(ctx, 'WAIT', x, y, { size: 84, weight: 900, color: C.amber, spacing: 6 });
    text(ctx, 'CLICK WHEN IT TURNS GREEN', x, y + R + 72, { size: 36, weight: 700, color: C.dim, spacing: 3 });
    return;
  }
  if (d.phase === 'go') {
    ctx.shadowColor = 'rgba(92,242,165,0.9)';
    ctx.shadowBlur = 60;
    circle(ctx, x, y, R + 10 * easeOutCubic(t / 160));
    ctx.fillStyle = C.green;
    ctx.fill();
    ctx.restore();
    text(ctx, 'GO!', x, y + 4, { size: 150, weight: 900, color: C.ink, shadow: false });
    text(ctx, 'CLICK!', x, y + R + 72, { size: 44, weight: 900, color: C.green, spacing: 6 });
    return;
  }
  // Feedback (also shown for the last moment after the final round).
  const last = d.last;
  const good = last?.outcome === 'ok';
  const color = good ? C.green : last?.outcome === 'falseStart' ? C.pink : C.amber;
  circle(ctx, x, y, R);
  ctx.fillStyle = 'rgba(6,16,31,0.35)';
  ctx.fill();
  ctx.lineWidth = 12;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.restore();
  if (last && good && last.ms !== null) {
    text(ctx, `${Math.round(last.ms)}`, x, y - 16, { size: 120, weight: 900 });
    text(ctx, 'MS', x, y + 66, { size: 40, weight: 800, color: C.dim, spacing: 4 });
    text(ctx, `+${formatKm(last.km)} KM`, x, y + R + 72, { size: 52, weight: 900, color: C.green });
  } else if (last?.outcome === 'falseStart') {
    text(ctx, 'TOO', x, y - 42, { size: 80, weight: 900, color: C.pink, spacing: 4 });
    text(ctx, 'EARLY', x, y + 46, { size: 80, weight: 900, color: C.pink, spacing: 4 });
    text(ctx, 'WAIT FOR THE GREEN LIGHT', x, y + R + 72, { size: 36, weight: 700, color: C.dim, spacing: 3 });
  } else {
    text(ctx, 'TOO', x, y - 42, { size: 80, weight: 900, color: C.amber, spacing: 4 });
    text(ctx, 'SLOW', x, y + 46, { size: 80, weight: 900, color: C.amber, spacing: 4 });
  }
}

function drawFlick(ctx: Ctx, d: FlickDrill, now: number): void {
  drawTimeBar(ctx, d.progress(now));
  const right = FIELD.x + FIELD.w;
  text(ctx, `${d.hits} HITS`, right, 62, { size: 34, weight: 800, align: 'right', spacing: 2 });
  if (d.combo >= 2) {
    text(ctx, `COMBO ×${d.combo}`, right, 160, { size: 32, weight: 900, color: d.combo >= 5 ? C.amber : C.cyan, align: 'right', spacing: 2 });
  }

  const tg = d.target;
  if (!tg) return;
  const age = now - tg.bornAt;
  const pop = 0.55 + 0.45 * easeOutCubic(age / 90);
  const r = tg.r * pop;
  const life = clamp(1 - age / BALANCE.flick.targetLifeMs, 0, 1);

  ctx.save();
  ctx.shadowColor = 'rgba(85,214,255,0.8)';
  ctx.shadowBlur = 30;
  circle(ctx, tg.x, tg.y, r);
  ctx.fillStyle = 'rgba(85,214,255,0.30)';
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = 6;
  ctx.strokeStyle = C.white;
  ctx.stroke();
  circle(ctx, tg.x, tg.y, r * 0.58);
  ctx.lineWidth = 4;
  ctx.strokeStyle = C.cyan;
  ctx.stroke();
  circle(ctx, tg.x, tg.y, r * 0.24);
  ctx.fillStyle = C.white;
  ctx.fill();
  // Time left on this target.
  ctx.beginPath();
  ctx.arc(tg.x, tg.y, r + 13, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * life);
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.strokeStyle = life < 0.3 ? C.amber : 'rgba(255,255,255,0.75)';
  ctx.stroke();
  ctx.restore();
}

function drawTracking(ctx: Ctx, d: TrackingDrill, now: number): void {
  drawTimeBar(ctx, d.progress(now));
  const right = FIELD.x + FIELD.w;
  const pct = Math.round(d.onTargetRatio(now) * 100);
  text(ctx, `ON TARGET ${pct}%`, right, 62, { size: 34, weight: 800, align: 'right', spacing: 2 });
  const mult = d.streakMult();
  if (d.inside && mult >= 1.05) {
    text(ctx, `STREAK ×${mult.toFixed(1)}`, right, 160, { size: 32, weight: 900, color: C.green, align: 'right', spacing: 2 });
  }

  ctx.save();
  // Trail.
  d.trail.forEach((p, i) => {
    const a = (i + 1) / (d.trail.length + 1);
    ctx.globalAlpha = a * 0.22;
    ctx.fillStyle = d.inside ? C.green : C.amber;
    circle(ctx, p.x, p.y, d.r * (0.35 + 0.5 * a));
    ctx.fill();
  });
  ctx.globalAlpha = 1;
  const color = d.inside ? C.green : C.amber;
  ctx.shadowColor = d.inside ? 'rgba(92,242,165,0.9)' : 'rgba(255,191,71,0.7)';
  ctx.shadowBlur = d.inside ? 40 : 18;
  circle(ctx, d.pos.x, d.pos.y, d.r);
  ctx.fillStyle = d.inside ? 'rgba(92,242,165,0.22)' : 'rgba(255,191,71,0.10)';
  ctx.fill();
  ctx.lineWidth = 9;
  ctx.strokeStyle = color;
  if (!d.inside) ctx.setLineDash([22, 16]);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.shadowBlur = 0;
  // Streak meter round the ring.
  if (d.inside) {
    const ramp = Math.min(1, d.streakMs / BALANCE.tracking.streakRampMs);
    ctx.beginPath();
    ctx.arc(d.pos.x, d.pos.y, d.r + 16, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ramp);
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.strokeStyle = C.white;
    ctx.stroke();
  }
  circle(ctx, d.pos.x, d.pos.y, 6);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
  if (!d.inside) {
    text(ctx, 'GET INSIDE', d.pos.x, d.pos.y - d.r - 34, { size: 30, weight: 900, color: C.amber, spacing: 3 });
  }
}

function drawBrief(ctx: Ctx, game: Game): void {
  const d = game.drill;
  if (!d) return;
  const info = DRILL_INFO[d.kind];
  const idx = game.drillIndex;
  const t = clamp((game.now - game.screenStart) / BALANCE.brief.durationMs, 0, 1);
  const card: Rect = { x: CENTER.x - 520, y: CENTER.y - 270, w: 1040, h: 540 };
  const slide = (1 - easeOutCubic(t * 6)) * 60;

  ctx.save();
  ctx.translate(0, slide);
  ctx.globalAlpha = easeOutCubic(t * 6);
  panel(ctx, card, 40, C.panelStrong, C.line);
  text(ctx, `DRILL ${idx + 1} OF ${DRILL_ORDER.length}  ·  ${info.skill}`, CENTER.x, card.y + 74, { size: 32, weight: 700, color: C.dim, spacing: 5 });
  text(ctx, info.name, CENTER.x, card.y + 190, { size: 136, weight: 900, spacing: 6 });
  text(ctx, info.hint, CENTER.x, card.y + 318, { size: 50, weight: 800, color: C.cyan, spacing: 2 });

  const prev = idx > 0 ? game.drills[idx - 1] : null;
  if (prev) {
    text(ctx, `${DRILL_INFO[prev.kind].name}  +${formatKm(prev.gainedKm)} KM`, CENTER.x, card.y + 404, { size: 36, weight: 800, color: C.green, spacing: 2 });
  } else {
    text(ctx, `${info.length}  ·  CLICK ANYWHERE`, CENTER.x, card.y + 404, { size: 34, weight: 700, color: C.dim, spacing: 3 });
  }

  // Countdown bar.
  const bar: Rect = { x: card.x + 120, y: card.y + card.h - 62, w: card.w - 240, h: 14 };
  roundRect(ctx, bar, 7);
  ctx.fillStyle = C.ghost;
  ctx.fill();
  roundRect(ctx, { x: bar.x, y: bar.y, w: Math.max(14, bar.w * (1 - t)), h: bar.h }, 7);
  ctx.fillStyle = C.cyan;
  ctx.fill();
  ctx.restore();
}

/** HUD, altimeter and whichever drill (or instruction card) is on screen. Also used for the attract demo. */
function drawRun(ctx: Ctx, game: Game, fx: Fx | null): void {
  drawFieldFrame(ctx);
  drawAltimeter(ctx, game.altitudeKm, game.board.best());
  drawHud(ctx, game);
  const d = game.drill;
  if (game.screen === 'drill' && d) {
    if (d.kind === 'reaction') drawReaction(ctx, d, game.now);
    else if (d.kind === 'flick') drawFlick(ctx, d, game.now);
    else drawTracking(ctx, d, game.now);
    fx?.draw(ctx, game.now);
  } else if (game.screen === 'brief') {
    drawBrief(ctx, game);
  }
}

// ------------------------------------------------------------------ attract

const PREVIEW = { scale: 0.48, x: 499, y: 318 };

function drawAttract(ctx: Ctx, game: Game): void {
  const now = game.now;
  const demo = game.demo;

  // A light veil so the menu text stays readable over a bright daytime sky.
  ctx.save();
  ctx.fillStyle = 'rgba(3,10,24,0.26)';
  ctx.fillRect(0, 0, STAGE.w, STAGE.h);
  ctx.restore();

  text(ctx, GAME_TITLE, STAGE.w / 2, 146, { size: 164, weight: 900, spacing: 10 });
  text(ctx, 'HOW HIGH CAN YOUR AIM TAKE YOU?', STAGE.w / 2, 258, { size: 42, weight: 800, color: C.cyan, spacing: 6 });
  if (game.settings.eventLabel) {
    text(ctx, game.settings.eventLabel.toUpperCase(), STAGE.w - 60, 54, { size: 28, weight: 800, color: C.dim, align: 'right', spacing: 3 });
  }

  // The self-playing demo in a framed "screen".
  const pw = STAGE.w * PREVIEW.scale;
  const ph = STAGE.h * PREVIEW.scale;
  const frame: Rect = { x: PREVIEW.x, y: PREVIEW.y, w: pw, h: ph };
  ctx.save();
  roundRect(ctx, frame, 26);
  ctx.fillStyle = 'rgba(6,16,31,0.38)';
  ctx.fill();
  ctx.clip();
  if (demo && demo.inRun) {
    ctx.translate(frame.x, frame.y);
    ctx.scale(PREVIEW.scale, PREVIEW.scale);
    drawRun(ctx, demo, null);
    if (game.demoBot && demo.screen === 'drill') drawCursor(ctx, game.demoBot.cursor, true);
  }
  ctx.restore();
  ctx.save();
  roundRect(ctx, frame, 26);
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.stroke();
  ctx.restore();
  // "DEMO" tag.
  const tag: Rect = { x: frame.x + 22, y: frame.y + ph - 62, w: 118, h: 42 };
  panel(ctx, tag, 21, 'rgba(6,16,31,0.8)', null);
  text(ctx, 'DEMO', tag.x + tag.w / 2, tag.y + tag.h / 2 + 1, { size: 22, weight: 800, color: C.amber, spacing: 4, shadow: false });

  // Left: how to play.
  const lx = 60;
  const lw = 400;
  text(ctx, 'THREE DRILLS', lx, PREVIEW.y + 18, { size: 28, weight: 800, color: C.dim, align: 'left', spacing: 4 });
  DRILL_ORDER.forEach((kind, i) => {
    const info = DRILL_INFO[kind];
    const active = demo?.drill?.kind === kind && demo.inRun;
    const r: Rect = { x: lx, y: PREVIEW.y + 52 + i * 156, w: lw, h: 140 };
    panel(ctx, r, 24, active ? 'rgba(85,214,255,0.22)' : C.panel, active ? C.cyan : C.line);
    ctx.save();
    circle(ctx, r.x + 62, r.y + r.h / 2, 34);
    ctx.fillStyle = active ? C.cyan : C.ghost;
    ctx.fill();
    ctx.restore();
    text(ctx, String(i + 1), r.x + 62, r.y + r.h / 2 + 2, { size: 40, weight: 900, color: active ? C.ink : C.white, shadow: false });
    text(ctx, info.name, r.x + 118, r.y + 50, { size: 35, weight: 900, align: 'left', spacing: 1 });
    text(ctx, info.skill, r.x + 118, r.y + 96, { size: 26, weight: 700, color: C.dim, align: 'left', spacing: 3 });
  });

  // Right: the board.
  const rx = STAGE.w - 60 - lw;
  text(ctx, 'TOP PILOTS', rx, PREVIEW.y + 18, { size: 28, weight: 800, color: C.dim, align: 'left', spacing: 4 });
  const top = game.board.top(5);
  const boardRect: Rect = { x: rx, y: PREVIEW.y + 52, w: lw, h: 452 };
  panel(ctx, boardRect, 24);
  if (top.length === 0) {
    text(ctx, 'NO SCORES YET', rx + lw / 2, boardRect.y + 190, { size: 34, weight: 900, spacing: 3 });
    text(ctx, 'BE THE FIRST', rx + lw / 2, boardRect.y + 244, { size: 30, weight: 800, color: C.cyan, spacing: 3 });
    text(ctx, 'ON THE BOARD', rx + lw / 2, boardRect.y + 286, { size: 30, weight: 800, color: C.cyan, spacing: 3 });
  } else {
    top.forEach((e, i) => {
      const y = boardRect.y + 58 + i * 84;
      text(ctx, String(i + 1), rx + 44, y, { size: 34, weight: 900, color: i === 0 ? C.amber : C.dim });
      text(ctx, e.initials, rx + 92, y, { size: 42, weight: 900, align: 'left', spacing: 4, color: i === 0 ? C.amber : C.white });
      text(ctx, formatKm(e.km), rx + lw - 28, y, { size: 40, weight: 800, align: 'right', color: i === 0 ? C.amber : C.white });
      if (i < top.length - 1) {
        ctx.save();
        ctx.strokeStyle = C.ghost;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(rx + 24, y + 42);
        ctx.lineTo(rx + lw - 24, y + 42);
        ctx.stroke();
        ctx.restore();
      }
    });
  }

  // Call to action.
  const p = pulse(now, 1400);
  const cta: Rect = { x: STAGE.w / 2 - 470 - p * 8, y: 874 - p * 3, w: 940 + p * 16, h: 116 + p * 6 };
  ctx.save();
  ctx.shadowColor = 'rgba(85,214,255,0.85)';
  ctx.shadowBlur = 30 + 30 * p;
  roundRect(ctx, cta, cta.h / 2);
  ctx.fillStyle = C.white;
  ctx.fill();
  ctx.restore();
  text(ctx, 'CLICK ANYWHERE TO PLAY', STAGE.w / 2, 934, { size: 58, weight: 900, color: C.ink, spacing: 4, shadow: false });
  text(ctx, 'ABOUT 60 SECONDS  ·  MOUSE ONLY  ·  REACH 100 KM TO HIT SPACE', STAGE.w / 2, 1034, { size: 28, weight: 700, color: C.dim, spacing: 3 });

  // Operator hold feedback.
  if (game.cornerHoldStart !== null) {
    const hold = clamp((now - game.cornerHoldStart) / BALANCE.ui.operatorHoldMs, 0, 1);
    ctx.save();
    ctx.beginPath();
    ctx.arc(60, 60, 34, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * hold);
    ctx.lineWidth = 8;
    ctx.strokeStyle = C.amber;
    ctx.stroke();
    ctx.restore();
  }
}

// ------------------------------------------------------------------ results

function statCard(ctx: Ctx, r: Rect, title: string, km: number, lines: string[], reveal: number): void {
  ctx.save();
  ctx.globalAlpha = reveal;
  ctx.translate(0, (1 - reveal) * 40);
  panel(ctx, r, 28);
  text(ctx, title, r.x + 36, r.y + 52, { size: 34, weight: 900, align: 'left', spacing: 3 });
  text(ctx, `+${formatKm(km)}`, r.x + r.w - 36, r.y + 54, { size: 44, weight: 900, color: C.green, align: 'right' });
  lines.forEach((line, i) => {
    text(ctx, line, r.x + 36, r.y + 122 + i * 46, { size: 30, weight: 700, color: C.dim, align: 'left', spacing: 1 });
  });
  ctx.restore();
}

function drawResults(ctx: Ctx, game: Game): void {
  const s = game.summary;
  if (!s) return;
  const t = game.now - game.screenStart;
  const count = easeOutCubic(t / 1500);
  const shown = s.km * count;
  const tier = TIERS[s.tier] as (typeof TIERS)[number];
  const cx = STAGE.w / 2;

  text(ctx, 'YOU REACHED', cx, 108, { size: 40, weight: 800, color: C.dim, spacing: 8 });
  const num = formatKm(shown);
  ctx.save();
  ctx.font = `900 230px "Inter", "Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif`;
  const w = ctx.measureText(num).width;
  ctx.restore();
  text(ctx, num, cx - 60, 268, { size: 230, weight: 900 });
  text(ctx, 'KM', cx - 60 + w / 2 + 24, 306, { size: 84, weight: 900, color: C.dim, align: 'left' });

  const reveal = clamp((t - 1300) / 400, 0, 1);
  const inSpace = s.km >= SPACE_KM;
  text(ctx, tier.name, cx, 428, { size: 66, weight: 900, color: inSpace ? C.amber : C.cyan, spacing: 10, alpha: reveal });
  const title = tier.title.toUpperCase();
  text(ctx, inSpace ? `${title}  ·  YOU MADE IT TO SPACE!` : `${title}  ·  ${formatKm(SPACE_KM - s.km)} KM SHORT OF SPACE`, cx, 496, {
    size: 34,
    weight: 700,
    color: C.dim,
    spacing: 3,
    alpha: reveal,
  });

  const st = s.stats;
  const cardW = 540;
  const gap = 36;
  const x0 = cx - (cardW * 3 + gap * 2) / 2;
  const cy = 566;
  const ch = 250;
  const rv = (i: number) => easeOutCubic(clamp((t - 1700 - i * 180) / 400, 0, 1));
  statCard(
    ctx,
    { x: x0, y: cy, w: cardW, h: ch },
    DRILL_INFO.reaction.name,
    st.reactionKm,
    [
      st.reactionAvgMs === null ? 'NO CLEAN REACTIONS' : `${Math.round(st.reactionAvgMs)} MS AVERAGE REACTION`,
      st.falseStarts === 0 ? 'NO FALSE STARTS' : `${st.falseStarts} FALSE START${st.falseStarts === 1 ? '' : 'S'}`,
    ],
    rv(0),
  );
  statCard(
    ctx,
    { x: x0 + cardW + gap, y: cy, w: cardW, h: ch },
    DRILL_INFO.flick.name,
    st.flickKm,
    [`${st.flickHits} HITS  ·  ${Math.round(st.flickAccuracy * 100)}% ACCURACY`, `BEST COMBO ×${st.flickMaxCombo}`],
    rv(1),
  );
  statCard(
    ctx,
    { x: x0 + (cardW + gap) * 2, y: cy, w: cardW, h: ch },
    DRILL_INFO.tracking.name,
    st.trackingKm,
    [`${Math.round(st.trackingRatio * 100)}% OF THE TIME ON TARGET`, `LONGEST HOLD ${(st.trackingBestStreakMs / 1000).toFixed(1)} S`],
    rv(2),
  );

  const late = clamp((t - 2400) / 400, 0, 1);
  const rankLine = s.rank === 1 ? 'NEW TOP SCORE!' : s.rank <= BALANCE.leaderboard.keep ? `THAT IS #${s.rank} ON THE BOARD` : 'KEEP CLIMBING';
  text(ctx, rankLine, cx, 884, { size: 52, weight: 900, color: C.amber, spacing: 4, alpha: late });
  text(ctx, 'CLICK TO ENTER YOUR INITIALS', cx, 978, { size: 40, weight: 800, spacing: 4, alpha: late * (0.55 + 0.45 * pulse(game.now, 1200)) });
}

// ------------------------------------------------------------------ initials

function drawButton(ctx: Ctx, r: Rect, label: string, o: { hover: boolean; primary?: boolean; disabled?: boolean; size?: number; fill?: number }): void {
  ctx.save();
  roundRect(ctx, r, 22);
  const base = o.primary ? (o.disabled ? 'rgba(255,255,255,0.18)' : C.white) : o.hover ? 'rgba(85,214,255,0.30)' : C.panel;
  ctx.fillStyle = base;
  ctx.fill();
  if (o.fill !== undefined && o.fill > 0) {
    ctx.save();
    roundRect(ctx, r, 22);
    ctx.clip();
    ctx.fillStyle = 'rgba(255,93,143,0.75)';
    ctx.fillRect(r.x, r.y, r.w * clamp(o.fill, 0, 1), r.h);
    ctx.restore();
  }
  ctx.lineWidth = o.hover && !o.primary ? 4 : 2;
  ctx.strokeStyle = o.hover && !o.primary ? C.cyan : C.line;
  ctx.stroke();
  ctx.restore();
  text(ctx, label, r.x + r.w / 2, r.y + r.h / 2 + 2, {
    size: o.size ?? 52,
    weight: 900,
    color: o.primary ? (o.disabled ? C.dim : C.ink) : C.white,
    shadow: !o.primary,
    spacing: 2,
  });
}

function drawInitials(ctx: Ctx, game: Game): void {
  const s = game.summary;
  const cx = STAGE.w / 2;
  text(ctx, 'ENTER YOUR INITIALS', cx, 96, { size: 64, weight: 900, spacing: 8 });
  if (s) {
    text(ctx, `${formatKm(s.km)} KM  ·  ${tierName(s.km)}`, cx, 168, { size: 36, weight: 800, color: C.cyan, spacing: 4 });
  }

  INITIALS_SLOTS.forEach((r, i) => {
    const ch = game.initials[i];
    const current = i === game.initials.length;
    panel(ctx, r, 24, C.panelStrong, current ? C.cyan : C.line);
    if (ch) text(ctx, ch, r.x + r.w / 2, r.y + r.h / 2 + 4, { size: 124, weight: 900 });
    else if (current && pulse(game.now, 900) > 0.5) {
      ctx.save();
      ctx.fillStyle = C.cyan;
      ctx.fillRect(r.x + 36, r.y + r.h - 34, r.w - 72, 8);
      ctx.restore();
    }
  });

  if (game.now - game.initialsRefusedAt < 2200) {
    text(ctx, 'TRY DIFFERENT INITIALS', cx, 426, { size: 30, weight: 900, color: C.pink, spacing: 4 });
  }

  for (const k of INITIALS_KEYS) {
    const hover = inRect(game.pointer, k.rect);
    drawButton(ctx, k.rect, k.id === DELETE_KEY ? '⌫' : k.label, { hover, size: k.id === DELETE_KEY ? 50 : 58 });
  }
  drawButton(ctx, INITIALS_SKIP.rect, 'SKIP', { hover: inRect(game.pointer, INITIALS_SKIP.rect), size: 44 });
  drawButton(ctx, INITIALS_OK.rect, 'SAVE', { hover: false, primary: true, disabled: game.initials.length !== 3, size: 48 });
}

// ------------------------------------------------------------------ board

export interface BoardRowsOpts {
  x: number;
  y: number;
  w: number;
  rowH: number;
  rows: number;
  highlightId: string | null;
  now: number;
}

/** Leaderboard rows. Shared by the in-game board screen and the second-screen board. */
export function drawBoardRows(ctx: Ctx, entries: readonly BoardEntry[], o: BoardRowsOpts): void {
  const size = Math.round(o.rowH * 0.52);
  for (let i = 0; i < o.rows; i++) {
    const e = entries[i];
    const r: Rect = { x: o.x, y: o.y + i * o.rowH, w: o.w, h: o.rowH - 10 };
    const mine = e !== undefined && e.id === o.highlightId;
    panel(ctx, r, 18, mine ? 'rgba(85,214,255,0.30)' : i % 2 === 0 ? C.panel : 'rgba(6,16,31,0.48)', mine ? C.cyan : null);
    const cy = r.y + r.h / 2 + 2;
    const color = i === 0 && e ? C.amber : C.white;
    text(ctx, String(i + 1), r.x + 56, cy, { size: size * 0.9, weight: 900, color: e ? color : C.faint });
    if (!e) {
      text(ctx, '· · ·', r.x + 120, cy, { size, weight: 900, color: C.faint, align: 'left' });
      continue;
    }
    text(ctx, e.initials === ANONYMOUS ? '· · ·' : e.initials, r.x + 120, cy, { size, weight: 900, color, align: 'left', spacing: 6 });
    text(ctx, (TIERS[e.tier] as (typeof TIERS)[number]).name, r.x + r.w * 0.36, cy, { size: size * 0.56, weight: 800, color: C.dim, align: 'left', spacing: 4 });
    text(ctx, formatKm(e.km), r.x + r.w - 110, cy, { size, weight: 900, color, align: 'right' });
    text(ctx, 'KM', r.x + r.w - 36, cy + size * 0.1, { size: size * 0.5, weight: 800, color: C.dim, align: 'right' });
  }
}

function drawBoardScreen(ctx: Ctx, game: Game): void {
  const cx = STAGE.w / 2;
  text(ctx, 'LEADERBOARD', cx, 100, { size: 76, weight: 900, spacing: 12 });
  const rank = game.lastRank;
  const sub = rank === 0 ? 'NOT ON THE BOARD THIS TIME. GO AGAIN!' : rank === 1 ? 'YOU ARE THE ONE TO BEAT' : `YOU ARE #${rank}`;
  text(ctx, sub, cx, 174, { size: 36, weight: 800, color: C.cyan, spacing: 5 });

  const rows = 8;
  const top = game.board.top(rows);
  const x = cx - 620;
  drawBoardRows(ctx, top, { x, y: 226, w: 1240, rowH: 84, rows, highlightId: game.lastEntryId, now: game.now });

  // If the player is below the visible rows, show their line underneath.
  if (rank > rows && game.lastEntryId) {
    const mine = game.board.all()[rank - 1];
    if (mine) {
      const r: Rect = { x, y: 226 + rows * 84 + 6, w: 1240, h: 70 };
      panel(ctx, r, 18, 'rgba(85,214,255,0.30)', C.cyan);
      const cy = r.y + r.h / 2 + 2;
      text(ctx, String(rank), r.x + 56, cy, { size: 36, weight: 900 });
      text(ctx, mine.initials === ANONYMOUS ? '· · ·' : mine.initials, r.x + 120, cy, { size: 40, weight: 900, align: 'left', spacing: 6 });
      text(ctx, formatKm(mine.km), r.x + r.w - 110, cy, { size: 40, weight: 900, align: 'right' });
      text(ctx, 'KM', r.x + r.w - 36, cy + 4, { size: 22, weight: 800, color: C.dim, align: 'right' });
    }
  }

  text(ctx, 'CLICK TO PLAY AGAIN', cx, 1020, { size: 44, weight: 900, spacing: 5, alpha: 0.55 + 0.45 * pulse(game.now, 1200) });
}

// ------------------------------------------------------------------ operator

function operatorLabel(id: OperatorButtonId, game: Game): string {
  switch (id) {
    case 'sound':
      return `SOUND: ${game.settings.sound ? 'ON' : 'OFF'}`;
    case 'mode':
      return game.settings.seedMode === 'fair' ? 'RUNS: FAIR RANDOM (NEW RUN PER PLAYER)' : 'RUNS: TOURNAMENT (SAME RUN FOR ALL TODAY)';
    case 'export':
      return 'EXPORT SCORES AS CSV';
    case 'fullscreen':
      return 'FULLSCREEN ON / OFF';
    case 'reset':
      return 'HOLD TO CLEAR THE BOARD';
    case 'close':
      return 'CLOSE';
  }
}

function drawOperator(ctx: Ctx, game: Game, opts: RenderOpts): void {
  ctx.save();
  ctx.fillStyle = 'rgba(3,10,24,0.55)';
  ctx.fillRect(0, 0, STAGE.w, STAGE.h);
  ctx.restore();
  panel(ctx, OPERATOR_PANEL, 36, C.panelStrong, C.line);
  const cx = OPERATOR_PANEL.x + OPERATOR_PANEL.w / 2;
  const y = OPERATOR_PANEL.y;
  text(ctx, 'OPERATOR', cx, y + 70, { size: 60, weight: 900, spacing: 10 });
  const info = [
    `${game.board.size} SCORES ON THE BOARD${game.board.recovered ? '  ·  OLD DATA WAS UNREADABLE AND WAS RESET' : ''}`,
    `RUNS  ${game.runsStarted} STARTED  ·  ${game.runsCompleted} FINISHED  ·  ${game.runsAborted} WALKED AWAY`,
    'SECOND SCREEN: ADD #board TO THE END OF THE PAGE ADDRESS',
    `VERSION ${opts.version ?? 'DEV'}${opts.fps ? `  ·  ${Math.round(opts.fps)} FPS` : ''}${game.settings.eventLabel ? `  ·  ${game.settings.eventLabel.toUpperCase()}` : ''}`,
  ];
  info.forEach((line, i) => {
    text(ctx, line, cx, y + 130 + i * 34, { size: 22, weight: 700, color: i === 0 && game.board.recovered ? C.amber : C.dim, spacing: 2 });
  });

  for (const id of OPERATOR_BUTTON_IDS) {
    const r = operatorButtonRect(id);
    const hover = inRect(game.pointer, r);
    let fill: number | undefined;
    let label = operatorLabel(id, game);
    if (id === 'reset') {
      if (game.resetHoldStart !== null) fill = (game.now - game.resetHoldStart) / BALANCE.ui.resetHoldMs;
      if (game.now - game.resetDoneAt < 2500) label = 'BOARD CLEARED';
    }
    drawButton(ctx, r, label, { hover, size: 30, fill });
  }
}
