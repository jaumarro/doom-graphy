# Can a chart run DOOM?

Yes. This repo runs DOOM inside a heatmap built with the [Graphy SDK](https://graphy.dev). Every frame of the game
becomes a dataset of up to 36,000 rows, and Graphy draws it as colored tiles. You can move, shoot, hear the
soundtrack, hover a tile to read its row, wrap the screen into polar coordinates, and restyle it through six looks.

**[Play it →](https://doom-graphy.vercel.app/)**

```bash
pnpm install   # also downloads doom.wasm and its GPL source from the GitHub release
pnpm dev
```

It is a showcase of how far the SDK bends. Each section below ends in the commit that added it, so `git log` reads
as the same story.

## Every frame is a dataset

DOOM runs as WebAssembly in a Web Worker. For each frame, the page samples one pixel per tile and turns it into a row:

| tileColumn | tileRow | pixelColor | luminance | scanline |
| ---------- | ------- | ---------- | --------- | -------- |
| 120        | 75      | `#54af48`  | 0.581     | 1        |
| 121        | 75      | `#800101`  | 0.11      | 1        |

That is enough to describe a heatmap. The page prints the spec it runs:

<!-- prettier-ignore -->
```ts
pipe(
  createSpec({ x: 'tileColumn', y: 'tileRow', color: 'pixelColor' }),
  geom.tile(),
  scale.x.discrete({ domain: columnIndices }),
  scale.y.discrete({ domain: rowIndices }),
  scale.color.discrete(),
)
```

At 960×600 with 4 px tiles that is 240 × 150 = **36,000 data points per frame**, recompiled as the game runs.

→ [`src/doom-spec.ts`](src/doom-spec.ts), [`src/doom-frame.utils.ts`](src/doom-frame.utils.ts) ·
commits [`27123a8`](https://github.com/graphysdk/doom-graphy/commit/27123a811ce7b99d934af3daa7d449eee69bd043),
[`2949d6d`](https://github.com/graphysdk/doom-graphy/commit/2949d6d7cea0918644341a423ac206a55477d0a7)

## Same data, different chart

The **Radial** switch swaps the geom and the coordinate system. The rows don't change:

```ts
    case 'radial':
      // Points draw the first row of a discrete y nearest the origin, so the rows run in reverse to put row 0 on the rim.
      return pipe(
        baseSpec,
        geom.point(),
        scale.y.discrete({ domain: listIndicesDescending(grid.rowCount) }),
        coord.polar({ theta: 'x' })
      );
```

Columns become angles, rows become distance from the center, and the game keeps running in a circle.

→ [`src/doom-spec.ts`](src/doom-spec.ts) · commit [`0a6e638`](https://github.com/graphysdk/doom-graphy/commit/0a6e6384d4435b1b10bdad1265bfa91fdf4e4082)

## A custom renderer, without forking

The built-in tile renderer draws one SVG rectangle per tile, which means tens of thousands of DOM nodes updated every
frame. DOOM never uses more than 256 colors, so a renderer plugin groups tiles by the color the engine resolved and
draws **one path per color**:

```ts
export const svgPathTileRenderer = defineGeomRenderer('tile', {
  coord: 'cartesian',
  swatchShape: 'square',
  render: ({ layer, styleReaders, panelRect }) => (
    <SvgPathTiles
      layer={layer}
      styleReaders={styleReaders}
      panelWidth={panelRect.width}
      panelHeight={panelRect.height}
    />
  ),
  renderHover: ({ primary, panelRect }) => (
    <HoveredTileOutline primary={primary} panelWidth={panelRect.width} panelHeight={panelRect.height} />
  ),
  renderHoverCompanions: () => null,
});
```

Scales, layout, styling and hover still come from Graphy; only the paint changes. At 16,000 tiles the chart drops from
16,001 SVG nodes to about 120. In production builds on a laptop, 16,000 tiles render at roughly 35 fps (the game's
own tick rate) and 36,000 at roughly 20. Measure production builds: React's development checks make the same page two
to four times slower.

→ [`src/tile-renderers.tsx`](src/tile-renderers.tsx) · commits
[`9e13231`](https://github.com/graphysdk/doom-graphy/commit/9e132313c44e0d966ba74c5f153a1f492001adc6),
[`37cfc67`](https://github.com/graphysdk/doom-graphy/commit/37cfc6748303b8e71d61b955e2e3e5fe5aa23ba9)

## Slots: replace any piece of the chart

Graphy's hover engine re-reads the data only when the pointer moves, so a still cursor over a live chart shows a
stale value. Slots let you swap the tooltip for your own component. This one tracks the hovered tile and reads the
color the engine painted it from the current scene:

```ts
const styleReaders = useStyleReaders(layer);
const observation = findTileObservation(layer, liveTile);
// A tile the theme filtered out isn't drawn, so there is nothing to describe.
if (!observation) {
  return null;
}
const swatchColor = styleReaders.get('color', observation);
```

Two more slots wrap the default header and footer to measure them, so every tile stays exactly its size in pixels
with the "Made with Graphy" mark in place.

→ [`src/live-tile-tooltip.tsx`](src/live-tile-tooltip.tsx), [`src/measured-chrome-slots.tsx`](src/measured-chrome-slots.tsx) ·
commits [`ff29a4f`](https://github.com/graphysdk/doom-graphy/commit/ff29a4fdd3e46776e005e25f67600dab020269c7),
[`afd0914`](https://github.com/graphysdk/doom-graphy/commit/afd09141db805fb855a434aa28a41da13a95ee75)

## Six looks for the same frame

Each look changes one part of the spec over the same rows: five swap the color scale, and CRT filters the rows
themselves. The tooltip follows along through `styles()`. The page prints the spec it runs, and the choice lives in the
URL (`?theme=thermal&chart=radial`), so a link reproduces the view.

| Look     | Technique                                 | Spec                                                                            |
| -------- | ----------------------------------------- | ------------------------------------------------------------------------------- |
| Original | identity: the hex passes straight through | `scale.color.discrete()` on `pixelColor`                                        |
| Thermal  | named sequential scheme                   | `scale.color.continuous({ scheme: 'inferno' })` on `luminance`                  |
| Game Boy | multi-stop ramp in a chosen color space   | `{ range: ['#0f380f', '#306230', '#8bac0f', '#9bbc0f'], interpolate: 'rgb' }`   |
| Sepia    | ramp read through a square-root transform | `{ range: ['#1b120b', '#704214', '#f3e3c3'], transform: 'sqrt' }`               |
| Noir     | domain window, clamped                    | `{ range: ['#000000', '#ffffff'], domainMin: 0, domainMax: 0.45, clamp: true }` |
| CRT      | data transform: drop every other row      | `transform.filter({ variableName: 'scanline', operator: 'eq', value: 0 })`      |

Every luminance scale pins its domain, so colors hold steady from frame to frame instead of stretching to each frame's
extremes. Most use `0` to `1`. Noir stops at `0.45`, where DOOM's pixels mostly sit, so the whole ramp goes to the
shadows and anything brighter clips to white. CRT keeps the original palette and filters on the frame's `scanline`
column, so the chart's dark background shows through the missing rows.

→ [`src/doom-themes.ts`](src/doom-themes.ts) · commit [`e90f5a0`](https://github.com/graphysdk/doom-graphy/commit/e90f5a092fd05b9bf474861b63c1121492b6de78)

## How it runs

```text
DOOM (WebAssembly) in a Web Worker, ticking at 35 Hz
        ↓  transferable frame buffer
Page samples one pixel per tile → rows
        ↓
Graphy viz engine: scales, layout, colors
        ↓
Custom SVG tile renderer
```

The worker and the page pass one frame buffer back and forth instead of copying it. Keyboard and gamepad input go the
other way as key presses. Sound was added with a small C bridge in the game and plays through Web Audio, with music
converted from MUS to MIDI and synthesized by libADLMIDI in an AudioWorklet.

→ [`src/doom.worker.ts`](src/doom.worker.ts), [`src/start-doom-worker.ts`](src/start-doom-worker.ts),
[`src/doom-audio.ts`](src/doom-audio.ts) · commit [`0413ca6`](https://github.com/graphysdk/doom-graphy/commit/0413ca6d520efbf17ac64b0efd15b9389fd15d34)

## SDK APIs used

| API                                                                  | Where                                                            |
| -------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `pipe`, `createSpec`, `geom.tile`, `geom.point`, `coord.polar`       | [`src/doom-spec.ts`](src/doom-spec.ts)                           |
| `scale.color.discrete`, `scale.color.continuous`, `transform.filter` | [`src/doom-themes.ts`](src/doom-themes.ts)                       |
| `styles`, `style.*`, `config`                                        | [`src/doom-spec.ts`](src/doom-spec.ts)                           |
| `GraphProvider`, `GraphRenderer` with `slots` and `plugins`          | [`src/doom-heatmap.tsx`](src/doom-heatmap.tsx)                   |
| `defineGeomRenderer`, `getTileRectBounds`                            | [`src/tile-renderers.tsx`](src/tile-renderers.tsx)               |
| `DefaultTooltip`, `useSceneSelector`, `useStyleReaders`              | [`src/live-tile-tooltip.tsx`](src/live-tile-tooltip.tsx)         |
| `DefaultHeader`, `DefaultFooter`                                     | [`src/measured-chrome-slots.tsx`](src/measured-chrome-slots.tsx) |

## Scripts

| Command                                            | What it does                                             |
| -------------------------------------------------- | -------------------------------------------------------- |
| `pnpm dev`                                         | Vite dev server                                          |
| `pnpm build`                                       | typecheck and production build (measure fps on this one) |
| `pnpm preview`                                     | serve the production build                               |
| `pnpm fetch:doom`                                  | download `doom.wasm` or its GPL source if missing        |
| `pnpm lint`, `pnpm typecheck`, `pnpm format:check` | checks CI runs                                           |

## Credits and licenses

The app code is [MIT](LICENSE). It runs [doom.wasm](https://github.com/jacobenget/doom.wasm) (GPL-2.0), built on
[doomgeneric](https://github.com/ozkl/doomgeneric), with sound added; the patched source ships next to the binary in
the release. The game is the DOOM shareware episode by id Software. Music plays through
[libADLMIDI](https://github.com/Wohlstand/libADLMIDI) (LGPL). The title font is [Teko](https://fonts.google.com/specimen/Teko)
(SIL OFL). The Graphy SDK has its own license. Details in [THIRD_PARTY.md](THIRD_PARTY.md).

DOOM is a registered trademark of ZeniMax Media Inc. This project is not affiliated with or endorsed by id Software or
ZeniMax Media.
