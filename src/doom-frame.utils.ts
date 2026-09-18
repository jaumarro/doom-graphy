import type { Data } from '@graphysdk/react';

import type { DoomFrame } from './doom-wasm';

/** How many tiles the heatmap lays out across and down. */
export interface TileGrid {
  columnCount: number;
  rowCount: number;
}

const HEX_BYTES = Array.from({ length: 256 }, (_unused, byte) => byte.toString(16).padStart(2, '0'));

const readHexByte = (frame: DoomFrame, offset: number) => HEX_BYTES[frame.bgra[offset] ?? 0] ?? '00';

/**
 * Samples the game pixel at the centre of each tile, so every tile keeps an exact DOOM palette colour and a
 * frame never carries more than 256 distinct fills. Row 0 is the top of the frame.
 */
export const sampleFrameToData = (frame: DoomFrame, grid: TileGrid): Data => {
  const rows: Array<{ tileColumn: number; tileRow: number; pixelColor: string }> = [];

  for (let tileRow = 0; tileRow < grid.rowCount; tileRow++) {
    const pixelRow = Math.floor(((tileRow + 0.5) * frame.height) / grid.rowCount);

    for (let tileColumn = 0; tileColumn < grid.columnCount; tileColumn++) {
      const pixelColumn = Math.floor(((tileColumn + 0.5) * frame.width) / grid.columnCount);
      const offset = (pixelRow * frame.width + pixelColumn) * 4;
      const pixelColor = `#${readHexByte(frame, offset + 2)}${readHexByte(frame, offset + 1)}${readHexByte(frame, offset)}`;
      rows.push({ tileColumn, tileRow, pixelColor });
    }
  }

  return { columns: [{ key: 'tileColumn' }, { key: 'tileRow' }, { key: 'pixelColor' }], rows };
};
