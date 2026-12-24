/** Shared plain types. Everything in `core/` is pure logic: no DOM, no clock, no randomness of its own. */

export interface Vec {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type DrillKind = 'reaction' | 'flick' | 'tracking';

/** Things that happened this frame. The platform turns them into sound and particles; tests assert on them. */
export type GameEvent =
  | { type: 'runStart'; seed: number }
  | { type: 'brief'; drill: DrillKind }
  | { type: 'drillStart'; drill: DrillKind }
  | { type: 'go' }
  | { type: 'react'; ms: number; km: number }
  | { type: 'falseStart' }
  | { type: 'tooSlow' }
  | { type: 'hit'; x: number; y: number; km: number; combo: number; ms: number }
  | { type: 'miss'; x: number; y: number }
  | { type: 'expire'; x: number; y: number }
  | { type: 'lock' }
  | { type: 'unlock' }
  | { type: 'drillEnd'; drill: DrillKind; km: number }
  | { type: 'results'; km: number; tier: number }
  | { type: 'saved'; rank: number; id: string }
  | { type: 'abort'; reason: AbortReason }
  | { type: 'ui'; sound: 'key' | 'ok' | 'deny' }
  | { type: 'operator'; action: 'open' | 'close' | 'export' | 'fullscreen' | 'reset' | 'settings' };

export type AbortReason = 'idle' | 'hidden' | 'operator';

export type Emit = (e: GameEvent) => void;

export function dist(a: Vec, b: Vec): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function inRect(p: Vec, r: Rect): boolean {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}
