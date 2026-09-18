import { useEffect, useRef, useState } from 'react';

import type { Data } from '@graphysdk/react';

import { sampleFrameToData, type TileGrid } from './doom-frame.utils';
import type { DoomFrame } from './doom-wasm';
import type { DoomSession } from './start-doom-worker';

const RENDER_RATE_WINDOW_MS = 1000;

/**
 * Samples the newest game frame once the previous chart render has committed, then hands its buffer back to the
 * worker, so a slow render drops the frames drawn meanwhile rather than falling behind. Returns the chart data
 * and a count of frames sampled so far.
 */
export const useFrameData = (
  frameRef: { current: DoomFrame | null },
  sessionRef: { current: DoomSession | null },
  grid: TileGrid
) => {
  const [data, setData] = useState<Data | null>(null);
  const sampledFrameCountRef = useRef(0);

  useEffect(() => {
    let frameRequest = 0;
    const pullFrame = () => {
      const frame = frameRef.current;
      if (!frame) {
        frameRequest = requestAnimationFrame(pullFrame);
        return;
      }
      frameRef.current = null;
      sampledFrameCountRef.current += 1;
      setData(sampleFrameToData(frame, grid));
      sessionRef.current?.releaseFrame(frame);
    };
    frameRequest = requestAnimationFrame(pullFrame);
    return () => cancelAnimationFrame(frameRequest);
  }, [data, grid, frameRef, sessionRef]);

  return { data, sampledFrameCountRef };
};

/** How many frames were sampled in the last second, refreshed once a second. */
export const useRendersPerSecond = (sampledFrameCountRef: { current: number }) => {
  const [rendersPerSecond, setRendersPerSecond] = useState(0);

  useEffect(() => {
    let previousCount = sampledFrameCountRef.current;
    const interval = window.setInterval(() => {
      setRendersPerSecond(sampledFrameCountRef.current - previousCount);
      previousCount = sampledFrameCountRef.current;
    }, RENDER_RATE_WINDOW_MS);
    return () => window.clearInterval(interval);
  }, [sampledFrameCountRef]);

  return rendersPerSecond;
};
