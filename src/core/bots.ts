import { BALANCE } from './balance.ts';
import type { FlickDrill } from './flick.ts';
import type { Game } from './game.ts';
import type { ReactionDrill } from './reaction.ts';
import { gaussian, type Rng } from './rng.ts';
import type { TrackingDrill } from './tracking.ts';
import { lerp, type Vec } from './types.ts';

/**
 * Simulated players.
 *
 * They exist for three reasons:
 *  1. the attract screen shows one playing, which teaches the game without a tutorial;
 *  2. tests drive thousands of complete runs through the real game code;
 *  3. `npm run calibrate` checks that the scoring spreads weak and strong players apart.
 *
 * They are models, not measurements. Reaction times are drawn from a normal distribution,
 * pointing follows Fitts's law (movement time grows with distance and shrinks with target
 * size), and tracking follows the ring with a delay plus hand jitter. Real playtests still
 * decide the final numbers in `balance.ts`.
 */
export interface BotProfile {
  name: string;
  reactionMeanMs: number;
  reactionSdMs: number;
  falseStartRate: number;
  /** Time to notice that a new target has appeared. */
  noticeMs: number;
  /** Fitts's law: movementTime = fittsA + fittsB * log2(distance / width + 1). */
  fittsA: number;
  fittsB: number;
  /** Where the click lands: standard deviation as a fraction of the target radius. */
  aimSpread: number;
  /** Tracking: how far behind the ring the hand runs, and how much it wobbles. */
  trackLagMs: number;
  trackJitterPx: number;
}

export const BOTS = {
  novice: {
    name: 'novice',
    reactionMeanMs: 390,
    reactionSdMs: 75,
    falseStartRate: 0.08,
    noticeMs: 300,
    fittsA: 230,
    fittsB: 200,
    aimSpread: 0.62,
    trackLagMs: 230,
    trackJitterPx: 52,
  },
  casual: {
    name: 'casual',
    reactionMeanMs: 300,
    reactionSdMs: 50,
    falseStartRate: 0.05,
    noticeMs: 240,
    fittsA: 170,
    fittsB: 150,
    aimSpread: 0.5,
    trackLagMs: 165,
    trackJitterPx: 38,
  },
  skilled: {
    name: 'skilled',
    reactionMeanMs: 240,
    reactionSdMs: 35,
    falseStartRate: 0.03,
    noticeMs: 195,
    fittsA: 120,
    fittsB: 110,
    aimSpread: 0.4,
    trackLagMs: 110,
    trackJitterPx: 24,
  },
  pro: {
    name: 'pro',
    reactionMeanMs: 195,
    reactionSdMs: 22,
    falseStartRate: 0.02,
    noticeMs: 165,
    fittsA: 90,
    fittsB: 85,
    aimSpread: 0.32,
    trackLagMs: 70,
    trackJitterPx: 14,
  },
} as const satisfies Record<string, BotProfile>;

export type BotName = keyof typeof BOTS;

interface FlickPlan {
  targetId: number;
  from: Vec;
  to: Vec;
  startAt: number;
  endAt: number;
  clicked: boolean;
}

export class Bot {
  readonly profile: BotProfile;
  cursor: Vec = { x: 960, y: 560 };
  private readonly rng: Rng;

  // reaction
  private reactRound = -1;
  private reactClickAt: number | null = null;
  private reactWaitsForGo = false;

  // flick
  private plan: FlickPlan | null = null;

  // tracking
  private history: Array<{ t: number; x: number; y: number }> = [];
  private hand: Vec | null = null;
  private jitter: Vec = { x: 0, y: 0 };
  private lastTrackAt = 0;

  constructor(profile: BotProfile, rng: Rng) {
    this.profile = profile;
    this.rng = rng;
  }

  /** Call once per frame while a drill is on screen. Sends pointer input to the game. */
  step(game: Game, now: number): void {
    const drill = game.screen === 'drill' ? game.drill : null;
    if (!drill) {
      this.plan = null;
      this.reactRound = -1;
      this.reactClickAt = null;
      this.history.length = 0;
      this.hand = null;
      return;
    }
    if (drill.kind === 'reaction') this.stepReaction(game, drill, now);
    else if (drill.kind === 'flick') this.stepFlick(game, drill, now);
    else this.stepTracking(game, drill, now);
  }

