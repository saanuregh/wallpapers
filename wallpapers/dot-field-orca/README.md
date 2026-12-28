# Dot Field Orca

A mother orca and her calf play in a sea of dots, seen from above. They circle the moon's reflection,
then head out into open water. She glides on her back while the calf swims over her belly, rolls, and
slips under her. They rest side by side and breathe; she slaps the water with her tail, dives, and
breaches across the moon while the calf leaps after her. Their wakes glow, their breath drifts off as
mist, and a splash throws up foam and drops that settle as stars. The dance takes a minute and loops
without a seam. Stills and the live wallpaper both open on the belly swim.

## Scenes

| Scene          | Mode           | What it looks like                                                          |
| -------------- | -------------- | --------------------------------------------------------------------------- |
| Moon pool      | `moon-pool`    | Dark blue swells round the rippling reflection of the moon                  |
| Living light   | `living-light` | A black sea where the waves show only in the glow the two leave behind them |
| Lagoon (dark)  | `lagoon-dark`  | Shallow water at night, with a net of moonlight and shadows on the sand     |
| Lagoon (light) | `lagoon-light` | The same lagoon by day, over pale sand                                      |

## Use it

- **`frame-rust` (Windows, Linux Wayland, macOS):** download `dot-field-orca-frame.zip` from
  Releases (or run `bun tools/wallpapers.ts frame dot-field-orca -o dist`) and drag it into
  `frame-rust`. Customize the scene, dot spacing, speed, and optional **Audio reactive** mode (off
  by default) in the inspector panel.
- **Static PNG still:** download `dot-field-orca-stills.zip` from Releases, or render one scene by
  its mode:

  ```sh
  bun tools/wallpapers.ts still dot-field-orca --mode living-light --size 4k -o dist
  ```

On a tall screen the whole dance turns a quarter to fill it. On an OLED screen, **Living light**
uses exact `#000000` for unlit water.

## Layout

| Path                           | What it holds                                                      |
| ------------------------------ | ------------------------------------------------------------------ |
| `project.json`                 | `frame-rust` / Wallpaper Engine metadata and inspector properties  |
| `wallpaper.json`               | Manifest for the unified CLI and still capture                     |
| `src/scenes.ts`                | The colours and kind of water of each scene                        |
| `src/sea.ts`                   | The shader that draws the water, the moon, wakes, rings and foam   |
| `src/dance.ts`                 | Where the two are at each moment, how they roll, breathe and slap  |
| `src/swim.ts`                  | Closed swimming paths and bodies that bend along them              |
| `src/orca.ts`                  | The 3D body of an orca, its colours, light and shadow              |
| `src/raster.ts`                | Draws 3D surfaces with one pixel per dot                           |
| `src/sparkle.ts`               | The sparks in a wake, the spray of a splash and the mist of breath |
| `src/main.ts`                  | Screen layout, settings and the drawing of one frame               |
| `../../shared/web/`            | Shared dot field, colour helpers and `frame-rust` page wiring      |
| `preview.gif`, `thumbnail.jpg` | Library preview images                                             |

To add a scene, add it to `src/scenes.ts`, to the `scene` options in `project.json`, and to `modes`
and `still.modeSettings` in `wallpaper.json`. The tests check that they agree.

## Tests

```sh
bun test wallpapers/dot-field-orca/tests/
```
