import { STAGE } from './balance.ts';
import type { Rect } from './types.ts';

/**
 * Screen geometry shared by hit-testing (core) and drawing (render), so a button is always
 * clickable exactly where it is drawn. All boxes are big: this runs on a booth, often on a
 * TV, with people who have never seen it before.
 */

export interface UiButton {
  id: string;
  label: string;
  rect: Rect;
}

/** Hold the pointer down here on the attract screen to open the operator panel. */
export const OPERATOR_CORNER: Rect = { x: 0, y: 0, w: 120, h: 120 };

const KEY_W = 150;
const KEY_H = 118;
const KEY_GAP = 14;
const KEY_COLS = 9;
const KEYS_W = KEY_COLS * KEY_W + (KEY_COLS - 1) * KEY_GAP;
const KEYS_X = (STAGE.w - KEYS_W) / 2;
const KEYS_Y = 452;

export const DELETE_KEY = 'DEL';

/** A to Z plus a delete key, in a 9 x 3 grid. */
export const INITIALS_KEYS: UiButton[] = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ', DELETE_KEY].map((label, i) => ({
  id: label,
  label,
  rect: {
    x: KEYS_X + (i % KEY_COLS) * (KEY_W + KEY_GAP),
    y: KEYS_Y + Math.floor(i / KEY_COLS) * (KEY_H + KEY_GAP),
    w: KEY_W,
    h: KEY_H,
  },
}));

export const INITIALS_SKIP: UiButton = { id: 'skip', label: 'SKIP', rect: { x: 470, y: 882, w: 400, h: 112 } };
export const INITIALS_OK: UiButton = { id: 'ok', label: 'SAVE', rect: { x: 1050, y: 882, w: 400, h: 112 } };

export const INITIALS_SLOTS: Rect[] = [0, 1, 2].map((i) => ({ x: 705 + i * 180, y: 232, w: 150, h: 172 }));

export const OPERATOR_PANEL: Rect = { x: 430, y: 110, w: 1060, h: 860 };

const OP_X = OPERATOR_PANEL.x + 60;
const OP_W = OPERATOR_PANEL.w - 120;
const OP_H = 82;
const OP_GAP = 14;
const OP_Y = 370;

export type OperatorButtonId = 'sound' | 'mode' | 'export' | 'fullscreen' | 'reset' | 'close';

export const OPERATOR_BUTTON_IDS: OperatorButtonId[] = ['sound', 'mode', 'export', 'fullscreen', 'reset', 'close'];

export function operatorButtonRect(id: OperatorButtonId): Rect {
  const i = OPERATOR_BUTTON_IDS.indexOf(id);
  return { x: OP_X, y: OP_Y + i * (OP_H + OP_GAP), w: OP_W, h: OP_H };
}
