export const WINDOW_SIZES = [
  { label: '320×200', widthPx: 320, heightPx: 200 },
  { label: '640×400', widthPx: 640, heightPx: 400 },
  { label: '960×600', widthPx: 960, heightPx: 600 },
  { label: '1280×800', widthPx: 1280, heightPx: 800 },
] as const;

export type WindowSize = (typeof WINDOW_SIZES)[number];

/** How fine the tiles are: the game's full frame rate, or smaller tiles that still stay playable. */
export type Detail = 'smooth' | 'sharp';

/** The tile sizes offered for one window. */
export interface WindowPresets {
  readonly windowSize: WindowSize;
  /** 160×100 = 16,000 tiles, which the SVG paths renderer draws at the game's full frame rate. */
  readonly smoothTileSizePx: number;
  /** The smallest tile that still renders at 20 fps or more, with its median renders per second on a production build; null when smooth is already the smallest tile. */
  readonly sharp: { readonly tileSizePx: number; readonly framesPerSecond: number } | null;
}

/** A window size and tile size to switch to in one step. */
export interface Preset {
  readonly windowSize: WindowSize;
  readonly tileSizePx: number;
}

/** DOOM ticks 35 times a second, so no preset can render more frames than that. */
export const SMOOTH_FRAMES_PER_SECOND = 35;

export const WINDOW_PRESETS: readonly WindowPresets[] = [
  { windowSize: WINDOW_SIZES[0], smoothTileSizePx: 2, sharp: null },
  { windowSize: WINDOW_SIZES[1], smoothTileSizePx: 4, sharp: { tileSizePx: 3, framesPerSecond: 25 } },
  { windowSize: WINDOW_SIZES[2], smoothTileSizePx: 6, sharp: { tileSizePx: 4, framesPerSecond: 20 } },
  { windowSize: WINDOW_SIZES[3], smoothTileSizePx: 8, sharp: { tileSizePx: 6, framesPerSecond: 24 } },
];

export const DEFAULT_PRESET: Preset = { windowSize: WINDOW_SIZES[2], tileSizePx: 4 };

/** The presets offered for a window; every window in WINDOW_SIZES has an entry. */
export const findWindowPresets = (windowSize: WindowSize): WindowPresets | null =>
  WINDOW_PRESETS.find((presets) => presets.windowSize.label === windowSize.label) ?? null;

/** The tile size a window uses at a detail level, falling back to smooth where the window has no sharp preset. */
export const resolveTileSizePx = (presets: WindowPresets, detail: Detail) =>
  detail === 'sharp' && presets.sharp ? presets.sharp.tileSizePx : presets.smoothTileSizePx;

/** Which detail level the current tile size matches for its window, or null for a hand-picked tile size. */
export const findActiveDetail = (windowSize: WindowSize, tileSizePx: number): Detail | null => {
  const presets = findWindowPresets(windowSize);
  if (presets?.smoothTileSizePx === tileSizePx) {
    return 'smooth';
  }
  if (presets?.sharp?.tileSizePx === tileSizePx) {
    return 'sharp';
  }
  return null;
};
