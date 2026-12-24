/**
 * A stand-in for CanvasRenderingContext2D that draws nothing and remembers what it was asked
 * to draw. Tests use it like a screen reader: "after this click, does the frame say LIFTOFF?"
 */
export interface Recorder {
  ctx: CanvasRenderingContext2D;
  /** Every string passed to fillText since the last reset, in order. */
  texts: string[];
  /** How many times each method was called since the last reset. */
  calls: Map<string, number>;
  /** save() calls minus restore() calls: must be 0 at the end of a frame. */
  depth: number;
  /** The lowest the save/restore depth went: negative means a restore without a save. */
  minDepth: number;
  reset(): void;
  /** All text of the frame as one string. Letter-spaced text is drawn a character at a time, so join with nothing. */
  screenText(): string;
}

export function makeRecorder(): Recorder {
  const rec: Recorder = {
    ctx: null as unknown as CanvasRenderingContext2D,
    texts: [],
    calls: new Map(),
    depth: 0,
    minDepth: 0,
    reset() {
      rec.texts = [];
      rec.calls = new Map();
      rec.depth = 0;
      rec.minDepth = 0;
    },
    screenText() {
      return rec.texts.join('');
    },
  };
  const gradient = { addColorStop() {} };
  const state: Record<string, unknown> = {};
  const methods: Record<string, (...args: unknown[]) => unknown> = {
    save: () => {
      rec.depth++;
    },
    restore: () => {
      rec.depth--;
      rec.minDepth = Math.min(rec.minDepth, rec.depth);
    },
    fillText: (s) => {
      rec.texts.push(String(s));
    },
    measureText: (s) => ({ width: String(s).length * 10 }),
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
  };
  rec.ctx = new Proxy(state, {
    get(target, prop) {
      if (typeof prop !== 'string') return undefined;
      if (prop in target) return target[prop];
      return (...args: unknown[]) => {
        rec.calls.set(prop, (rec.calls.get(prop) ?? 0) + 1);
        // Catch NaN or infinite coordinates: they draw nothing in a browser and hide bugs.
        for (const a of args) {
          if (typeof a === 'number' && !Number.isFinite(a)) {
            throw new Error(`canvas ${prop}() received a non-finite number`);
          }
        }
        return methods[prop]?.(...args);
      };
    },
    set(target, prop, value) {
      if (typeof prop === 'string') target[prop] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return rec;
}
