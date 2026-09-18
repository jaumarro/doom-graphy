import { isDoomKey } from './doom-keys';
import type { DoomFrame } from './doom-wasm';
import type { DoomAudioEvent, DoomWorkerRequest, DoomWorkerResponse } from './doom-worker.types';

/** The page's handle on a game running in a worker. */
export interface DoomSession {
  /** Returns whether the game consumes the key, so the caller knows to swallow the browser event. */
  pressKey: (key: string, isDown: boolean) => boolean;
  /** Hands a sampled frame's buffer back to the worker; the frame's bytes are unreadable afterwards. */
  releaseFrame: (frame: DoomFrame) => void;
  stop: () => void;
}

/** What a game running in a worker reports to the page. */
export interface DoomSessionCallbacks {
  onFrame: (frame: DoomFrame) => void;
  onAudioEvent: (event: DoomAudioEvent) => void;
  /** The player quit from the game's menu; the game has stopped. */
  onQuit: () => void;
  /** The worker or the game failed; the game won't recover. */
  onError: (message: string) => void;
}

/** Starts DOOM in a dedicated worker and hands the page each frame and audio instruction the worker sends. */
export const startDoomWorker = (wasmUrl: string, callbacks: DoomSessionCallbacks): DoomSession => {
  const worker = new Worker(new URL('./doom.worker.ts', import.meta.url), { type: 'module' });
  const send = (request: DoomWorkerRequest, transfer: Transferable[] = []) => worker.postMessage(request, transfer);

  worker.addEventListener('message', (event: MessageEvent<DoomWorkerResponse>) => {
    const response = event.data;
    switch (response.kind) {
      case 'frame':
        callbacks.onFrame({ width: response.width, height: response.height, bgra: new Uint8Array(response.buffer) });
        break;
      case 'audio':
        callbacks.onAudioEvent(response.event);
        break;
      case 'quit':
        callbacks.onQuit();
        break;
      case 'error':
        callbacks.onError(response.message);
        break;
    }
  });
  // A module worker that fails to load fires a plain Event with no message.
  worker.addEventListener('error', (event) => callbacks.onError(event.message || 'The DOOM worker failed to start'));

  send({ kind: 'start', wasmUrl });

  return {
    pressKey: (key, isDown) => {
      if (!isDoomKey(key)) {
        return false;
      }
      send({ kind: 'key', key, isDown });
      return true;
    },
    releaseFrame: (frame) => {
      const buffer = frame.bgra.buffer;
      // A detached buffer (byteLength 0) would make postMessage throw.
      if (buffer instanceof ArrayBuffer && buffer.byteLength > 0) {
        send({ kind: 'recycle', buffer }, [buffer]);
      }
    },
    stop: () => worker.terminate(),
  };
};
