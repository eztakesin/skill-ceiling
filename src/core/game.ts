import { BALANCE, STAGE, tierIndex } from './balance.ts';
import { Bot, BOTS } from './bots.ts';
import { FlickDrill } from './flick.ts';
import {
  DELETE_KEY,
  INITIALS_KEYS,
  INITIALS_OK,
  INITIALS_SKIP,
  OPERATOR_BUTTON_IDS,
  OPERATOR_CORNER,
  type OperatorButtonId,
  operatorButtonRect,
} from './layout.ts';
import { ANONYMOUS, checkInitials, type Leaderboard, type RunStats } from './leaderboard.ts';
import { ReactionDrill } from './reaction.ts';
import { hashString, mulberry32 } from './rng.ts';
import { TrackingDrill } from './tracking.ts';
import { type AbortReason, type DrillKind, type GameEvent, inRect, type Vec } from './types.ts';

export type Screen = 'attract' | 'brief' | 'drill' | 'results' | 'initials' | 'board' | 'operator';
export type Drill = ReactionDrill | FlickDrill | TrackingDrill;

/** `fair`: a fresh, equally hard run for each player. `tournament`: the identical run for everyone that day. */
export type SeedMode = 'fair' | 'tournament';

export interface Settings {
  sound: boolean;
  seedMode: SeedMode;
  /** Shown on the attract screen and the second-screen board, e.g. the event name. */
  eventLabel: string;
}

export interface GameDeps {
  board: Leaderboard;
  settings: Settings;
  /** Fresh entropy for a fair-random run. */
  randomSeed: () => number;
  /** Wall clock: only used for entry timestamps and the tournament seed. */
  wallClock: () => Date;
  /** A demo game plays itself forever and never touches the board. */
  demo?: boolean;
}

export interface RunSummary {
  km: number;
  tier: number;
  stats: RunStats;
  seed: number;
  /** Rank this run would take on the board as it stood when the run ended. */
  rank: number;
  kmByDrill: Record<DrillKind, number>;
}

export const DRILL_ORDER: DrillKind[] = ['reaction', 'flick', 'tracking'];

export function tournamentSeed(eventLabel: string, date: Date): number {
  const day = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
  return hashString(`${eventLabel}|${day}`);
}

const MAX_EVENTS = 256;

/**
 * The whole game as a state machine:
 *
 *   attract -> (brief -> drill) x3 -> results -> initials -> board -> attract
 *
 * Time and input come in from outside (`update`, `pointerDown`, ...), so the same code runs
 * in the browser at any refresh rate and in tests with a fake clock.
 */
export class Game {
  screen: Screen = 'attract';
  /** When the current screen was entered. */
  screenStart = 0;
  now = 0;
  pointer: Vec = { x: STAGE.w / 2, y: STAGE.h / 2 };
  pointerIsDown = false;

  drills: Drill[] = [];
  drillIndex = 0;
  /** Altitude banked from finished drills. */
  baseKm = 0;
  summary: RunSummary | null = null;

  initials = '';
  /** When a blocked set of initials was last refused (for the on-screen message). */
  initialsRefusedAt = -Infinity;
  lastEntryId: string | null = null;
  lastRank = 0;

  runsStarted = 0;
  runsCompleted = 0;
  runsAborted = 0;

  /** Operator panel: when the reset button was pressed and when a reset last completed. */
  resetHoldStart: number | null = null;
  resetDoneAt = -Infinity;
  /** Attract screen: when the pointer went down in the operator corner. */
  cornerHoldStart: number | null = null;

  /** The self-playing game shown behind the attract screen. Null inside a demo game. */
  readonly demo: Game | null;
  demoBot: Bot | null = null;

  readonly isDemo: boolean;
  readonly settings: Settings;
  readonly board: Leaderboard;

  private readonly deps: GameDeps;
  private events: GameEvent[] = [];
  private lastInputAt = 0;
  private seed = 0;
  private entryCounter = 0;

  constructor(deps: GameDeps) {
    this.deps = deps;
    this.settings = deps.settings;
    this.board = deps.board;
    this.isDemo = deps.demo === true;
    this.demo = this.isDemo ? null : new Game({ ...deps, demo: true });
    if (this.demo) this.resetDemo();
  }

  // ---------------------------------------------------------------- read-only helpers

