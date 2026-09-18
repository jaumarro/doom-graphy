import { useEffect } from 'react';

import type { DoomSession } from './start-doom-worker';

// Keys a focused number field needs for editing; they stay with the field instead of reaching the game.
const NUMBER_FIELD_EDIT_KEYS: ReadonlySet<string> = new Set([
  'Backspace',
  'Delete',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
]);

// Keys that operate a focused page control, so tabbing through and activating controls still works.
const CONTROL_KEYS: ReadonlySet<string> = new Set(['Tab', ' ', 'Enter']);
const CONTROL_SELECTOR = 'button, input, select, summary, a';

const isNumberFieldEdit = (event: KeyboardEvent) => {
  const isNumberField = event.target instanceof HTMLInputElement && event.target.type === 'number';
  const isDigit = event.key.length === 1 && event.key >= '0' && event.key <= '9';
  return isNumberField && (isDigit || NUMBER_FIELD_EDIT_KEYS.has(event.key));
};

const isFocusedControlKey = (event: KeyboardEvent) => {
  const isControl = event.target instanceof Element && event.target.closest(CONTROL_SELECTOR) !== null;
  return isControl && CONTROL_KEYS.has(event.key);
};

// The key DOOM fires with. Right Shift sends it, since Ctrl+W (fire while moving) closes the tab on Windows and Linux.
const FIRE_KEY = 'Control';

/**
 * The key the game receives for a browser key press, or null for one it ignores. `event.key` names both Shifts
 * 'Shift', so the physical key tells Right Shift (fire) from Left Shift (run).
 */
const resolveGameKey = (event: KeyboardEvent): string | null => {
  if (event.code === 'ShiftRight') {
    return FIRE_KEY;
  }
  if (event.key === 'Control') {
    return null;
  }
  return event.key;
};

/**
 * Forwards window key presses to the game, even while a control has focus, so touching a control never leaves the
 * game deaf. Browser shortcuts (Cmd held), editing a focused number field and operating a focused control are left
 * alone. Capture phase on `window` runs before the focused control, so a forwarded key never reaches it. Held keys
 * are tracked by physical key, so Shift changing `event.key` mid-press can't strand one, and are released when the
 * window loses focus or the tab is hidden, since their keyup would otherwise never arrive.
 */
export const useDoomKeyboard = (sessionRef: { current: DoomSession | null }) => {
  useEffect(() => {
    const heldKeysByCode = new Map<string, string>();

    const forwardKey = (event: KeyboardEvent) => {
      if (event.metaKey || isNumberFieldEdit(event) || isFocusedControlKey(event)) {
        return;
      }
      const gameKey = resolveGameKey(event);
      if (gameKey === null) {
        return;
      }
      const isDown = event.type === 'keydown';
      if (!sessionRef.current?.pressKey(gameKey, isDown)) {
        return;
      }
      if (isDown) {
        heldKeysByCode.set(event.code, gameKey);
      } else {
        heldKeysByCode.delete(event.code);
      }
      event.preventDefault();
      event.stopPropagation();
    };
    const releaseHeldKeys = () => {
      for (const key of heldKeysByCode.values()) {
        sessionRef.current?.pressKey(key, false);
      }
      heldKeysByCode.clear();
    };
    const releaseHeldKeysWhenHidden = () => {
      if (document.visibilityState === 'hidden') {
        releaseHeldKeys();
      }
    };

    window.addEventListener('keydown', forwardKey, true);
    window.addEventListener('keyup', forwardKey, true);
    window.addEventListener('blur', releaseHeldKeys);
    document.addEventListener('visibilitychange', releaseHeldKeysWhenHidden);
    return () => {
      window.removeEventListener('keydown', forwardKey, true);
      window.removeEventListener('keyup', forwardKey, true);
      window.removeEventListener('blur', releaseHeldKeys);
      document.removeEventListener('visibilitychange', releaseHeldKeysWhenHidden);
    };
  }, [sessionRef]);
};
