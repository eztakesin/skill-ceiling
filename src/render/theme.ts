/** Colours and type. Everything on screen is drawn with these: no image files, no web fonts. */

export const C = {
  white: '#ffffff',
  ink: '#06101f',
  cyan: '#55d6ff',
  green: '#5cf2a5',
  amber: '#ffbf47',
  pink: '#ff5d8f',
  violet: '#a99bff',
  dim: 'rgba(255,255,255,0.66)',
  faint: 'rgba(255,255,255,0.30)',
  ghost: 'rgba(255,255,255,0.10)',
  panel: 'rgba(6,16,31,0.66)',
  panelStrong: 'rgba(6,16,31,0.86)',
  line: 'rgba(255,255,255,0.18)',
} as const;

/** System fonts only, so the game looks right with no network and no font files. */
export const FONT_STACK = '"Inter", "Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif';

export function font(px: number, weight = 700): string {
  return `${weight} ${px}px ${FONT_STACK}`;
}

export type Ctx = CanvasRenderingContext2D;
