import { type DoomFrame, type DoomGame, startDoom } from './doom-wasm';
import type { DoomWorkerRequest, DoomWorkerResponse } from './doom-worker.types';

// The game busy-waits on its clock between tics, so it runs here to keep that spin off the page's main thread.
let game: DoomGame | null = null;
let latestFrame: DoomFrame | null = null;
let isLatestFrameSent = false;
// One buffer circulates between worker and page. The page hands it back when it wants a frame, and gets the
// newest one straight away, so it never waits for the next tic after a slow render.
let isPageWaiting = true;
let returnedBuffer: ArrayBuffer | null = null;

// A screen wipe or level load draws many frames inside one tick, so the page's recycle message cannot land until
// the tick ends. Once a tick runs this long, frames go out on fresh buffers instead of waiting for the returned one.
const LONG_TICK_MS = 100;

const post = (message: DoomWorkerResponse, transfer: Transferable[] = []) =>
  globalThis.postMessage(message, { transfer });

const sendLatestFrame = (tickElapsedMs: number) => {
  if (!latestFrame || isLatestFrameSent) {
    return;
  }
  const isTickLong = tickElapsedMs > LONG_TICK_MS;
  if (!isPageWaiting && !isTickLong) {
    return;
  }
  const byteLength = latestFrame.bgra.byteLength;
  const buffer = returnedBuffer?.byteLength === byteLength ? returnedBuffer : new ArrayBuffer(byteLength);
  new Uint8Array(buffer).set(latestFrame.bgra);
  returnedBuffer = null;
  isPageWaiting = false;
  isLatestFrameSent = true;
  post({ kind: 'frame', width: latestFrame.width, height: latestFrame.height, buffer }, [buffer]);
};

globalThis.addEventListener('message', (event: MessageEvent<DoomWorkerRequest>) => {
  const request = event.data;
  switch (request.kind) {
    case 'start':
      startDoom(request.wasmUrl, {
        onFrame: (frame, tickElapsedMs) => {
          latestFrame = frame;
          isLatestFrameSent = false;
          sendLatestFrame(tickElapsedMs);
        },
        onAudioEvent: (audioEvent, transfer) => post({ kind: 'audio', event: audioEvent }, transfer),
        onQuit: () => post({ kind: 'quit' }),
        onError: (message) => post({ kind: 'error', message }),
      })
        .then((startedGame) => {
          game = startedGame;
        })
        .catch((error: unknown) =>
          post({ kind: 'error', message: error instanceof Error ? error.message : String(error) })
        );
      break;
    case 'key':
      game?.pressKey(request.key, request.isDown);
      break;
    case 'recycle':
      returnedBuffer = request.buffer;
      isPageWaiting = true;
      sendLatestFrame(0);
      break;
  }
});
