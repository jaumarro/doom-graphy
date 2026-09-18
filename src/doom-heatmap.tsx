import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { type Data, GraphProvider, GraphRenderer } from '@graphysdk/react';

import type { TileGrid } from './doom-frame.utils';
import layoutStyles from './doom-heatmap.module.css';
import {
  DEFAULT_PRESET,
  type Detail,
  findActiveDetail,
  findWindowPresets,
  type Preset,
  resolveTileSizePx,
  SMOOTH_FRAMES_PER_SECOND,
  WINDOW_PRESETS,
  type WindowSize,
} from './doom-presets';
import {
  buildSpecSnippet,
  CHART_FOOTER_GAP_PX,
  CHART_HEADER_GAP_PX,
  CHART_PADDING_PX,
  CHART_TYPES,
  type ChartType,
  createDoomSpec,
} from './doom-spec';
import { resolveColorEncoding, type ThemeName, THEMES } from './doom-themes';
import type { DoomFrame } from './doom-wasm';
import { LiveTileProvider, LiveTileTooltip } from './live-tile-tooltip';
import { ChromeHeightContext, MEASURED_CHROME_SLOTS } from './measured-chrome-slots';
import { type DoomSession, startDoomWorker } from './start-doom-worker';
import { svgPathTileRenderer } from './tile-renderers';
import { SOUND_TOGGLE_ATTRIBUTES, useDoomAudio } from './use-doom-audio';
import { useDoomGamepad } from './use-doom-gamepad';
import { useDoomKeyboard } from './use-doom-keyboard';
import { useFrameData, useRendersPerSecond } from './use-frame-data';

// Not committed: GPL-2.0, embeds the shareware WAD, and is patched to play sound. `pnpm install` downloads it here.
const DOOM_WASM_URL = new URL('./doom.wasm', import.meta.url).href;

// Quitting DOOM from its menu leads here.
const GRAPHY_URL = 'https://graphy.dev';

// Graphy freezes a provider's renderer registry when it mounts, so this array must keep its identity.
const TILE_RENDERER_PLUGINS = [svgPathTileRenderer];

const GRAPH_SLOTS = { ...MEASURED_CHROME_SLOTS, Tooltip: LiveTileTooltip };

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

const GAMEPAD_HINTS: readonly ControlHint[] = [
  { keys: ['L stick'], action: 'move' },
  { keys: ['R stick'], action: 'turn' },
  { keys: ['RT'], action: 'fire' },
  { keys: ['A'], action: 'use' },
  { keys: ['▢', '△'], action: 'weapon' },
  { keys: ['Start'], action: 'menu' },
];

const DATA_PREVIEW_ROW_COUNT = 6;

// The chart type and theme live in the URL, so a shared link opens the same view.
const CHART_URL_PARAM = 'chart';
const THEME_URL_PARAM = 'theme';

const isChartType = (value: string | null): value is ChartType => CHART_TYPES.some((option) => option.type === value);

const isThemeName = (value: string | null): value is ThemeName => THEMES.some((option) => option.name === value);

const readUrlChartType = (): ChartType => {
  const value = new URLSearchParams(window.location.search).get(CHART_URL_PARAM);
  return isChartType(value) ? value : 'heatmap';
};

const readUrlTheme = (): ThemeName => {
  const value = new URLSearchParams(window.location.search).get(THEME_URL_PARAM);
  return isThemeName(value) ? value : 'original';
};

const resolveTileGrid = (windowSize: WindowSize, tileSizePx: number): TileGrid => ({
  columnCount: Math.floor(windowSize.widthPx / tileSizePx),
  rowCount: Math.floor(windowSize.heightPx / tileSizePx),
});

/** A header or footer's height plus its gap to the panel; nothing when Graphy renders no such region. */
const resolveChromeBandPx = (heightPx: number, gapPx: number) => {
  if (heightPx === 0) {
    return 0;
  }
  return heightPx + gapPx;
};

