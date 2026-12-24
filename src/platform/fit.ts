import { STAGE } from '../core/balance.ts';
import type { Vec } from '../core/types.ts';

/** How the fixed 1920 x 1080 stage sits inside a window of any size: scaled to fit, centred. */
export interface Fit {
  scale: number;
  offX: number;
  offY: number;
  /** Backing-store pixels per CSS pixel actually used. */
  dpr: number;
}

/** Past this many backing pixels across, extra resolution costs frame rate and nobody can see it. */
export const MAX_BACKING_WIDTH = 2560;

export function fitStage(cssW: number, cssH: number, deviceDpr: number): Fit {
  const w = Math.max(1, cssW);
  const h = Math.max(1, cssH);
  const scale = Math.min(w / STAGE.w, h / STAGE.h);
  const dpr = Math.max(0.5, Math.min(deviceDpr > 0 ? deviceDpr : 1, MAX_BACKING_WIDTH / w));
  return { scale, offX: (w - STAGE.w * scale) / 2, offY: (h - STAGE.h * scale) / 2, dpr };
}

/** Window (CSS pixel) coordinates to stage coordinates. */
export function toStage(fit: Fit, clientX: number, clientY: number): Vec {
  return { x: (clientX - fit.offX) / fit.scale, y: (clientY - fit.offY) / fit.scale };
}
