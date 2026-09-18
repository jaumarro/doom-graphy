import { findDoomKeyCode } from './doom-keys';
import type { DoomAudioEvent } from './doom-worker.types';

/** One frame the game drew: `width × height` pixels, four bytes each in BGRA order, rows from the top. */
export interface DoomFrame {
  width: number;
  height: number;
  bgra: Uint8Array;
}

/** A running game that takes keyboard input. */
export interface DoomGame {
  pressKey: (key: string, isDown: boolean) => void;
}

/** What the game reports while it runs. */
export interface DoomCallbacks {
  /**
   * A frame was drawn. `tickElapsedMs` is how long the current tick has been running, which grows during screen
   * wipes and level loads because those draw many frames inside one tick. The frame's buffer is reused between
   * calls, so copy it if you keep it past the call.
   */
  onFrame: (frame: DoomFrame, tickElapsedMs: number) => void;
  /** A sound or music instruction; `transfer` lists buffers the event owns and can move rather than copy. */
  onAudioEvent: (event: DoomAudioEvent, transfer: Transferable[]) => void;
  /** The player confirmed Quit Game; the tick loop has stopped. */
  onQuit: () => void;
  /** The game crashed mid-tick; the tick loop has stopped. */
  onError: (message: string) => void;
}

type WasmValue = number | bigint;
type WasmFunction = (...args: WasmValue[]) => unknown;

const TICKS_PER_SECOND = 35;

// Quit Game runs DOOM's shutdown handlers through function pointers, and doomgeneric registers some with a signature
// that doesn't match the call, so the module traps there instead of returning. Browsers word that trap differently,
// but every wording names the signature.
const QUIT_TRAP_PATTERN = /signature/i;

const isQuitTrap = (error: unknown) =>
  error instanceof WebAssembly.RuntimeError && QUIT_TRAP_PATTERN.test(error.message);

const describeError = (error: unknown) => (error instanceof Error ? error.message : String(error));

// The sound build skips doom.wasm's post-link merge that answered these WASI calls inside the module, so the
// imports route back to the module's own `internal__` implementations instead.
const WASI_FUNCTION_NAMES = ['fd_close', 'fd_fdstat_get', 'fd_seek', 'fd_write', 'proc_exit'] as const;

const isWasmFunction = (value: WebAssembly.ExportValue | undefined): value is WasmFunction =>
  typeof value === 'function';

const readExportedFunction = (exports: WebAssembly.Exports, name: string): WasmFunction => {
  const value = exports[name];
  if (!isWasmFunction(value)) {
    throw new Error(`doom.wasm exports no function '${name}'`);
  }
  return value;
};

/**
 * Loads the doom.wasm sound build (shareware WAD embedded), starts its 35 Hz tick loop and reports every frame and
 * every sound and music instruction through `callbacks`.
 */
