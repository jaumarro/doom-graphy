import { createContext, type PointerEvent, type ReactNode, useContext, useMemo, useState } from 'react';

import { type Data, DefaultTooltip, type TooltipSlotProps } from '@graphysdk/react';

import type { TileGrid } from './doom-frame.utils';
import layoutStyles from './doom-heatmap.module.css';

const FULL_TURN = Math.PI * 2;
// Graphy's radial scale stops short of the rim: its last ring ends at 1/1.075 of the disk's radius.
const RADIAL_SCALE_EXTENT = 1 / 1.075;

interface HoveredTile {
  column: number;
  row: number;
}

interface LiveTile extends HoveredTile {
  pixelColor: string;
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
    const observation = data.rows[hoveredTile.row * grid.columnCount + hoveredTile.column];
    if (typeof observation?.pixelColor !== 'string') {
      return null;
    }
    return { ...hoveredTile, pixelColor: observation.pixelColor };
  }, [data, grid.columnCount, hoveredTile]);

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

/**
 * Graphy's own tooltip body, with the same single row in every chart type: the hovered tile's position and its colour
 * in the frame on screen now, beside a square swatch.
 */
export const LiveTileTooltip = ({ content }: TooltipSlotProps) => {
  const liveTile = useContext(LiveTileContext);
  if (!liveTile) {
    return null;
  }
  const liveContent = {
    ...content,
    header: `x ${liveTile.column} · y ${liveTile.row}`,
    rows: [
      {
        key: 'pixelColor',
        geom: 'tile',
        label: 'pixelColor',
        value: liveTile.pixelColor,
        swatchColor: liveTile.pixelColor,
        swatchLineType: 'solid' as const,
        isPrimary: true,
      },
    ],
  };
  return <DefaultTooltip content={liveContent} />;
};
