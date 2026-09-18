// Passed explicitly: without it the library derives the wasm path from the processor's, which the bundler renames.
import musicWasmUrl from 'libadlmidi-js/dist/libadlmidi.nuked.core.wasm?url';
import musicProcessorUrl from 'libadlmidi-js/dist/libadlmidi.nuked.processor.js?url';
import { AdlMidi } from 'libadlmidi-js/nuked';

import type { DoomAudioEvent } from './doom-worker.types';

/** Plays DOOM's sound effects and music on the page. */
export interface DoomAudio {
  /** Plays one instruction from the game, or keeps it until audio is unlocked. */
  handleEvent: (event: DoomAudioEvent) => void;
  /** Starts audio. Browsers block audio until a user gesture, so call this from a click or key press. */
  unlock: () => void;
  setMuted: (isMuted: boolean) => void;
  close: () => void;
}

interface CachedSound {
  samples: ArrayBuffer;
  sampleRate: number;
}

interface PlayingSound {
  source: AudioBufferSourceNode;
  leftGain: GainNode;
  rightGain: GainNode;
}

interface Song {
  midi: ArrayBuffer;
  isLooping: boolean;
}

const MAX_VOLUME = 127;
const MAX_SEPARATION = 254;
// DOOM's SDL mixer takes per-side levels up to 255, reached at full volume on one side.
const MAX_SIDE_LEVEL = 255;
// libADLMIDI's ADLMIDI_VolumeModel_DMX: the volume curve of DOOM's own DMX sound driver.
const DMX_VOLUME_MODEL = 3;
// libADLMIDI's embedded copy of DOOM's GENMIDI instrument bank.
const DOOM_BANK_NAME_PATTERN = /bobby prince/i;

const decodeUnsignedPcm = (context: AudioContext, sound: CachedSound): AudioBuffer => {
  const bytes = new Uint8Array(sound.samples);
  const buffer = context.createBuffer(1, Math.max(bytes.length, 1), sound.sampleRate);
  buffer.getChannelData(0).set(Float32Array.from(bytes, (byte) => (byte - 128) / 128));
  return buffer;
};

/** Sets a channel's left and right gains with DOOM's own linear panning formula. */
const applySoundParams = (sound: PlayingSound, volume: number, separation: number) => {
  const leftLevel = ((MAX_SEPARATION - separation) * volume) / MAX_VOLUME;
  const rightLevel = (separation * volume) / MAX_VOLUME;
  sound.leftGain.gain.value = leftLevel / MAX_SIDE_LEVEL;
  sound.rightGain.gain.value = rightLevel / MAX_SIDE_LEVEL;
};

/**
 * Creates the page's DOOM audio: sound effects through WebAudio from the WAD's samples, and music through
 * libADLMIDI's Nuked OPL3 emulator with DOOM's instrument bank, the way the original Sound Blaster played it.
 */
