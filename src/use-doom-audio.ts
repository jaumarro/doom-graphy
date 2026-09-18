import { useCallback, useEffect, useRef, useState } from 'react';

import { createDoomAudio, type DoomAudio } from './doom-audio';
import type { DoomAudioEvent } from './doom-worker.types';

// The sound toggle unlocks audio itself, so the page-wide unlock listener skips presses on it.
const SOUND_TOGGLE_ATTRIBUTE = 'data-sound-toggle';

/** Attributes for the element that toggles sound. */
export const SOUND_TOGGLE_ATTRIBUTES: Readonly<Record<string, string>> = { [SOUND_TOGGLE_ATTRIBUTE]: '' };

/**
 * Owns the page's DOOM audio. Audio stays locked until the first click or key press anywhere on the page, because
 * browsers block sound before a user gesture; the game's instructions are kept meanwhile so the current song
 * starts once unlocked.
 */
export const useDoomAudio = () => {
  const audioRef = useRef<DoomAudio | null>(null);
  const [isAudioUnlocked, setIsAudioUnlocked] = useState(false);
  const [isMuted, setIsMuted] = useState(false);

  useEffect(() => {
    const audio = createDoomAudio();
    audioRef.current = audio;

    const unlockAudio = (event: Event) => {
      const isSoundToggle =
        event.target instanceof Element && event.target.closest(`[${SOUND_TOGGLE_ATTRIBUTE}]`) !== null;
      if (isSoundToggle) {
        return;
      }
      audio.unlock();
      setIsAudioUnlocked(true);
    };

    window.addEventListener('pointerdown', unlockAudio, true);
    window.addEventListener('keydown', unlockAudio, true);
    return () => {
      window.removeEventListener('pointerdown', unlockAudio, true);
      window.removeEventListener('keydown', unlockAudio, true);
      audio.close();
      audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    audioRef.current?.setMuted(isMuted);
  }, [isMuted]);

  const handleAudioEvent = useCallback((event: DoomAudioEvent) => {
    audioRef.current?.handleEvent(event);
  }, []);

  const toggleSound = useCallback(() => {
    if (!isAudioUnlocked) {
      audioRef.current?.unlock();
      setIsAudioUnlocked(true);
      return;
    }
    setIsMuted((wasMuted) => !wasMuted);
  }, [isAudioUnlocked]);

  return { handleAudioEvent, isAudioUnlocked, isMuted, toggleSound };
};
