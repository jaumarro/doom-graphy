// DOOM's key codes for keys that aren't printable ASCII (doomkeys.h). doom.wasm's release build exported them as
// `KEY_*` globals; the sound build skips that post-link step, so the values live here.
const DOOM_KEY_CODE = {
  leftArrow: 0xac,
  rightArrow: 0xae,
  upArrow: 0xad,
  downArrow: 0xaf,
  strafeLeft: 0xa0,
  strafeRight: 0xa1,
  fire: 0xa3,
  use: 0xa2,
  shift: 0xb6,
  tab: 0x09,
  escape: 0x1b,
  enter: 0x0d,
  backspace: 0x7f,
  alt: 0xb8,
} as const;

/** Browser `KeyboardEvent.key` values that reach DOOM as one of its non-printable key codes. */
export const SPECIAL_KEY_CODES: ReadonlyMap<string, number> = new Map([
  ['ArrowLeft', DOOM_KEY_CODE.leftArrow],
  ['ArrowRight', DOOM_KEY_CODE.rightArrow],
  ['ArrowUp', DOOM_KEY_CODE.upArrow],
  ['ArrowDown', DOOM_KEY_CODE.downArrow],
  ['a', DOOM_KEY_CODE.leftArrow],
  ['d', DOOM_KEY_CODE.rightArrow],
  ['w', DOOM_KEY_CODE.upArrow],
  ['s', DOOM_KEY_CODE.downArrow],
  ['q', DOOM_KEY_CODE.strafeLeft],
  ['e', DOOM_KEY_CODE.strafeRight],
  [',', DOOM_KEY_CODE.strafeLeft],
  ['.', DOOM_KEY_CODE.strafeRight],
  // F fires too, since Ctrl+W (fire while moving) closes the tab on Windows and Linux.
  ['f', DOOM_KEY_CODE.fire],
  ['Control', DOOM_KEY_CODE.fire],
  [' ', DOOM_KEY_CODE.use],
  ['Shift', DOOM_KEY_CODE.shift],
  ['Tab', DOOM_KEY_CODE.tab],
  ['Escape', DOOM_KEY_CODE.escape],
  ['Enter', DOOM_KEY_CODE.enter],
  ['Backspace', DOOM_KEY_CODE.backspace],
  ['Alt', DOOM_KEY_CODE.alt],
]);

/** Whether a key is printable ASCII, which DOOM reads as its lowercase character code. */
export const isPrintableKey = (key: string) => key.length === 1 && key.charCodeAt(0) < 128;

/** DOOM's key code for a browser key, or null when the game has no use for it. */
export const findDoomKeyCode = (key: string): number | null => {
  const specialKeyCode = SPECIAL_KEY_CODES.get(key) ?? SPECIAL_KEY_CODES.get(key.toLowerCase());
  if (specialKeyCode !== undefined) {
    return specialKeyCode;
  }
  return isPrintableKey(key) ? key.toLowerCase().charCodeAt(0) : null;
};

/** Whether the game consumes this key, so the page can swallow the browser event before anything else acts on it. */
export const isDoomKey = (key: string) => findDoomKeyCode(key) !== null;