const describeGamepadStatus = (connectedGamepadName: string | null) => {
  if (connectedGamepadName === null) {
    return 'Gamepad compatible';
  }
  return `${connectedGamepadName} connected`;
};

const describeSoundState = (isAudioUnlocked: boolean, isMuted: boolean) => {
  if (!isAudioUnlocked) {
    return 'Sound · click to enable';
  }
  if (isMuted) {
    return 'Sound off';
  }
  return 'Sound on';
};

const describeSharpDetail = (windowSize: WindowSize) => {
  const sharp = findWindowPresets(windowSize)?.sharp;
  if (!sharp) {
    return 'Sharp';
  }
  return `Sharp · ~${sharp.framesPerSecond} fps`;
};

/** Rows for the tiles right of the screen's centre, so the live preview shows the scene rather than a black corner. */
const pickPreviewRows = (data: Data, grid: TileGrid) => {
  const centreIndex = Math.floor(grid.rowCount / 2) * grid.columnCount + Math.floor(grid.columnCount / 2);
  return data.rows.slice(centreIndex, centreIndex + DATA_PREVIEW_ROW_COUNT);
};

/** What one cell of a Graphy dataset holds; `null` is a missing value. */
type CellValue = number | string | Date | null;

const formatDataValue = (value: CellValue | undefined): string => {
  if (value instanceof Date) {
    return value.toISOString();
  }
  return String(value ?? '');
};

const renderKeyCaps = (keys: readonly string[]) =>
  keys.map((key) => (
    <kbd key={key} className={layoutStyles.key}>
      {key}
    </kbd>
  ));

const GamepadIcon = () => (
  <svg className={layoutStyles.gamepadIcon} viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="currentColor"
      fillRule="evenodd"
      d="M7 6h10a5 5 0 0 1 4.9 6l-.9 4.6a2.5 2.5 0 0 1-4.4 1.1L14.4 15H9.6l-2.2 2.7A2.5 2.5 0 0 1 3 16.6L2.1 12A5 5 0 0 1 7 6Zm-.5 3v1.75H4.75v1.5H6.5V14H8v-1.75h1.75v-1.5H8V9H6.5Zm10 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2Zm2.25 2.25a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z"
    />
  </svg>
);