  get drill(): Drill | null {
    return this.drills[this.drillIndex] ?? null;
  }

  /** Altitude to show right now. */
  get altitudeKm(): number {
    if (this.screen === 'drill' && this.drill) return this.baseKm + this.drill.gainedKm;
    if (this.summary && (this.screen === 'results' || this.screen === 'initials' || this.screen === 'board')) {
      return this.summary.km;
    }
    return this.baseKm;
  }

  /** True while a player is in the middle of a run (not on a menu). */
  get inRun(): boolean {
    return this.screen === 'brief' || this.screen === 'drill';
  }

  drainEvents(): GameEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  // ---------------------------------------------------------------- time

  update(now: number): void {
    if (now < this.now) now = this.now; // the clock never runs backwards
    this.now = now;
    const T = BALANCE.timeouts;

    switch (this.screen) {
      case 'attract': {
        this.updateDemo(now);
        if (this.cornerHoldStart !== null && now - this.cornerHoldStart >= BALANCE.ui.operatorHoldMs) {
          this.openOperator(now);
        }
        break;
      }
      case 'brief': {
        if (now - this.screenStart >= BALANCE.brief.durationMs) this.startDrill(now);
        break;
      }
      case 'drill': {
        const d = this.drill;
        if (!d) {
          this.goAttract(now);
          break;
        }
        d.update(now, this.pointer, this.emit);
        if (d.done) this.endDrill(now);
        else if (!this.isDemo && now - this.lastInputAt >= T.drillIdleMs) this.abort('idle', now);
        break;
      }
      case 'results': {
        if (now - this.screenStart >= T.resultsMs) this.goInitials(now);
        break;
      }
      case 'initials': {
        if (now - this.lastInputAt >= T.initialsIdleMs) this.saveEntry(ANONYMOUS, now);
        break;
      }
      case 'board': {
        if (now - this.screenStart >= T.boardMs) this.goAttract(now);
        break;
      }
      case 'operator': {
        if (this.resetHoldStart !== null && now - this.resetHoldStart >= BALANCE.ui.resetHoldMs) {
          this.board.clear();
          this.resetHoldStart = null;
          this.resetDoneAt = now;
          this.lastEntryId = null;
          this.emit({ type: 'operator', action: 'reset' });
        }
        if (now - this.lastInputAt >= T.operatorIdleMs) this.closeOperator(now);
        break;
      }
    }
  }

  // ---------------------------------------------------------------- input

  pointerMove(x: number, y: number, now: number): void {
    const moved = Math.abs(x - this.pointer.x) + Math.abs(y - this.pointer.y);
    this.pointer = { x, y };
    if (moved > 3) this.touch(now);
  }

  pointerDown(x: number, y: number, now: number): void {
    this.pointer = { x, y };
    this.pointerIsDown = true;
    this.touch(now);
    const p = this.pointer;

    switch (this.screen) {
      case 'attract': {
        if (inRect(p, OPERATOR_CORNER)) this.cornerHoldStart = now;
        else this.startRun(now);
        break;
      }
      case 'brief':
        break; // a stray click must not skip the instructions
      case 'drill': {
        this.drill?.pointerDown(Math.max(now, this.screenStart), p, this.emit);
        break;
      }
      case 'results': {
        if (now - this.screenStart >= BALANCE.ui.clickGuardMs) this.goInitials(now);
        break;
      }
      case 'initials': {
        if (now - this.screenStart < 250) break;
        const key = INITIALS_KEYS.find((k) => inRect(p, k.rect));
        if (key) this.initialsKey(key.id, now);
        else if (inRect(p, INITIALS_OK.rect)) this.initialsKey('ENTER', now);
        else if (inRect(p, INITIALS_SKIP.rect)) this.saveEntry(ANONYMOUS, now);
        break;
      }
      case 'board': {
        if (now - this.screenStart >= BALANCE.ui.clickGuardMs) this.startRun(now);
        break;
      }
      case 'operator': {
        const id = OPERATOR_BUTTON_IDS.find((b) => inRect(p, operatorButtonRect(b)));
        if (id) this.operatorPress(id, now);
        break;
      }
    }
  }

  pointerUp(x: number, y: number, _now: number): void {
    this.pointer = { x, y };
    this.pointerIsDown = false;
    this.cornerHoldStart = null;
    this.resetHoldStart = null;
  }

