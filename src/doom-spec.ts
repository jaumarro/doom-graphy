import { config, createSpec, geom, pipe, scale, style, styles } from '@graphysdk/react';

import type { TileGrid } from './doom-frame.utils';

// Set here rather than left to the engine's defaults, because the page adds it to the chart's size to keep tiles
// exactly their size in pixels.
export const CHART_PADDING_PX = 16;

// The page's own faces, loaded by its stylesheet, so the chart's text matches the page around it.
const DOOM_FONT_STACK = "'DOOM 2016 Text', Impact, sans-serif";
const TERMINAL_FONT_STACK = "'Courier New', ui-monospace, monospace";

const listIndices = (count: number) => Array.from({ length: count }, (_unused, index) => index);

/** The Graphy spec for DOOM's screen: x and y are tile positions and the colour is the pixel, drawn as tiles. */
export const createDoomSpec = (grid: TileGrid) =>
  pipe(
    createSpec({ x: 'tileColumn', y: 'tileRow', color: 'pixelColor' }),
    geom.tile({ dataLabels: { showDataLabels: false } }),
    scale.x.discrete({ domain: listIndices(grid.columnCount) }),
    scale.y.discrete({ domain: listIndices(grid.rowCount) }),
    // No range: each hex string passes straight through as the mark's fill.
    scale.color.discrete(),
    styles({
      // Both borders inset the panel by 1px, which would make tiles fractionally narrower than the tile size.
      defaults: [
        style.graph({ padding: CHART_PADDING_PX, borderWidth: 0, background: '#0b0908', fontFamily: DOOM_FONT_STACK }),
        style.panelBorder({ strokeWidth: 0 }),
        style.tooltip({
          background: '#1c1a17',
          borderColor: '#6b6258',
          borderWidth: 2,
          borderRadius: 0,
          shadow: 'none',
        }),
        style.tooltip.heading({ fontFamily: DOOM_FONT_STACK, fontSize: 18, textColor: '#ffcc33' }),
        style.tooltip.label({ fontFamily: TERMINAL_FONT_STACK, textColor: '#b89c6d' }),
        style.tooltip.value({ fontFamily: TERMINAL_FONT_STACK, textColor: '#eadbb6' }),
      ],
      // Hovering a mark would otherwise fade every other one.
      overrides: [style.geom({ alpha: 1 }, { state: 'dimmed' })],
    }),
    config({
      axes: {
        x: { isVisible: false, grid: { isVisible: false }, ticks: { isVisible: false } },
        y: { isVisible: false, grid: { isVisible: false }, ticks: { isVisible: false } },
      },
      legend: { position: 'none' },
      // The page sizes the chart to its panel exactly, so there is no footer to make room for.
      content: { brandMark: { enabled: false } },
    })
  );

/** The spec as the page shows it: createDoomSpec without the styling and config that hide its chrome. */
export const SPEC_SNIPPET = `pipe(
  createSpec({ x: 'tileColumn', y: 'tileRow', color: 'pixelColor' }),
  geom.tile(),
  scale.x.discrete({ domain: columnIndices }),
  scale.y.discrete({ domain: rowIndices }),
  scale.color.discrete(),
)`;
