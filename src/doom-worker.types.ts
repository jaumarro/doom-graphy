/** A message the page sends the DOOM worker. */
export type DoomWorkerRequest =
  | { kind: 'start'; wasmUrl: string }
  | { kind: 'key'; key: string; isDown: boolean }
  /** Hands a frame buffer back once the page has sampled it, so the worker can fill it with the next frame. */
  | { kind: 'recycle'; buffer: ArrayBuffer };

/** A message the DOOM worker sends the page. */
export type DoomWorkerResponse =
  | { kind: 'frame'; width: number; height: number; buffer: ArrayBuffer }
  /** The player confirmed Quit Game in the menu. */
  | { kind: 'quit' }
  | { kind: 'error'; message: string };
