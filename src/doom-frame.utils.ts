import type { Data } from '@graphysdk/react';

import type { DoomFrame } from './doom-wasm';

/** How many tiles the heatmap lays out across and down. */
export interface TileGrid {
  columnCount: number;
  rowCount: number;
}

const HEX_BYTES = Array.from({ length: 256 }, (_unused, byte) => byte.toString(16).padStart(2, '0'));

const readHexByte = (frame: DoomFrame, offset: number) => HEX_BYTES[frame.bgra[offset] ?? 0] ?? '00';

// Rec. 709 luma weights, applied to the stored bytes.
const RED_WEIGHT = 0.2126;
const GREEN_WEIGHT = 0.7152;
const BLUE_WEIGHT = 0.0722;
const LUMINANCE_DECIMALS = 1000;

/** How bright a BGRA pixel looks, from 0 (black) to 1 (white). */
const readLuminance = (frame: DoomFrame, offset: number) => {
  const weightedSum =
    RED_WEIGHT * (frame.bgra[offset + 2] ?? 0) +
    GREEN_WEIGHT * (frame.bgra[offset + 1] ?? 0) +
    BLUE_WEIGHT * (frame.bgra[offset] ?? 0);
  return Math.round((weightedSum / 255) * LUMINANCE_DECIMALS) / LUMINANCE_DECIMALS;
};

/**
 * Samples the game pixel at the centre of each tile, so every tile keeps an exact DOOM palette colour and a
 * frame never carries more than 256 distinct fills, or 256 distinct luminances. Row 0 is the top of the frame.
 */
export const sampleFrameToData = (frame: DoomFrame, grid: TileGrid): Data => {
  const rows: Array<{ tileColumn: number; tileRow: number; pixelColor: string; luminance: number; scanline: number }> =
    [];

  for (let tileRow = 0; tileRow < grid.rowCount; tileRow++) {
    const pixelRow = Math.floor(((tileRow + 0.5) * frame.height) / grid.rowCount);

    for (let tileColumn = 0; tileColumn < grid.columnCount; tileColumn++) {
      const pixelColumn = Math.floor(((tileColumn + 0.5) * frame.width) / grid.columnCount);
      const offset = (pixelRow * frame.width + pixelColumn) * 4;
      const pixelColor = `#${readHexByte(frame, offset + 2)}${readHexByte(frame, offset + 1)}${readHexByte(frame, offset)}`;
      // 0 on even rows and 1 on odd ones, so a spec can filter alternate rows into CRT scanlines.
      const scanline = tileRow % 2;
      rows.push({ tileColumn, tileRow, pixelColor, luminance: readLuminance(frame, offset), scanline });
    }
  }

  return {
    columns: [
      { key: 'tileColumn' },
      { key: 'tileRow' },
      { key: 'pixelColor' },
      { key: 'luminance' },
      { key: 'scanline' },
    ],
    rows,
  };
};
