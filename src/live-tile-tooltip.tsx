import { createContext, type PointerEvent, type ReactNode, useContext, useMemo, useState } from 'react';

import {
  type Data,
  DefaultTooltip,
  type SceneLayer,
  type TooltipSlotProps,
  useSceneSelector,
  useStyleReaders,
} from '@graphysdk/react';
import type { Observation } from '@graphysdk/viz-engine';

import type { TileGrid } from './doom-frame.utils';
import layoutStyles from './doom-heatmap.module.css';
import type { ColorEncoding } from './doom-themes';

const FULL_TURN = Math.PI * 2;
// Graphy's radial scale stops short of the rim: its last ring ends at 1/1.075 of the disk's radius.
const RADIAL_SCALE_EXTENT = 1 / 1.075;

interface HoveredTile {
  column: number;
  row: number;
}

interface LiveTile extends HoveredTile {
  /** Where the tile sits in the frame's rows, and so in the chart layer's observations. */
  rowIndex: number;
  colorField: ColorEncoding['field'];
  colorValue: string | number;
}

interface PanelPoint {
  x: number;
  y: number;
  panelWidth: number;
  panelHeight: number;
}

const LiveTileContext = createContext<LiveTile | null>(null);

const findGridTile = ({ x, y, panelWidth, panelHeight }: PanelPoint, grid: TileGrid): HoveredTile | null => {
  const column = Math.floor((x / panelWidth) * grid.columnCount);
  const row = Math.floor((y / panelHeight) * grid.rowCount);
  if (column < 0 || column >= grid.columnCount || row < 0 || row >= grid.rowCount) {
    return null;
  }
  return { column, row };
};

/**
 * Graphy inscribes a polar chart's disk in the panel's shorter side and turns clockwise from 12 o'clock with the
 * first column centred there. The rows run from the last at the centre to row 0 on the rim.
 */
const findPolarTile = ({ x, y, panelWidth, panelHeight }: PanelPoint, grid: TileGrid): HoveredTile | null => {
  const offsetRight = x - panelWidth / 2;
  const offsetUp = panelHeight / 2 - y;
  const radiusFraction =
    Math.hypot(offsetRight, offsetUp) / ((Math.min(panelWidth, panelHeight) / 2) * RADIAL_SCALE_EXTENT);
  if (radiusFraction >= 1) {
    return null;
  }
  const angle = (Math.atan2(offsetRight, offsetUp) + FULL_TURN) % FULL_TURN;
  const column = Math.round((angle / FULL_TURN) * grid.columnCount) % grid.columnCount;
  const row = grid.rowCount - 1 - Math.floor(radiusFraction * grid.rowCount);
  return { column, row };
};

interface LiveTileProviderProps {
  data: Data;
  grid: TileGrid;
  tileSizePx: number;
  isPolar: boolean;
  colorField: ColorEncoding['field'];
  panelLeftPx: number;
  panelTopPx: number;
  children: ReactNode;
}

/**
 * Tracks the tile under the pointer and reads its colour from the latest frame. Graphy's hover engine only re-reads
 * the data when the pointer moves, so without this a still cursor shows the pixel from the frame it stopped on.
 */
export const LiveTileProvider = ({
  data,
  grid,
  tileSizePx,
  isPolar,
  colorField,
  panelLeftPx,
  panelTopPx,
  children,
}: LiveTileProviderProps) => {
  const [hoveredTile, setHoveredTile] = useState<HoveredTile | null>(null);

  const trackPointer = (event: PointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const point: PanelPoint = {
      x: event.clientX - bounds.left - panelLeftPx,
      y: event.clientY - bounds.top - panelTopPx,
      panelWidth: grid.columnCount * tileSizePx,
      panelHeight: grid.rowCount * tileSizePx,
    };
    const nextTile = isPolar ? findPolarTile(point, grid) : findGridTile(point, grid);
    setHoveredTile((current) => {
      if (current?.column === nextTile?.column && current?.row === nextTile?.row) {
        return current;
      }
      return nextTile;
    });
  };

  const liveTile = useMemo<LiveTile | null>(() => {
    if (!hoveredTile) {
      return null;
    }
    const rowIndex = hoveredTile.row * grid.columnCount + hoveredTile.column;
    const colorValue = data.rows[rowIndex]?.[colorField];
    if (typeof colorValue !== 'string' && typeof colorValue !== 'number') {
      return null;
    }
    return { ...hoveredTile, rowIndex, colorField, colorValue };
  }, [data, grid.columnCount, hoveredTile, colorField]);

  return (
    <div
      className={layoutStyles.pointerSurface}
      onPointerMove={trackPointer}
      onPointerLeave={() => setHoveredTile(null)}
    >
      <LiveTileContext value={liveTile}>{children}</LiveTileContext>
    </div>
  );
};

interface LiveTileTooltipBodyProps extends TooltipSlotProps {
  liveTile: LiveTile;
  layer: SceneLayer;
}

/** The chart has one layer: the tiles, or the points of the radial chart. */
const selectTileLayer = (scene: { layers: readonly SceneLayer[] }) => scene.layers[0] ?? null;

/** The hovered tile's observation. A filtered layer holds fewer rows, so the frame's row index is only a first guess. */
const findTileObservation = (layer: SceneLayer, liveTile: LiveTile) => {
  const isHoveredTile = (observation: Observation) =>
    observation.tileColumn === liveTile.column && observation.tileRow === liveTile.row;
  const indexedObservation = layer.data.getAt(liveTile.rowIndex);
  if (indexedObservation && isHoveredTile(indexedObservation)) {
    return indexedObservation;
  }
  return layer.data.findFirst(isHoveredTile);
};

/** Reads the swatch from the scene Graphy compiled for the frame on screen, so it is the color the theme painted. */
const LiveTileTooltipBody = ({ content, liveTile, layer }: LiveTileTooltipBodyProps) => {
  const styleReaders = useStyleReaders(layer);
  const observation = findTileObservation(layer, liveTile);
  // A tile the theme filtered out isn't drawn, so there is nothing to describe.
  if (!observation) {
    return null;
  }
  const swatchColor = styleReaders.get('color', observation);
  const liveContent = {
    ...content,
    header: `x ${liveTile.column} · y ${liveTile.row}`,
    rows: [
      {
        key: liveTile.colorField,
        geom: 'tile',
        label: liveTile.colorField,
        value: String(liveTile.colorValue),
        swatchColor,
        swatchLineType: 'solid' as const,
        isPrimary: true,
      },
    ],
  };
  return <DefaultTooltip content={liveContent} />;
};

/**
 * Graphy's own tooltip body, with the same single row in every chart type: the hovered tile's position and the value
 * its color comes from in the frame on screen now, beside a square swatch.
 */
export const LiveTileTooltip = (props: TooltipSlotProps) => {
  const liveTile = useContext(LiveTileContext);
  const layer = useSceneSelector(selectTileLayer);
  if (!liveTile || !layer) {
    return null;
  }
  return <LiveTileTooltipBody {...props} liveTile={liveTile} layer={layer} />;
};