  /** Optional keyboard support. The game is fully playable without it. */
  keyDown(key: string, now: number): void {
    this.touch(now);
    if (this.screen === 'initials') {
      if (/^[a-zA-Z]$/.test(key)) this.initialsKey(key.toUpperCase(), now);
      else if (key === 'Backspace') this.initialsKey(DELETE_KEY, now);
      else if (key === 'Enter') this.initialsKey('ENTER', now);
      return;
    }
    if (key === ' ' || key === 'Enter') {
      if (this.screen === 'operator') return;
      // One-button play: space or enter acts as a click where the pointer is.
      this.pointerDown(this.pointer.x, this.pointer.y, now);
      this.pointerUp(this.pointer.x, this.pointer.y, now);
    } else if (key === 'Escape' && this.screen === 'operator') {
      this.closeOperator(now);
    }
  }

  /**
   * The page was hidden or lost focus. A run in progress is cancelled (pausing would make
   * scores unfair); a finished run is saved without initials.
   */
  interrupt(reason: AbortReason, now: number): void {
    if (this.isDemo) return;
    if (this.screen === 'brief' || this.screen === 'drill') this.abort(reason, now);
    else if (this.screen === 'results' || this.screen === 'initials') {
      this.saveEntry(ANONYMOUS, now);
      this.goAttract(now);
    } else if (this.screen === 'board') this.goAttract(now);
  }

  // ---------------------------------------------------------------- flow

  startRun(now: number): void {
    this.seed =
      this.settings.seedMode === 'tournament' && !this.isDemo
        ? tournamentSeed(this.settings.eventLabel, this.deps.wallClock())
        : this.deps.randomSeed() >>> 0;
    // Each drill gets its own stream, so one drill's draws never shift another's.
    const stream = (k: number) => mulberry32((this.seed + Math.imul(k, 0x9e3779b1)) >>> 0);
    this.drills = [new ReactionDrill(stream(1)), new FlickDrill(stream(2)), new TrackingDrill(stream(3))];
    this.drillIndex = 0;
    this.baseKm = 0;
    this.summary = null;
    this.initials = '';
    this.initialsRefusedAt = -Infinity;
    this.cornerHoldStart = null;
    this.runsStarted++;
    this.emit({ type: 'runStart', seed: this.seed });
    this.goBrief(now);
  }

  private goBrief(now: number): void {
    this.screen = 'brief';
    this.screenStart = now;
    const d = this.drill;
    if (d) this.emit({ type: 'brief', drill: d.kind });
  }

  private startDrill(now: number): void {
    const d = this.drill;
    if (!d) {
      this.goAttract(now);
      return;
    }
    this.screen = 'drill';
    this.screenStart = now;
    this.lastInputAt = now;
    d.start(now);
    this.emit({ type: 'drillStart', drill: d.kind });
  }

  private endDrill(now: number): void {
    const d = this.drill;
    if (!d) return;
    this.baseKm += d.gainedKm;
    this.emit({ type: 'drillEnd', drill: d.kind, km: d.gainedKm });
    this.drillIndex++;
    if (this.drillIndex < this.drills.length) this.goBrief(now);
    else this.finishRun(now);
  }

  private finishRun(now: number): void {
    if (this.isDemo) {
      this.startRun(now); // the demo loops forever
      return;
    }
    const [reaction, flick, tracking] = this.drills as [ReactionDrill, FlickDrill, TrackingDrill];
    const km = this.baseKm;
    const stats: RunStats = {
      reactionAvgMs: reaction.averageMs(),
      reactionKm: reaction.gainedKm,
      falseStarts: reaction.falseStarts(),
      flickHits: flick.hits,
      flickAccuracy: flick.accuracy(),
      flickMaxCombo: flick.maxCombo,
      flickKm: flick.gainedKm,
      trackingRatio: tracking.insideMs / BALANCE.tracking.durationMs,
      trackingBestStreakMs: tracking.bestStreakMs,
      trackingKm: tracking.gainedKm,
    };
    this.summary = {
      km,
      tier: tierIndex(km),
      stats,
      seed: this.seed,
      rank: this.board.rankFor(km),
      kmByDrill: { reaction: reaction.gainedKm, flick: flick.gainedKm, tracking: tracking.gainedKm },
    };
    this.runsCompleted++;
    this.screen = 'results';
    this.screenStart = now;
    this.emit({ type: 'results', km, tier: this.summary.tier });
  }

