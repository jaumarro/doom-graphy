import type { ReactElement } from 'react';

import { defineGeomRenderer, type GeomStyleReaders, type SceneLayer } from '@graphysdk/react';
import type { HoverHit } from '@graphysdk/viz-engine';
import { getTileRectBounds } from '@graphysdk/viz-engine';

const HOVER_OUTLINE_WIDTH_PX = 2;
// Graphy's own hover affordance colour, so the ring matches the built-in geoms' outlines.
const HOVER_OUTLINE_COLOR = '#ffffff';

interface TilePaintProps {
  layer: SceneLayer;
  styleReaders: GeomStyleReaders;
  panelWidth: number;
  panelHeight: number;
}

/**
 * Builds one SVG path per fill: each tile is a square subpath, and a tile directly right of a same-coloured
 * tile extends that square into a run instead of starting a new one.
 */
const buildPathsByFill = ({ layer, styleReaders, panelWidth, panelHeight }: TilePaintProps): Map<string, string> => {
  const pathsByFill = new Map<string, string>();
  let runFill = '';
  let runLeft = 0;
  let runRight = 0;
  let runTop = 0;
  let runHeight = 0;

  const flushRun = () => {
    if (runFill === '') {
      return;
    }
    const subpath = `M${runLeft} ${runTop}h${runRight - runLeft}v${runHeight}h${runLeft - runRight}z`;
    pathsByFill.set(runFill, (pathsByFill.get(runFill) ?? '') + subpath);
  };

  for (const observation of layer.data) {
    const bounds = getTileRectBounds(observation);
    if (!bounds) {
      continue;
    }
    const fill = styleReaders.get('color', observation);
    const left = Math.round(bounds.x * panelWidth);
    const right = Math.round((bounds.x + bounds.width) * panelWidth);
    const top = Math.round(bounds.y * panelHeight);
    const isRunContinued = fill === runFill && top === runTop && left === runRight;
    if (isRunContinued) {
      runRight = right;
      continue;
    }
    flushRun();
    runFill = fill;
    runLeft = left;
    runRight = right;
    runTop = top;
    runHeight = Math.round((bounds.y + bounds.height) * panelHeight) - top;
  }
  flushRun();

  return pathsByFill;
};

const SvgPathTiles = ({ layer, styleReaders, panelWidth, panelHeight }: TilePaintProps) => {
  const paths: ReactElement[] = [];
  for (const [fill, pathData] of buildPathsByFill({ layer, styleReaders, panelWidth, panelHeight })) {
    paths.push(<path key={fill} d={pathData} fill={fill} />);
  }

  return <g shapeRendering="crispEdges">{paths}</g>;
};

interface HoveredTileOutlineProps {
  primary: HoverHit;
  panelWidth: number;
  panelHeight: number;
}

/**
 * A ring just outside the hovered tile. Unlike the built-in hover it repaints no fill: the hovered observation is
 * from the frame the pointer last moved on, so the tile underneath stays the live one.
 */
const HoveredTileOutline = ({ primary, panelWidth, panelHeight }: HoveredTileOutlineProps) => {
  const bounds = getTileRectBounds(primary.observation);
  if (!bounds) {
    return null;
  }
  const strokeOffset = HOVER_OUTLINE_WIDTH_PX / 2;
  return (
    <rect
      x={Math.round(bounds.x * panelWidth) - strokeOffset}
      y={Math.round(bounds.y * panelHeight) - strokeOffset}
      width={Math.round(bounds.width * panelWidth) + HOVER_OUTLINE_WIDTH_PX}
      height={Math.round(bounds.height * panelHeight) + HOVER_OUTLINE_WIDTH_PX}
      fill="none"
      stroke={HOVER_OUTLINE_COLOR}
      strokeWidth={HOVER_OUTLINE_WIDTH_PX}
    />
  );
};

/**
 * Replaces only the paint of the built-in `tile`: edge-to-edge squares as one SVG path per fill, so a DOOM
 * frame (at most 256 palette colours) costs at most 256 DOM nodes however many tiles it has.
 */
export const svgPathTileRenderer = defineGeomRenderer('tile', {
  coord: 'cartesian',
  swatchShape: 'square',
  render: ({ layer, styleReaders, panelRect }) => (
    <SvgPathTiles
      layer={layer}
      styleReaders={styleReaders}
      panelWidth={panelRect.width}
      panelHeight={panelRect.height}
    />
  ),
  renderHover: ({ primary, panelRect }) => (
    <HoveredTileOutline primary={primary} panelWidth={panelRect.width} panelHeight={panelRect.height} />
  ),
  renderHoverCompanions: () => null,
});