/** The demo page: DOOM runs in a worker and every frame it draws is rendered as a Graphy heatmap. */
export const DoomHeatmap = () => {
  const [windowSize, setWindowSize] = useState<WindowSize>(DEFAULT_PRESET.windowSize);
  const [tileSizePx, setTileSizePx] = useState(DEFAULT_PRESET.tileSizePx);
  const [chartType, setChartType] = useState<ChartType>(readUrlChartType);
  const [theme, setTheme] = useState<ThemeName>(readUrlTheme);
  const [gameError, setGameError] = useState<string | null>(null);
  const [headerHeightPx, setHeaderHeightPx] = useState(0);
  const [footerHeightPx, setFooterHeightPx] = useState(0);
  const chromeHeightReporters = useMemo(
    () => ({ reportHeaderHeight: setHeaderHeightPx, reportFooterHeight: setFooterHeightPx }),
    []
  );
  const frameRef = useRef<DoomFrame | null>(null);
  const sessionRef = useRef<DoomSession | null>(null);
  const { handleAudioEvent, isAudioUnlocked, isMuted, toggleSound } = useDoomAudio();

  useEffect(() => {
    const session = startDoomWorker(DOOM_WASM_URL, {
      onFrame: (frame) => {
        frameRef.current = frame;
      },
      onAudioEvent: handleAudioEvent,
      onQuit: () => window.location.assign(GRAPHY_URL),
      onError: setGameError,
    });
    sessionRef.current = session;

    return () => {
      session.stop();
      sessionRef.current = null;
      frameRef.current = null;
    };
  }, [handleAudioEvent]);

  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.set(CHART_URL_PARAM, chartType);
    url.searchParams.set(THEME_URL_PARAM, theme);
    window.history.replaceState(null, '', url);
  }, [chartType, theme]);

  const applyPreset = useCallback((preset: Preset) => {
    setWindowSize(preset.windowSize);
    setTileSizePx(preset.tileSizePx);
  }, []);

  useDoomKeyboard(sessionRef);
  const connectedGamepadName = useDoomGamepad(sessionRef);
  const grid = useMemo(() => resolveTileGrid(windowSize, tileSizePx), [windowSize, tileSizePx]);
  const spec = useMemo(() => createDoomSpec(grid, chartType, tileSizePx, theme), [grid, chartType, tileSizePx, theme]);
  const { data, sampledFrameCountRef } = useFrameData(frameRef, sessionRef, grid);
  const rendersPerSecond = useRendersPerSecond(sampledFrameCountRef);

  const tileCount = grid.columnCount * grid.rowCount;
  const chartWidthPx = grid.columnCount * tileSizePx;
  const chartHeightPx = grid.rowCount * tileSizePx;
  const graphWidthPx = chartWidthPx + 2 * CHART_PADDING_PX;
  const graphHeightPx =
    chartHeightPx +
    2 * CHART_PADDING_PX +
    resolveChromeBandPx(headerHeightPx, CHART_HEADER_GAP_PX) +
    resolveChromeBandPx(footerHeightPx, CHART_FOOTER_GAP_PX);
  const activeDetail = findActiveDetail(windowSize, tileSizePx);
  const windowPresets = findWindowPresets(windowSize);
  const smoothDetailLabel = `Smooth · ${SMOOTH_FRAMES_PER_SECOND} fps`;
  const controlHints = connectedGamepadName === null ? KEY_HINTS : GAMEPAD_HINTS;
  const previewRows = data ? pickPreviewRows(data, grid) : [];

  const selectDetail = (detail: Detail) => {
    if (windowPresets) {
      applyPreset({ windowSize, tileSizePx: resolveTileSizePx(windowPresets, detail) });
    }
  };

  const renderScreen = () => {
    if (gameError) {
      return <div className={layoutStyles.errorMessage}>{gameError}</div>;
    }
    if (!data) {
      return <div className={layoutStyles.message}>Loading DOOM…</div>;
    }
    return (
      <ChromeHeightContext value={chromeHeightReporters}>
        <LiveTileProvider
          data={data}
          grid={grid}
          tileSizePx={tileSizePx}
          isPolar={chartType === 'radial'}
          colorField={resolveColorEncoding(theme).field}
          panelLeftPx={CHART_PADDING_PX}
          panelTopPx={CHART_PADDING_PX + resolveChromeBandPx(headerHeightPx, CHART_HEADER_GAP_PX)}
        >
          <GraphProvider
            input={spec}
            data={data}
            colorScheme="dark"
            plugins={TILE_RENDERER_PLUGINS}
            onError={(errors) => console.error('[graphy] compile failed', errors)}
          >
            <GraphRenderer
              sizing={{ mode: 'fixed', width: graphWidthPx, height: graphHeightPx }}
              slots={GRAPH_SLOTS}
              animation={false}
            />
          </GraphProvider>
        </LiveTileProvider>
      </ChromeHeightContext>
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
        <div className={layoutStyles.toolbar}>
          <div className={layoutStyles.toolbarGroup} role="group" aria-label="Size">
            <span className={layoutStyles.toolbarLabel}>Size</span>
            {WINDOW_PRESETS.map((presets) => (
              <button
                key={presets.windowSize.label}
                className={layoutStyles.preset}
                type="button"
                aria-pressed={presets.windowSize.label === windowSize.label}
                onClick={() =>
                  applyPreset({
                    windowSize: presets.windowSize,
                    tileSizePx: resolveTileSizePx(presets, activeDetail ?? 'smooth'),
                  })
                }
              >
                {presets.windowSize.label}
              </button>
            ))}
          </div>
          <div className={layoutStyles.toolbarGroup} role="group" aria-label="Detail">
            <span className={layoutStyles.toolbarLabel}>Detail</span>
            <button
              className={layoutStyles.preset}
              type="button"
              aria-pressed={activeDetail === 'smooth'}
              onClick={() => selectDetail('smooth')}
            >
              {smoothDetailLabel}
            </button>
            <button
              className={layoutStyles.preset}
              type="button"
              aria-pressed={activeDetail === 'sharp'}
              disabled={!windowPresets?.sharp}
              onClick={() => selectDetail('sharp')}
            >
              {describeSharpDetail(windowSize)}
            </button>
          </div>
        </div>

        <ul className={layoutStyles.help}>
          {controlHints.map((hint) => (
            <li key={hint.action}>
              {renderKeyCaps(hint.keys)}
              {hint.action}
            </li>
          ))}
        </ul>

        <div className={layoutStyles.statusLine}>
          <span className={layoutStyles.gamepadStatus} data-connected={connectedGamepadName !== null}>
            <GamepadIcon />
            {describeGamepadStatus(connectedGamepadName)}
          </span>
          <button
            {...SOUND_TOGGLE_ATTRIBUTES}
            className={layoutStyles.soundToggle}
            type="button"
            aria-pressed={isAudioUnlocked && !isMuted}
            onClick={toggleSound}
          >
            {describeSoundState(isAudioUnlocked, isMuted)}
          </button>
        </div>
      </div>

      <section className={layoutStyles.proof}>
        <h2 className={layoutStyles.proofTitle}>Is it a real chart?</h2>
        <p className={layoutStyles.hoodIntro}>
          <strong>Yes</strong>. Every frame becomes {tileCount.toLocaleString('en-US')} data rows, and Graphy compiles
          them with this spec {rendersPerSecond} times a second. Hover any tile to read its row.
        </p>
        <div className={layoutStyles.toolbar}>
          <div className={layoutStyles.toolbarGroup} role="group" aria-label="Chart">
            <span className={layoutStyles.toolbarLabel}>Chart</span>
            {CHART_TYPES.map((option) => (
              <button
                key={option.type}
                className={layoutStyles.preset}
                type="button"
                aria-pressed={option.type === chartType}
                onClick={() => setChartType(option.type)}
              >
                {option.label}
              </button>
            ))}
          </div>
          <div className={layoutStyles.toolbarGroup} role="group" aria-label="Look">
            <span className={layoutStyles.toolbarLabel}>Look</span>
            {THEMES.map((option) => (
              <button
                key={option.name}
                className={layoutStyles.preset}
                type="button"
                aria-pressed={option.name === theme}
                onClick={() => setTheme(option.name)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
        <div className={layoutStyles.hoodColumns}>
          <pre className={layoutStyles.code}>{buildSpecSnippet(chartType, theme)}</pre>
          <table className={layoutStyles.dataTable}>
            <caption>Live rows from this frame</caption>
            <thead>
              <tr>
                <th>tileColumn</th>
                <th>tileRow</th>
                <th>pixelColor</th>
                <th>luminance</th>
              </tr>
            </thead>
            <tbody>
              {previewRows.map((row) => {
                const pixelColor = formatDataValue(row.pixelColor);
                return (
                  <tr key={`${formatDataValue(row.tileColumn)}-${formatDataValue(row.tileRow)}`}>
                    <td>{formatDataValue(row.tileColumn)}</td>
                    <td>{formatDataValue(row.tileRow)}</td>
                    <td>
                      <span className={layoutStyles.swatch} style={{ background: pixelColor }} />
                      {pixelColor}
                    </td>
                    <td>{formatDataValue(row.luminance)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className={layoutStyles.proofLinks}>
          <a href="https://graphy.dev" target="_blank" rel="noreferrer">
            graphy.dev
          </a>
          <a href="https://docs.graphy.dev" target="_blank" rel="noreferrer">
            Read the docs
          </a>
        </p>
      </section>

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
          , running the DOOM shareware episode by id Software. Music through libADLMIDI (LGPL). Title font:{' '}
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