export const createDoomAudio = (): DoomAudio => {
  const cachedSounds = new Map<number, CachedSound>();
  const decodedSounds = new Map<number, AudioBuffer>();
  const playingSounds = new Map<number, PlayingSound>();
  let context: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let musicGain: GainNode | null = null;
  let synth: AdlMidi | null = null;
  let isSynthReady = false;
  let currentSong: Song | null = null;
  let musicVolume = MAX_VOLUME;
  let isSongPaused = false;
  let isMuted = false;

  const readDecodedSound = (audioContext: AudioContext, lumpNumber: number): AudioBuffer | null => {
    const decoded = decodedSounds.get(lumpNumber);
    if (decoded) {
      return decoded;
    }
    const cached = cachedSounds.get(lumpNumber);
    if (!cached) {
      return null;
    }
    const buffer = decodeUnsignedPcm(audioContext, cached);
    decodedSounds.set(lumpNumber, buffer);
    return buffer;
  };

  const stopSound = (channel: number) => {
    const playing = playingSounds.get(channel);
    if (!playing) {
      return;
    }
    playingSounds.delete(channel);
    playing.source.onended = null;
    playing.source.stop();
  };

  const startSound = (event: Extract<DoomAudioEvent, { kind: 'sound-start' }>) => {
    if (!context || !masterGain) {
      return;
    }
    const buffer = readDecodedSound(context, event.lumpNumber);
    if (!buffer) {
      return;
    }
    stopSound(event.channel);

    const source = context.createBufferSource();
    source.buffer = buffer;
    const leftGain = context.createGain();
    const rightGain = context.createGain();
    const merger = context.createChannelMerger(2);
    source.connect(leftGain).connect(merger, 0, 0);
    source.connect(rightGain).connect(merger, 0, 1);
    merger.connect(masterGain);

    const playing: PlayingSound = { source, leftGain, rightGain };
    applySoundParams(playing, event.volume, event.separation);
    source.onended = () => {
      if (playingSounds.get(event.channel) === playing) {
        playingSounds.delete(event.channel);
      }
    };
    playingSounds.set(event.channel, playing);
    source.start();
  };

  const applyMusicGain = () => {
    if (musicGain) {
      const level = isSongPaused ? 0 : musicVolume / MAX_VOLUME;
      musicGain.gain.value = level;
    }
  };

  const playCurrentSong = () => {
    const song = currentSong;
    if (!synth || !isSynthReady || !song) {
      return;
    }
    const readySynth = synth;
    // loadMidi may take ownership of the bytes, and a song can replay after audio is unlocked, so keep our copy.
    void readySynth.loadMidi(structuredClone(song.midi)).then(() => {
      if (currentSong !== song) {
        return;
      }
      readySynth.setLoopEnabled(song.isLooping);
      readySynth.play();
    });
  };

  const startMusic = async (audioContext: AudioContext, destination: GainNode) => {
    const musicSynth = new AdlMidi(audioContext);
    await musicSynth.init(musicProcessorUrl, musicWasmUrl);
    musicSynth.node?.disconnect();
    musicSynth.node?.connect(destination);

    const banks = await musicSynth.getEmbeddedBanks();
    const doomBank = banks.find((bank) => DOOM_BANK_NAME_PATTERN.test(bank.name));
    if (doomBank) {
      await musicSynth.setBank(doomBank.id);
    }
    musicSynth.setVolumeRangeModel(DMX_VOLUME_MODEL);

    synth = musicSynth;
    isSynthReady = true;
    playCurrentSong();
  };

  return {
    handleEvent: (event) => {
      switch (event.kind) {
        case 'sound-start':
          if (event.samples) {
            cachedSounds.set(event.lumpNumber, { samples: event.samples, sampleRate: event.sampleRate });
          }
          startSound(event);
          break;
        case 'sound-update': {
          const playing = playingSounds.get(event.channel);
          if (playing) {
            applySoundParams(playing, event.volume, event.separation);
          }
          break;
        }
        case 'sound-stop':
          stopSound(event.channel);
          break;
        case 'song-play':
          currentSong = { midi: event.midi, isLooping: event.isLooping };
          isSongPaused = false;
          applyMusicGain();
          playCurrentSong();
          break;
        case 'song-stop':
          currentSong = null;
          synth?.stop();
          break;
        case 'song-pause':
          isSongPaused = true;
          applyMusicGain();
          break;
        case 'song-resume':
          isSongPaused = false;
          applyMusicGain();
          break;
        case 'music-volume':
          musicVolume = event.volume;
          applyMusicGain();
          break;
      }
    },
    unlock: () => {
      if (context) {
        if (context.state === 'suspended') {
          void context.resume();
        }
        return;
      }
      context = new AudioContext();
      masterGain = context.createGain();
      masterGain.gain.value = isMuted ? 0 : 1;
      masterGain.connect(context.destination);
      musicGain = context.createGain();
      musicGain.connect(masterGain);
      applyMusicGain();
      startMusic(context, musicGain).catch((error: unknown) => console.error('[doom] music failed to start', error));
    },
    setMuted: (nextIsMuted) => {
      isMuted = nextIsMuted;
      if (masterGain) {
        masterGain.gain.value = isMuted ? 0 : 1;
      }
    },
    close: () => {
      synth?.close();
      void context?.close();
    },
  };
};
