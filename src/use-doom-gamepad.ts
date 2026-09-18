import { useEffect, useState } from 'react';

import type { DoomSession } from './start-doom-worker';

const STICK_DEADZONE = 0.35;

// Standard gamepad mapping, named Xbox / PlayStation. Values are keyboard keys, so the game reads a pad exactly like
// the keyboard bindings: W/S move, A/D turn, Q/E strafe, [ and ] cycle weapons.
const BUTTON_KEYS: ReadonlyArray<readonly [buttonIndex: number, keys: readonly string[]]> = [
  [0, [' ', 'Enter', 'y']], // A / Cross: use, select in menus, answer "press Y" prompts
  [1, ['Backspace']], // B / Circle: back in menus
  [2, ['[']], // X / Square: previous weapon
  [3, [']']], // Y / Triangle: next weapon
  [4, ['Shift']], // LB / L1: run
  [5, ['Control']], // RB / R1: fire
  [6, ['[']], // LT / L2: previous weapon
  [7, ['Control']], // RT / R2: fire
  [8, ['Tab']], // Back / Share: automap
  [9, ['Escape']], // Start / Options: menu
  [12, ['w']], // D-pad up
  [13, ['s']], // D-pad down
  [14, ['a']], // D-pad left
  [15, ['d']], // D-pad right
];

const AXIS_KEYS: ReadonlyArray<readonly [axisIndex: number, negativeKey: string, positiveKey: string]> = [
  [0, 'q', 'e'], // Left stick X: strafe
  [1, 'w', 's'], // Left stick Y: move
  [2, 'a', 'd'], // Right stick X: turn
];

const addKeys = (pressedKeys: Set<string>, keys: readonly string[]) => {
  for (const key of keys) {
    pressedKeys.add(key);
  }
};

const addGamepadKeys = (pressedKeys: Set<string>, gamepad: Gamepad) => {
  for (const [buttonIndex, keys] of BUTTON_KEYS) {
    if (gamepad.buttons[buttonIndex]?.pressed) {
      addKeys(pressedKeys, keys);
    }
  }
  for (const [axisIndex, negativeKey, positiveKey] of AXIS_KEYS) {
    const value = gamepad.axes[axisIndex] ?? 0;
    if (value < -STICK_DEADZONE) {
      pressedKeys.add(negativeKey);
    }
    if (value > STICK_DEADZONE) {
      pressedKeys.add(positiveKey);
    }
  }
};

const readConnectedGamepads = () => navigator.getGamepads().filter((gamepad) => gamepad !== null);

const readConnectedGamepadKeys = (): Set<string> => {
  const pressedKeys = new Set<string>();
  for (const gamepad of readConnectedGamepads()) {
    addGamepadKeys(pressedKeys, gamepad);
  }
  return pressedKeys;
};

// Browsers report ids like "Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)".
const readConnectedGamepadName = (): string | null => {
  const gamepad = readConnectedGamepads()[0];
  return gamepad ? (gamepad.id.split(' (')[0] ?? gamepad.id) : null;
};

/**
 * Forwards every connected gamepad to the game as the keyboard keys its buttons and sticks stand for, and returns the
 * first connected pad's name for the page to show. The Gamepad API fires no events for button or stick changes, so the
 * pads are polled once per animation frame, and held keys are released when the tab is hidden or loses focus, since
 * polling stops then. Browsers only report a pad after one of its buttons is pressed.
 */
export const useDoomGamepad = (sessionRef: { current: DoomSession | null }) => {
  const [connectedGamepadName, setConnectedGamepadName] = useState<string | null>(null);

  useEffect(() => {
    const updateConnectedGamepad = () => setConnectedGamepadName(readConnectedGamepadName());
    updateConnectedGamepad();
    window.addEventListener('gamepadconnected', updateConnectedGamepad);
    window.addEventListener('gamepaddisconnected', updateConnectedGamepad);
    return () => {
      window.removeEventListener('gamepadconnected', updateConnectedGamepad);
      window.removeEventListener('gamepaddisconnected', updateConnectedGamepad);
    };
  }, []);

  useEffect(() => {
    let heldKeys = new Set<string>();
    let frameRequest = 0;

    const pressChangedKeys = (pressedKeys: Set<string>) => {
      for (const key of pressedKeys) {
        if (!heldKeys.has(key)) {
          sessionRef.current?.pressKey(key, true);
        }
      }
      for (const key of heldKeys) {
        if (!pressedKeys.has(key)) {
          sessionRef.current?.pressKey(key, false);
        }
      }
      heldKeys = pressedKeys;
    };
    const releaseHeldKeys = () => pressChangedKeys(new Set());
    const releaseHeldKeysWhenHidden = () => {
      if (document.visibilityState === 'hidden') {
        releaseHeldKeys();
      }
    };

    const pollGamepads = () => {
      pressChangedKeys(readConnectedGamepadKeys());
      frameRequest = requestAnimationFrame(pollGamepads);
    };
    frameRequest = requestAnimationFrame(pollGamepads);
    window.addEventListener('blur', releaseHeldKeys);
    document.addEventListener('visibilitychange', releaseHeldKeysWhenHidden);

    return () => {
      cancelAnimationFrame(frameRequest);
      window.removeEventListener('blur', releaseHeldKeys);
      document.removeEventListener('visibilitychange', releaseHeldKeysWhenHidden);
      releaseHeldKeys();
    };
  }, [sessionRef]);

  return connectedGamepadName;
};