  private goInitials(now: number): void {
    this.screen = 'initials';
    this.screenStart = now;
    this.lastInputAt = now;
    this.initials = '';
  }

  private initialsKey(key: string, now: number): void {
    if (key === DELETE_KEY) {
      if (this.initials.length > 0) {
        this.initials = this.initials.slice(0, -1);
        this.emit({ type: 'ui', sound: 'key' });
      }
      return;
    }
    if (key === 'ENTER') {
      const check = checkInitials(this.initials);
      if (check.ok) {
        this.emit({ type: 'ui', sound: 'ok' });
        this.saveEntry(check.initials, now);
      } else {
        if (check.reason === 'blocked') {
          this.initials = '';
          this.initialsRefusedAt = now;
        }
        this.emit({ type: 'ui', sound: 'deny' });
      }
      return;
    }
    if (/^[A-Z]$/.test(key) && this.initials.length < 3) {
      this.initials += key;
      this.emit({ type: 'ui', sound: 'key' });
    }
  }

  private saveEntry(initials: string, now: number): void {
    const s = this.summary;
    if (!s) {
      this.goAttract(now);
      return;
    }
    const at = this.deps.wallClock();
    const id = `${at.getTime().toString(36)}-${(this.entryCounter++).toString(36)}`;
    const rank = this.board.add({ id, initials, km: s.km, at: at.toISOString(), stats: s.stats });
    this.lastEntryId = id;
    this.lastRank = rank;
    this.screen = 'board';
    this.screenStart = now;
    this.emit({ type: 'saved', rank, id });
  }

  private abort(reason: AbortReason, now: number): void {
    this.runsAborted++;
    this.emit({ type: 'abort', reason });
    this.goAttract(now);
  }

  private goAttract(now: number): void {
    this.screen = 'attract';
    this.screenStart = now;
    this.drills = [];
    this.drillIndex = 0;
    this.baseKm = 0;
    this.summary = null;
    this.initials = '';
    this.cornerHoldStart = null;
    this.resetHoldStart = null;
    this.resetDemo();
  }

  // ---------------------------------------------------------------- operator panel

  private openOperator(now: number): void {
    this.screen = 'operator';
    this.screenStart = now;
    this.lastInputAt = now;
    this.cornerHoldStart = null;
    this.resetHoldStart = null;
    this.emit({ type: 'operator', action: 'open' });
  }

  private closeOperator(now: number): void {
    this.emit({ type: 'operator', action: 'close' });
    this.goAttract(now);
  }

  private operatorPress(id: OperatorButtonId, now: number): void {
    this.emit({ type: 'ui', sound: 'key' });
    switch (id) {
      case 'sound':
        this.settings.sound = !this.settings.sound;
        this.emit({ type: 'operator', action: 'settings' });
        break;
      case 'mode':
        this.settings.seedMode = this.settings.seedMode === 'fair' ? 'tournament' : 'fair';
        this.emit({ type: 'operator', action: 'settings' });
        break;
      case 'export':
        this.emit({ type: 'operator', action: 'export' });
        break;
      case 'fullscreen':
        this.emit({ type: 'operator', action: 'fullscreen' });
        break;
      case 'reset':
        this.resetHoldStart = now; // completes in update() if the button is held long enough
        break;
      case 'close':
        this.closeOperator(now);
        break;
    }
  }

  // ---------------------------------------------------------------- attract demo

  private resetDemo(): void {
    if (!this.demo) return;
    this.demo.screen = 'attract';
    this.demo.drills = [];
    this.demoBot = new Bot(BOTS.casual, mulberry32(this.deps.randomSeed() >>> 0));
  }

  private updateDemo(now: number): void {
    const demo = this.demo;
    if (!demo || !this.demoBot) return;
    if (demo.screen === 'attract') {
      demo.now = now;
      demo.startRun(now);
    }
    demo.update(now);
    this.demoBot.step(demo, now);
    demo.drainEvents();
  }

  // ---------------------------------------------------------------- internals

  private touch(now: number): void {
    if (now > this.lastInputAt) this.lastInputAt = now;
  }

  private readonly emit = (e: GameEvent): void => {
    this.events.push(e);
    if (this.events.length > MAX_EVENTS) this.events.splice(0, this.events.length - MAX_EVENTS);
  };
}
