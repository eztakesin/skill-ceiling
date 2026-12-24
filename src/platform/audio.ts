import type { GameEvent } from '../core/types.ts';

/**
 * Sound effects made on the fly with Web Audio: no audio files to load or license.
 * Stays silent until the first click (browsers require a gesture) and whenever the
 * operator has turned sound off.
 */
export class Sfx {
  private ctx: AudioContext | null = null;
  private readonly enabled: () => boolean;

  constructor(enabled: () => boolean) {
    this.enabled = enabled;
  }

  /** Call from a click or key handler. */
  unlock(): void {
    try {
      if (!this.ctx) {
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return;
        this.ctx = new Ctor();
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume();
    } catch {
      this.ctx = null;
    }
  }

  play(events: readonly GameEvent[]): void {
    if (!this.ctx || !this.enabled() || this.ctx.state !== 'running') return;
    for (const e of events) {
      switch (e.type) {
        case 'runStart':
          this.tone(392, 0.16, 'triangle', 0.07, 784);
          break;
        case 'brief':
          this.tone(440, 0.08, 'sine', 0.05);
          break;
        case 'go':
          this.tone(880, 0.14, 'triangle', 0.1);
          break;
        case 'react':
          this.tone(660, 0.12, 'sine', 0.08, 990);
          break;
        case 'falseStart':
          this.tone(150, 0.26, 'sawtooth', 0.05);
          break;
        case 'tooSlow':
          this.tone(230, 0.22, 'sine', 0.06, 160);
          break;
        case 'hit':
          this.tone(Math.min(1150, 520 + e.combo * 30), 0.075, 'triangle', 0.08);
          break;
        case 'miss':
          this.tone(170, 0.09, 'square', 0.03);
          break;
        case 'expire':
          this.tone(250, 0.1, 'sine', 0.035, 180);
          break;
        case 'lock':
          this.tone(720, 0.045, 'sine', 0.035);
          break;
        case 'unlock':
          this.tone(300, 0.05, 'sine', 0.025);
          break;
        case 'drillEnd':
          this.tone(587, 0.12, 'triangle', 0.07, 784);
          break;
        case 'results':
          [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.16, 'triangle', 0.07, undefined, i * 0.09));
          break;
        case 'saved':
          this.tone(784, 0.1, 'triangle', 0.06);
          this.tone(1047, 0.16, 'triangle', 0.06, undefined, 0.1);
          break;
        case 'ui':
          if (e.sound === 'key') this.tone(600, 0.035, 'sine', 0.04);
          else if (e.sound === 'ok') this.tone(880, 0.09, 'sine', 0.05);
          else this.tone(160, 0.16, 'sawtooth', 0.04);
          break;
        default:
          break;
      }
    }
  }

  private tone(freq: number, dur: number, type: OscillatorType, gain: number, slideTo?: number, delay = 0): void {
    const ac = this.ctx;
    if (!ac) return;
    try {
      const t0 = ac.currentTime + delay;
      const osc = ac.createOscillator();
      const amp = ac.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (slideTo !== undefined) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
      amp.gain.setValueAtTime(0.0001, t0);
      amp.gain.exponentialRampToValueAtTime(gain, t0 + 0.008);
      amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(amp).connect(ac.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    } catch {
      // Sound is a nice-to-have; never let it interrupt a run.
    }
  }
}
