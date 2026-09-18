import { useEffect, useMemo, useRef, useState } from 'react';

import { GraphProvider, GraphRenderer } from '@graphysdk/react';

import type { TileGrid } from './doom-frame.utils';
import layoutStyles from './doom-heatmap.module.css';
import { CHART_PADDING_PX, createDoomSpec } from './doom-spec';
import type { DoomFrame } from './doom-wasm';
import { type DoomSession, startDoomWorker } from './start-doom-worker';
import { useDoomKeyboard } from './use-doom-keyboard';
import { useFrameData } from './use-frame-data';

// Not committed: GPL-2.0, embeds the shareware WAD, and is patched to play sound. Build it into this folder.
const DOOM_WASM_URL = new URL('./doom.wasm', import.meta.url).href;

// Quitting DOOM from its menu leads here.
const GRAPHY_URL = 'https://graphy.dev';

// 160×100 = 16,000 tiles.
const WINDOW_WIDTH_PX = 640;
const WINDOW_HEIGHT_PX = 400;
const TILE_SIZE_PX = 4;

const GRID: TileGrid = {
  columnCount: Math.floor(WINDOW_WIDTH_PX / TILE_SIZE_PX),
  rowCount: Math.floor(WINDOW_HEIGHT_PX / TILE_SIZE_PX),
};

interface ControlHint {
  keys: readonly string[];
  action: string;
}

const KEY_HINTS: readonly ControlHint[] = [
  { keys: ['W', 'S'], action: 'move' },
  { keys: ['A', 'D'], action: 'turn' },
  { keys: ['Q', 'E'], action: 'strafe' },
  { keys: ['F'], action: 'fire' },
  { keys: ['Space'], action: 'use' },
  { keys: ['[', ']'], action: 'weapon' },
  { keys: ['Esc'], action: 'menu' },
];

const renderKeyCaps = (keys: readonly string[]) =>
  keys.map((key) => (
    <kbd key={key} className={layoutStyles.key}>
      {key}
    </kbd>
  ));

/** The demo page: DOOM runs in a worker and every frame it draws is rendered as a Graphy heatmap. */
export const DoomHeatmap = () => {
  const [gameError, setGameError] = useState<string | null>(null);
  const frameRef = useRef<DoomFrame | null>(null);
  const sessionRef = useRef<DoomSession | null>(null);

  useEffect(() => {
    const session = startDoomWorker(DOOM_WASM_URL, {
      onFrame: (frame) => {
        frameRef.current = frame;
      },
      onQuit: () => window.location.assign(GRAPHY_URL),
      onError: setGameError,
    });
    sessionRef.current = session;

    return () => {
      session.stop();
      sessionRef.current = null;
      frameRef.current = null;
    };
  }, []);

  useDoomKeyboard(sessionRef);
  const spec = useMemo(() => createDoomSpec(GRID), []);
  const { data } = useFrameData(frameRef, sessionRef, GRID);

  const graphWidthPx = GRID.columnCount * TILE_SIZE_PX + 2 * CHART_PADDING_PX;
  const graphHeightPx = GRID.rowCount * TILE_SIZE_PX + 2 * CHART_PADDING_PX;

  const renderScreen = () => {
    if (gameError) {
      return <div className={layoutStyles.errorMessage}>{gameError}</div>;
    }
    if (!data) {
      return <div className={layoutStyles.message}>Loading DOOM…</div>;
    }
    return (
      <GraphProvider
        input={spec}
        data={data}
        colorScheme="dark"
        onError={(errors) => console.error('[graphy] compile failed', errors)}
      >
        <GraphRenderer sizing={{ mode: 'fixed', width: graphWidthPx, height: graphHeightPx }} animation={false} />
      </GraphProvider>
    );
  };

  return (
    <div className={layoutStyles.page}>
      <div className={layoutStyles.hero}>
        <header className={layoutStyles.header}>
          {/* The title font draws its DOOM logo for the "doomlogo" ligature. */}
          <h1 className={layoutStyles.title} aria-label="Doom">
            <span aria-hidden="true">doomlogo</span>
          </h1>
          <p className={layoutStyles.subtitle}>Can a Graphy chart run it?</p>
        </header>

        <div className={layoutStyles.screen} style={{ width: graphWidthPx, height: graphHeightPx }}>
          {renderScreen()}
        </div>
      </div>

      <div className={layoutStyles.controls}>
        <ul className={layoutStyles.help}>
          {KEY_HINTS.map((hint) => (
            <li key={hint.action}>
              {renderKeyCaps(hint.keys)}
              {hint.action}
            </li>
          ))}
        </ul>
      </div>

      <footer className={layoutStyles.credits}>
        <p className={layoutStyles.byline}>
          Built by{' '}
          <a href="https://www.linkedin.com/in/jaume-nicolau-prohens-9785465a/" target="_blank" rel="noreferrer">
            Jaume Nicolau Prohens
          </a>{' '}
          at{' '}
          <a href="https://www.linkedin.com/company/graphyhq/" target="_blank" rel="noreferrer">
            Graphy
          </a>
        </p>
        <p>
          Rendered with{' '}
          <a href="https://graphy.dev" target="_blank" rel="noreferrer">
            Graphy
          </a>
          . Game engine:{' '}
          <a href="https://github.com/jacobenget/doom.wasm" target="_blank" rel="noreferrer">
            doom.wasm
          </a>{' '}
          (GPL-2.0) with sound added (<a href="/source/doom-wasm-sound-source.tar.gz">source code</a>), built on{' '}
          <a href="https://github.com/ozkl/doomgeneric" target="_blank" rel="noreferrer">
            doomgeneric
          </a>
          , running the DOOM shareware episode by id Software. Title font:{' '}
          <a href="https://www.fontspace.com/doom-2016-font-f43672" target="_blank" rel="noreferrer">
            DOOM 2016 by HK Fonts
          </a>
          . DOOM is a registered trademark of ZeniMax Media Inc. This demo is not affiliated with or endorsed by id
          Software or ZeniMax Media.
        </p>
      </footer>
    </div>
  );
};
