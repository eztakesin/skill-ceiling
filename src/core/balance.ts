import type { Rect } from './types.ts';

/**
 * Every tunable number lives here, so a playtest change is one file and one test run.
 *
 * Coordinates are "logical pixels" on a fixed 1920 x 1080 stage. The platform layer scales
 * the stage to whatever screen the booth has, so gameplay distances are the same everywhere.
 */

export const STAGE = { w: 1920, h: 1080 } as const;

/** Where targets may appear. The left strip is the altimeter, the top strip is the HUD. */
export const FIELD: Rect = { x: 300, y: 190, w: 1500, h: 790 };

export const BALANCE = {
  brief: {
    /** How long the "what to do" card shows before each drill. Long enough to read one line. */
    durationMs: 2600,
  },

  /** Drill 1, LIFTOFF: wait for the signal, then click. */
  reaction: {
    /**
     * Wait before GO for each of the five rounds. Every run uses these same five waits in a
     * shuffled order: nobody gets a luckier (shorter, more predictable) set than anybody else.
     */
    delaysMs: [1100, 1500, 1900, 2300, 2700],
    /** Faster than this cannot be a reaction to the signal. Counted as a false start. */
    minHumanMs: 100,
    timeoutMs: 1200,
    feedbackMs: 700,
    /** Reaction time that earns the full reward, and the one that earns the minimum. */
    bestMs: 170,
    worstMs: 600,
    maxKm: 4.8,
    minKm: 0.5,
  },

  /** Drill 2, CLIMB: click each target as it appears. */
  flick: {
    durationMs: 20000,
    targetLifeMs: 1600,
    spawnDelayMs: 70,
    radiusStart: 52,
    radiusEnd: 32,
    /**
     * Jump distances between consecutive targets, in logical pixels. Each run draws from this
     * same set, reshuffled every time the set is used up, so total cursor travel per twelve
     * targets is identical for every player. Only the directions differ.
     */
    jumpsPx: [240, 400, 560, 320, 480, 700, 280, 440, 620, 360, 520, 660],
    baseKm: 0.96,
    /** Time-to-hit that earns the fast multiplier, and the one that earns the slow multiplier. */
    fastMs: 300,
    slowMs: 1100,
    fastMult: 1.5,
    slowMult: 0.6,
    comboStep: 0.04,
    comboCap: 1.6,
    missPenaltyKm: 0.35,
  },

  /** Drill 3, SLIPSTREAM: keep the cursor inside a moving ring. */
  tracking: {
    durationMs: 18000,
    radiusStart: 104,
    radiusEnd: 68,
    /** The ring eases in from standstill so the player can find it first. */
    easeInMs: 1000,
    speedStartPx: 230,
    speedEndPx: 460,
    kmPerSec: 1.75,
    /** Staying inside without a break ramps the rate up to this multiplier. */
    streakRampMs: 3000,
    streakMaxMult: 1.5,
    /** A frame longer than this (a stutter) earns nothing, so a hitch can never help a score. */
    maxFrameMs: 100,
    /** Fixed physics step, so the ring's path does not depend on the screen's refresh rate. */
    stepMs: 8,
  },

  /** No screen can hold the booth hostage: each one times out back toward the attract screen. */
  timeouts: {
    drillIdleMs: 10000,
    resultsMs: 9000,
    initialsIdleMs: 15000,
    boardMs: 12000,
    operatorIdleMs: 60000,
  },

  ui: {
    /** Clicks in the first moments of a new screen are ignored, so a late drill click cannot skip it. */
    clickGuardMs: 900,
    operatorHoldMs: 2500,
    resetHoldMs: 2000,
  },

  leaderboard: {
    keep: 200,
  },
} as const;

/** Altitude bands. Reaching 100 km (the Karman line) is the "you made it to space" moment. */
export const TIERS = [
  { minKm: 0, name: 'TROPOSPHERE', title: 'Cloud Hopper' },
  { minKm: 12, name: 'STRATOSPHERE', title: 'High Flyer' },
  { minKm: 50, name: 'MESOSPHERE', title: 'Meteor Chaser' },
  { minKm: 85, name: 'THERMOSPHERE', title: 'Aurora Surfer' },
  { minKm: 100, name: 'SPACE', title: 'Orbit Breaker' },
] as const;

export const SPACE_KM = 100;

export function tierIndex(km: number): number {
  let idx = 0;
  for (let i = 0; i < TIERS.length; i++) {
    if (km >= (TIERS[i] as (typeof TIERS)[number]).minKm) idx = i;
  }
  return idx;
}

export function formatKm(km: number): string {
  return (Math.round(km * 10) / 10).toFixed(1);
}