  private stepReaction(game: Game, drill: ReactionDrill, now: number): void {
    const p = this.profile;
    const round = drill.rounds.length;
    if (round !== this.reactRound && drill.phase === 'waiting') {
      this.reactRound = round;
      this.reactClickAt = null;
      this.reactWaitsForGo = true;
      if (this.rng() < p.falseStartRate) {
        // Jump the gun: click a little after the round starts, before the signal can come.
        this.reactClickAt = now + 150 + this.rng() * 500;
        this.reactWaitsForGo = false;
      }
    }
    if (drill.phase === 'go' && this.reactWaitsForGo && this.reactClickAt === null) {
      const rt = Math.max(125, p.reactionMeanMs + gaussian(this.rng) * p.reactionSdMs);
      this.reactClickAt = drill.goAt + rt;
    }
    if (this.reactClickAt !== null && now >= this.reactClickAt && (drill.phase === 'waiting' || drill.phase === 'go')) {
      const at = this.reactClickAt;
      this.reactClickAt = null;
      this.reactWaitsForGo = false;
      game.pointerDown(this.cursor.x, this.cursor.y, at);
      game.pointerUp(this.cursor.x, this.cursor.y, at);
    }
  }

  private stepFlick(game: Game, drill: FlickDrill, now: number): void {
    const p = this.profile;
    const target = drill.target;
    if (!target) {
      return;
    }
    if (!this.plan || this.plan.targetId !== target.id || (this.plan.clicked && now > this.plan.endAt)) {
      const retry = this.plan !== null && this.plan.targetId === target.id;
      const d = Math.hypot(target.x - this.cursor.x, target.y - this.cursor.y);
      const width = target.r * 2;
      const move = p.fittsA + p.fittsB * Math.log2(d / width + 1);
      const notice = retry ? p.noticeMs * 0.6 : p.noticeMs * (0.85 + this.rng() * 0.3);
      const spread = p.aimSpread * target.r * (retry ? 0.6 : 1);
      const startAt = now + notice;
      this.plan = {
        targetId: target.id,
        from: { x: this.cursor.x, y: this.cursor.y },
        to: { x: target.x + gaussian(this.rng) * spread, y: target.y + gaussian(this.rng) * spread },
        startAt,
        endAt: startAt + (retry ? move * 0.7 : move),
        clicked: false,
      };
    }
    const plan = this.plan;
    if (now >= plan.startAt) {
      const u = Math.min(1, (now - plan.startAt) / Math.max(1, plan.endAt - plan.startAt));
      // Minimum-jerk profile: how a hand actually accelerates and settles.
      const e = u * u * u * (10 - 15 * u + 6 * u * u);
      this.cursor = { x: lerp(plan.from.x, plan.to.x, e), y: lerp(plan.from.y, plan.to.y, e) };
      game.pointerMove(this.cursor.x, this.cursor.y, now);
    }
    if (!plan.clicked && now >= plan.endAt) {
      plan.clicked = true;
      this.cursor = { x: plan.to.x, y: plan.to.y };
      game.pointerMove(this.cursor.x, this.cursor.y, plan.endAt);
      game.pointerDown(this.cursor.x, this.cursor.y, plan.endAt);
      game.pointerUp(this.cursor.x, this.cursor.y, plan.endAt);
    }
  }

  private stepTracking(game: Game, drill: TrackingDrill, now: number): void {
    const p = this.profile;
    if (!this.hand) {
      this.hand = { x: this.cursor.x, y: this.cursor.y };
      this.lastTrackAt = now;
      this.jitter = { x: 0, y: 0 };
    }
    const dt = Math.min(50, Math.max(0, now - this.lastTrackAt));
    this.lastTrackAt = now;

    this.history.push({ t: now, x: drill.pos.x, y: drill.pos.y });
    while (this.history.length > 2 && (this.history[1] as { t: number }).t <= now - p.trackLagMs) {
      this.history.shift();
    }
    const seen = this.history[0] as { x: number; y: number };

    // The hand closes most of the gap to where the ring was `trackLagMs` ago...
    const follow = 1 - Math.exp(-dt / 45);
    this.hand = { x: lerp(this.hand.x, seen.x, follow), y: lerp(this.hand.y, seen.y, follow) };
    // ...and wobbles around it (a slowly wandering offset, not white noise).
    const pull = Math.exp(-dt / 220);
    const kick = Math.sqrt(1 - pull * pull) * p.trackJitterPx;
    this.jitter = {
      x: this.jitter.x * pull + gaussian(this.rng) * kick,
      y: this.jitter.y * pull + gaussian(this.rng) * kick,
    };
    this.cursor = { x: this.hand.x + this.jitter.x, y: this.hand.y + this.jitter.y };
    game.pointerMove(this.cursor.x, this.cursor.y, now);
  }
}

/** Longest a full run can take, for test loops: briefs + drills + slack. */
export const MAX_RUN_MS =
  3 * BALANCE.brief.durationMs +
  BALANCE.reaction.delaysMs.reduce((a, b) => a + b, 0) +
  BALANCE.reaction.delaysMs.length * (BALANCE.reaction.timeoutMs + BALANCE.reaction.feedbackMs) +
  BALANCE.flick.durationMs +
  BALANCE.tracking.durationMs +
  2000;
