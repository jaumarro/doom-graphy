/** A sound or music instruction from the game, which only the page can play because workers have no WebAudio. */
export type DoomAudioEvent =
  | {
      kind: 'sound-start';
      channel: number;
      lumpNumber: number;
      /** The sound's 8-bit unsigned PCM, sent only the first time this lump plays; the page keeps it after that. */
      samples: ArrayBuffer | null;
      sampleRate: number;
      /** 0–127. */
      volume: number;
      /** Stereo position 0–254: 0 fully left, 127 centred, 254 fully right. */
      separation: number;
    }
  | { kind: 'sound-update'; channel: number; volume: number; separation: number }
  | { kind: 'sound-stop'; channel: number }
  | { kind: 'song-play'; midi: ArrayBuffer; isLooping: boolean }
  | { kind: 'song-stop' }
  | { kind: 'song-pause' }
  | { kind: 'song-resume' }
  /** 0–127. */
  | { kind: 'music-volume'; volume: number };

/** A message the page sends the DOOM worker. */
export type DoomWorkerRequest =
  | { kind: 'start'; wasmUrl: string }
  | { kind: 'key'; key: string; isDown: boolean }
  /** Hands a frame buffer back once the page has sampled it, so the worker can fill it with the next frame. */
  | { kind: 'recycle'; buffer: ArrayBuffer };

/** A message the DOOM worker sends the page. */
export type DoomWorkerResponse =
  | { kind: 'frame'; width: number; height: number; buffer: ArrayBuffer }
  | { kind: 'audio'; event: DoomAudioEvent }
  /** The player confirmed Quit Game in the menu. */
  | { kind: 'quit' }
  | { kind: 'error'; message: string };