export const startDoom = async (wasmUrl: string, callbacks: DoomCallbacks): Promise<DoomGame> => {
  const response = await fetch(wasmUrl);
  if (!response.ok) {
    throw new Error(`Could not load ${wasmUrl} (HTTP ${response.status})`);
  }
  const bytes = await response.arrayBuffer();

  let exports: WebAssembly.Exports | null = null;
  let memory: WebAssembly.Memory | null = null;
  let tickStartedAtMs = performance.now();
  const frame: DoomFrame = { width: 0, height: 0, bgra: new Uint8Array(0) };
  const sentLumpNumbers = new Set<number>();
  const decoder = new TextDecoder();

  const readExports = (): WebAssembly.Exports => {
    if (!exports) {
      throw new Error('doom.wasm called an import before instantiation finished');
    }
    return exports;
  };
  const readMemory = (): WebAssembly.Memory => {
    if (!memory) {
      throw new Error('doom.wasm called an import before instantiation finished');
    }
    return memory;
  };
  const readText = (pointer: number, length: number) =>
    decoder.decode(new Uint8Array(readMemory().buffer, pointer, length));
  const copyBytes = (pointer: number, length: number) => readMemory().buffer.slice(pointer, pointer + length);

  const wasiImports = Object.fromEntries(
    WASI_FUNCTION_NAMES.map((name) => [
      name,
      (...args: WasmValue[]) => readExportedFunction(readExports(), `internal__${name}`)(...args),
    ])
  );

  const imports = {
    wasi_snapshot_preview1: wasiImports,
    loading: {
      onGameInit: (width: number, height: number) => {
        frame.width = width;
        frame.height = height;
      },
      // Zero extra WADs tells the game to boot the embedded shareware IWAD.
      wadSizes: (wadCountPointer: number, totalBytesPointer: number) => {
        const view = new DataView(readMemory().buffer);
        view.setInt32(wadCountPointer, 0, true);
        view.setUint32(totalBytesPointer, 0, true);
      },
      readWads: () => undefined,
    },
    runtimeControl: {
      timeInMilliseconds: () => BigInt(Math.floor(performance.now())),
    },
    ui: {
      drawFrame: (screenPointer: number) => {
        frame.bgra = new Uint8Array(readMemory().buffer, screenPointer, frame.width * frame.height * 4);
        callbacks.onFrame(frame, performance.now() - tickStartedAtMs);
      },
    },
    sound: {
      startSound: (
        channel: number,
        lumpNumber: number,
        samplesPointer: number,
        sampleCount: number,
        sampleRate: number,
        volume: number,
        separation: number
      ) => {
        const isLumpNew = !sentLumpNumbers.has(lumpNumber);
        const samples = isLumpNew ? copyBytes(samplesPointer, sampleCount) : null;
        const transfer = samples ? [samples] : [];
        sentLumpNumbers.add(lumpNumber);
        callbacks.onAudioEvent(
          { kind: 'sound-start', channel, lumpNumber, samples, sampleRate, volume, separation },
          transfer
        );
      },
      updateSoundParams: (channel: number, volume: number, separation: number) =>
        callbacks.onAudioEvent({ kind: 'sound-update', channel, volume, separation }, []),
      stopSound: (channel: number) => callbacks.onAudioEvent({ kind: 'sound-stop', channel }, []),
    },
    music: {
      playSong: (midiPointer: number, length: number, looping: number) => {
        const midi = copyBytes(midiPointer, length);
        callbacks.onAudioEvent({ kind: 'song-play', midi, isLooping: looping !== 0 }, [midi]);
      },
      stopSong: () => callbacks.onAudioEvent({ kind: 'song-stop' }, []),
      pauseSong: () => callbacks.onAudioEvent({ kind: 'song-pause' }, []),
      resumeSong: () => callbacks.onAudioEvent({ kind: 'song-resume' }, []),
      setMusicVolume: (volume: number) => callbacks.onAudioEvent({ kind: 'music-volume', volume }, []),
    },
    console: {
      onInfoMessage: (pointer: number, length: number) => console.info('[doom]', readText(pointer, length)),
      onErrorMessage: (pointer: number, length: number) => console.error('[doom]', readText(pointer, length)),
    },
    gameSaving: {
      sizeOfSaveGame: () => 0,
      readSaveGame: () => 0,
      writeSaveGame: () => 0,
    },
  };

  const { instance } = await WebAssembly.instantiate(bytes, imports);
  exports = instance.exports;
  if (!(exports.memory instanceof WebAssembly.Memory)) {
    throw new Error('doom.wasm exports no memory');
  }
  memory = exports.memory;

  const tickGame = readExportedFunction(exports, 'tickGame');
  const reportKeyDown = readExportedFunction(exports, 'reportKeyDown');
  const reportKeyUp = readExportedFunction(exports, 'reportKeyUp');

  // A WASI reactor runs its own initializer before any other export is called.
  readExportedFunction(exports, '_initialize')();
  readExportedFunction(exports, '_initializeDoom')();
  const tickTimer = setInterval(() => {
    tickStartedAtMs = performance.now();
    try {
      tickGame();
    } catch (error) {
      clearInterval(tickTimer);
      if (isQuitTrap(error)) {
        callbacks.onQuit();
        return;
      }
      callbacks.onError(describeError(error));
    }
  }, 1000 / TICKS_PER_SECOND);

  return {
    pressKey: (key, isDown) => {
      const doomKeyCode = findDoomKeyCode(key);
      if (doomKeyCode === null) {
        return;
      }
      if (isDown) {
        reportKeyDown(doomKeyCode);
      } else {
        reportKeyUp(doomKeyCode);
      }
    },
  };
};
