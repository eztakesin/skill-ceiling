import { BALANCE } from './balance.ts';
import { type Rng, shuffle } from './rng.ts';
import { clamp, type Emit, lerp, type Vec } from './types.ts';

const B = BALANCE.reaction;

export type ReactionPhase = 'waiting' | 'go' | 'feedback' | 'done';

export interface ReactionRound {
  /** Reaction time in ms; null for a false start or a timeout. */
  ms: number | null;
  outcome: 'ok' | 'falseStart' | 'tooSlow';
  km: number;
}

/** Altitude earned by one reaction. Linear between the best and worst thresholds. */
export function reactionKm(ms: number): number {
  const t = clamp((ms - B.bestMs) / (B.worstMs - B.bestMs), 0, 1);
  return lerp(B.maxKm, B.minKm, t);
}

/**
 * Drill 1: five rounds of "wait for the signal, then click".
 *
 * The click may land anywhere on the stage, so this measures reaction only, not aim.
 */
export class ReactionDrill {
  readonly kind = 'reaction' as const;
  phase: ReactionPhase = 'waiting';
  rounds: ReactionRound[] = [];
  gainedKm = 0;
  done = false;
  /** When the current phase began. Rendering uses it for animation. */
  phaseStart = 0;
  /** When GO was shown for the current round. */
  goAt = 0;

  private readonly delays: number[];

  constructor(rng: Rng) {
    this.delays = shuffle(rng, B.delaysMs);
  }

  get totalRounds(): number {
    return this.delays.length;
  }

  get roundIndex(): number {
    return Math.min(this.rounds.length, this.delays.length - 1);
  }

  get last(): ReactionRound | null {
    return this.rounds.length > 0 ? (this.rounds[this.rounds.length - 1] as ReactionRound) : null;
  }

  start(now: number): void {
    this.phase = 'waiting';
    this.phaseStart = now;
  }

  update(now: number, _pointer: Vec, emit: Emit): void {
    if (this.done) return;
    if (this.phase === 'waiting') {
      const delay = this.delays[this.rounds.length] as number;
      if (now - this.phaseStart >= delay) {
        this.phase = 'go';
        this.phaseStart = now;
        this.goAt = now;
        emit({ type: 'go' });
      }
    } else if (this.phase === 'go') {
      if (now - this.goAt >= B.timeoutMs) {
        this.finishRound({ ms: null, outcome: 'tooSlow', km: 0 }, now);
        emit({ type: 'tooSlow' });
      }
    } else if (this.phase === 'feedback') {
      if (now - this.phaseStart >= B.feedbackMs) {
        if (this.rounds.length >= this.delays.length) {
          this.phase = 'done';
          this.done = true;
        } else {
          this.phase = 'waiting';
          this.phaseStart = now;
        }
      }
    }
  }

  pointerDown(now: number, _p: Vec, emit: Emit): void {
    if (this.done) return;
    if (this.phase === 'waiting') {
      this.finishRound({ ms: null, outcome: 'falseStart', km: 0 }, now);
      emit({ type: 'falseStart' });
    } else if (this.phase === 'go') {
      const ms = now - this.goAt;
      if (ms < B.minHumanMs) {
        // Too fast to be a reaction to the signal: the player was guessing.
        this.finishRound({ ms: null, outcome: 'falseStart', km: 0 }, now);
        emit({ type: 'falseStart' });
      } else {
        const km = reactionKm(ms);
        this.finishRound({ ms, outcome: 'ok', km }, now);
        emit({ type: 'react', ms, km });
      }
    }
    // Clicks during feedback are ignored.
  }

  /** Average of the valid reactions, or null when there were none. */
  averageMs(): number | null {
    const valid = this.rounds.filter((r) => r.ms !== null).map((r) => r.ms as number);
    if (valid.length === 0) return null;
    return valid.reduce((a, b) => a + b, 0) / valid.length;
  }

  bestMs(): number | null {
    const valid = this.rounds.filter((r) => r.ms !== null).map((r) => r.ms as number);
    return valid.length === 0 ? null : Math.min(...valid);
  }

  falseStarts(): number {
    return this.rounds.filter((r) => r.outcome === 'falseStart').length;
  }

  private finishRound(round: ReactionRound, now: number): void {
    this.rounds.push(round);
    this.gainedKm += round.km;
    this.phase = 'feedback';
    this.phaseStart = now;
  }
}
