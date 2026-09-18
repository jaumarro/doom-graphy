import { scale, transform } from '@graphysdk/react';

export type ThemeName = 'original' | 'thermal' | 'game-boy' | 'sepia' | 'noir' | 'crt';

export const THEMES: ReadonlyArray<{ readonly name: ThemeName; readonly label: string }> = [
  { name: 'original', label: 'Original' },
  { name: 'thermal', label: 'Thermal' },
  { name: 'game-boy', label: 'Game Boy' },
  { name: 'sepia', label: 'Sepia' },
  { name: 'noir', label: 'Noir' },
  { name: 'crt', label: 'CRT' },
];

type ContinuousColorOptions = NonNullable<Parameters<typeof scale.color.continuous>[0]>;

// Every frame shares one ramp, rather than each stretching it between its own darkest and brightest tile.
const LUMINANCE_DOMAIN = { domainMin: 0, domainMax: 1 };

// A named sequential scheme.
const THERMAL_OPTIONS: ContinuousColorOptions = { scheme: 'inferno', ...LUMINANCE_DOMAIN };
// Several stops, blended in RGB rather than the default Lab space.
const GAME_BOY_OPTIONS: ContinuousColorOptions = {
  range: ['#0f380f', '#306230', '#8bac0f', '#9bbc0f'],
  interpolate: 'rgb',
  ...LUMINANCE_DOMAIN,
};
// A ramp read through a square root, which lifts DOOM's dark corridors like an overexposed old print.
const SEPIA_OPTIONS: ContinuousColorOptions = {
  range: ['#1b120b', '#704214', '#f3e3c3'],
  transform: 'sqrt',
  ...LUMINANCE_DOMAIN,
};
// DOOM's pixels mostly sit below 0.45, so the whole ramp is spent there and anything brighter clips to white.
const NOIR_OPTIONS: ContinuousColorOptions = {
  range: ['#000000', '#ffffff'],
  domainMin: 0,
  domainMax: 0.45,
  clamp: true,
};

/** How a theme colors a tile: the column it reads, the Graphy color scale that maps it, and that scale as code. */
export interface ColorEncoding {
  field: 'pixelColor' | 'luminance';
  colorScale: ReturnType<typeof scale.color.discrete> | ReturnType<typeof scale.color.continuous>;
  snippet: string;
}

/** Prints a scale option value as the code that builds it, so the page shows exactly what the chart runs. */
const formatOption = (value: unknown): string => {
  if (typeof value === 'string') {
    return `'${value}'`;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(formatOption).join(', ')}]`;
  }
  throw new Error(`Cannot print scale option ${typeof value}`);
};

/** Prints builder options one property per line, as a formatter would once they outgrow a single line. */
const formatOptions = (options: object) => {
  const lines = Object.entries(options).map(([key, value]) => `  ${key}: ${formatOption(value)},`);
  return `{\n${lines.join('\n')}\n}`;
};

const describeLuminanceRamp = (options: ContinuousColorOptions): ColorEncoding => ({
  field: 'luminance',
  colorScale: scale.color.continuous(options),
  snippet: `scale.color.continuous(${formatOptions(options)})`,
});

/** Rows a theme drops before drawing, and that transform as code. */
export interface RowFilter {
  transform: ReturnType<typeof transform.filter>;
  snippet: string;
}

// Keeps the even rows, so the chart's background shows through the odd ones as scanlines.
const SCANLINE_FILTER_OPTIONS = { variableName: 'scanline', operator: 'eq', value: 0 } as const;

const SCANLINE_FILTER: RowFilter = {
  transform: transform.filter(SCANLINE_FILTER_OPTIONS),
  snippet: `transform.filter(${formatOptions(SCANLINE_FILTER_OPTIONS)})`,
};

/** The rows a theme drops before drawing, or null when it draws them all. */
export const resolveRowFilter = (theme: ThemeName): RowFilter | null => {
  if (theme === 'crt') {
    return SCANLINE_FILTER;
  }
  return null;
};

/** The tooltip's paint for one theme, so hovering a tile reads in the same colors as the screen. */
export interface TooltipColors {
  background: string;
  border: string;
  heading: string;
  label: string;
  value: string;
}

const TOOLTIP_COLORS: Record<ThemeName, TooltipColors> = {
  original: { background: '#1c1a17', border: '#6b6258', heading: '#ffcc33', label: '#b89c6d', value: '#eadbb6' },
  thermal: { background: '#160b39', border: '#932667', heading: '#fcb519', label: '#dd513a', value: '#fcffa4' },
  'game-boy': { background: '#0f380f', border: '#306230', heading: '#9bbc0f', label: '#8bac0f', value: '#9bbc0f' },
  sepia: { background: '#2a1d12', border: '#8b5a2b', heading: '#f3e3c3', label: '#b08d5a', value: '#e8d5b0' },
  noir: { background: '#000000', border: '#ffffff', heading: '#ffffff', label: '#9a9a9a', value: '#e6e6e6' },
  crt: { background: '#050805', border: '#2f6f3a', heading: '#7dff9a', label: '#4fbf6a', value: '#c8ffd4' },
};

/** The tooltip colors a theme applies to the DOOM spec. */
export const resolveTooltipColors = (theme: ThemeName) => TOOLTIP_COLORS[theme];

/** The color encoding a theme applies to the DOOM spec. */
export const resolveColorEncoding = (theme: ThemeName): ColorEncoding => {
  switch (theme) {
    case 'original':
    case 'crt':
      // No range: each hex string passes straight through as the mark's fill.
      return { field: 'pixelColor', colorScale: scale.color.discrete(), snippet: 'scale.color.discrete()' };
    case 'thermal':
      return describeLuminanceRamp(THERMAL_OPTIONS);
    case 'game-boy':
      return describeLuminanceRamp(GAME_BOY_OPTIONS);
    case 'sepia':
      return describeLuminanceRamp(SEPIA_OPTIONS);
    case 'noir':
      return describeLuminanceRamp(NOIR_OPTIONS);
  }
};
