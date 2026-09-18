import { config, coord, createSpec, geom, pipe, scale, style, styles } from '@graphysdk/react';

import type { TileGrid } from './doom-frame.utils';

// Set here rather than left to the engine's defaults, because the page adds them to the chart's size to keep tiles
// exactly their size in pixels.
export const CHART_PADDING_PX = 16;
export const CHART_HEADER_GAP_PX = 12;
export const CHART_FOOTER_GAP_PX = 12;

export type ChartType = 'heatmap' | 'radial';

export const CHART_TYPES: ReadonlyArray<{ readonly type: ChartType; readonly label: string }> = [
  { type: 'heatmap', label: 'Heatmap' },
  { type: 'radial', label: 'Radial' },
];

// The page's own faces, loaded by its stylesheet, so the chart's text matches the page around it.
const DOOM_FONT_STACK = "'DOOM 2016 Text', Impact, sans-serif";
const TERMINAL_FONT_STACK = "'Courier New', ui-monospace, monospace";

const listIndices = (count: number) => Array.from({ length: count }, (_unused, index) => index);

const listIndicesDescending = (count: number) => Array.from({ length: count }, (_unused, index) => count - 1 - index);

const createBaseSpec = (grid: TileGrid, tileSizePx: number) =>
  pipe(
    createSpec({ x: 'tileColumn', y: 'tileRow', color: 'pixelColor' }),
    scale.x.discrete({ domain: listIndices(grid.columnCount) }),
    // No range: each hex string passes straight through as the mark's fill.
    scale.color.discrete(),
    styles({
      // Both borders inset the panel by 1px, which would make tiles fractionally narrower than the tile size.
      defaults: [
        style.graph({ padding: CHART_PADDING_PX, borderWidth: 0, background: '#0b0908', fontFamily: DOOM_FONT_STACK }),
        style.header({ margin: { bottom: CHART_HEADER_GAP_PX } }),
        style.footer({ margin: { top: CHART_FOOTER_GAP_PX } }),
        style.panelBorder({ strokeWidth: 0 }),
        style.geom.point({ size: tileSizePx, borderWidth: 0 }),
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
      // Hidden ticks matter for the radial chart too: Graphy insets a polar disk by its widest rim label.
      axes: {
        x: { isVisible: false, grid: { isVisible: false }, ticks: { isVisible: false } },
        y: { isVisible: false, grid: { isVisible: false }, ticks: { isVisible: false } },
      },
      legend: { position: 'none' },
      content: { brandMark: { enabled: true, placement: 'footer', variant: 'full' } },
    })
  );

/** The Graphy spec for DOOM's screen: x and y are tile positions and the colour is the pixel, drawn as `chartType`. */
export const createDoomSpec = (grid: TileGrid, chartType: ChartType, tileSizePx: number) => {
  const baseSpec = createBaseSpec(grid, tileSizePx);
  switch (chartType) {
    case 'heatmap':
      return pipe(
        baseSpec,
        geom.tile({ dataLabels: { showDataLabels: false } }),
        scale.y.discrete({ domain: listIndices(grid.rowCount) })
      );
    case 'radial':
      // Points draw the first row of a discrete y nearest the origin, so the rows run in reverse to put row 0 on the rim.
      return pipe(
        baseSpec,
        geom.point(),
        scale.y.discrete({ domain: listIndicesDescending(grid.rowCount) }),
        coord.polar({ theta: 'x' })
      );
  }
};

const MARK_SNIPPETS: Record<ChartType, string> = {
  heatmap: 'geom.tile(),',
  radial: "geom.point(),\n  coord.polar({ theta: 'x' }),",
};

const buildSpecSnippet = (chartType: ChartType) => `pipe(
  createSpec({ x: 'tileColumn', y: 'tileRow', color: 'pixelColor' }),
  ${MARK_SNIPPETS[chartType]}
  scale.x.discrete({ domain: columnIndices }),
  scale.y.discrete({ domain: rowIndices }),
  scale.color.discrete(),
)`;

/** Each chart type's spec as the page shows it: createDoomSpec without the styling and config that hide its chrome. */
export const SPEC_SNIPPETS: Record<ChartType, string> = {
  heatmap: buildSpecSnippet('heatmap'),
  radial: buildSpecSnippet('radial'),
};
