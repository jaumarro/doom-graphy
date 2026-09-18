# Third-party components

The MIT license in [LICENSE](LICENSE) covers the code in this repository. The app also runs or depends on the
following, each under its own terms.

| Component                                                                                                  | How it is used                                                                     | License                                                    |
| ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| [doom.wasm](https://github.com/jacobenget/doom.wasm) on [doomgeneric](https://github.com/ozkl/doomgeneric) | The game, patched to play sound. Downloaded from the GitHub release, not committed | GPL-2.0                                                    |
| DOOM shareware episode (`DOOM1.WAD`) by id Software                                                        | Embedded in `doom.wasm`                                                            | id Software's shareware terms                              |
| [libADLMIDI](https://github.com/Wohlstand/libADLMIDI) via `libadlmidi-js`                                  | Music synthesis                                                                    | LGPL-3.0                                                   |
| [Teko](https://fonts.google.com/specimen/Teko) via `@fontsource/teko`                                      | Title and chart font                                                               | SIL Open Font License 1.1                                  |
| [Graphy SDK](https://graphy.dev) (`@graphysdk/react`, `@graphysdk/viz-engine`)                             | Charting                                                                           | PolyForm Noncommercial, Small Business or Free Trial 1.0.0 |

## GPL-2.0 corresponding source

`doom.wasm` is built from doom.wasm with a patch that forwards the game's sound and music to JavaScript. The
`doom-wasm-v1` release holds the binary next to its corresponding source (`doom-wasm-sound-source.tar.gz`) and the
patch on its own (`doom-wasm-sound.patch`). `pnpm install` places both in `public/source/`, so every deployment serves
the source alongside the binary.

## Trademarks

DOOM is a registered trademark of ZeniMax Media Inc. This project is not affiliated with or endorsed by id Software or
ZeniMax Media.
