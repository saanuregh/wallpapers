# Dot Field Orca

A mother orca and her calf play in a sea of dots, seen from above. They circle the moon's reflection,
then head out into open water. She glides on her back while the calf swims over her belly, rolls, and
slips under her. They rest side by side and breathe; she slaps the water with her tail, dives, and
breaches across the moon while the calf leaps after her. Their wakes glow, their breath drifts off as
mist, and a splash throws up foam and drops that settle as stars. The dance takes a minute and loops
without a seam. Stills, videos and the live wallpaper all open on the belly swim.

## Scenes

| Scene          | Mode           | What it looks like                                                          |
| -------------- | -------------- | --------------------------------------------------------------------------- |
| Moon pool      | `moon-pool`    | Dark blue swells round the rippling reflection of the moon                  |
| Living light   | `living-light` | A black sea where the waves show only in the glow the two leave behind them |
| Lagoon (dark)  | `lagoon-dark`  | Shallow water at night, with a net of moonlight and shadows on the sand     |
| Lagoon (light) | `lagoon-light` | The same lagoon by day, over pale sand                                      |

## Use it

- **Windows (Lively Wallpaper):** download `dot-field-orca-lively.zip` from Releases (or run
  `bun tools/wallpapers.js lively dot-field-orca -o dist`) and drag it into Lively. Right-click →
  **Customise** to pick the scene, dot size, speed, and frame rate.
- **Linux still or video:** download `dot-field-orca-stills.zip` or
  `dot-field-orca-video-<res>-<fps>fps.zip` from Releases, or render one scene by its mode:

  ```sh
  bun tools/wallpapers.js still dot-field-orca --mode living-light --size 4k -o dist
  bun tools/wallpapers.js video dot-field-orca --mode moon-pool --preset 4k60 -o dist
  ```

On a tall screen the whole dance turns a quarter to fill it. With `--duration`, a video plays the
whole dance faster or slower, so it still loops. On an OLED screen, use the live version or the still
of Living light for exact black: compression leaves some of an MP4's background only nearly black.

## Layout

| Path                           | What it holds                                                      |
| ------------------------------ | ------------------------------------------------------------------ |
| `js/scenes.js`                 | The colours and kind of water of each scene                        |
| `js/sea.js`                    | The shader that draws the water, the moon, wakes, rings and foam   |
| `js/dance.js`                  | Where the two are at each moment, how they roll, breathe and slap  |
| `js/swim.js`                   | Closed swimming paths and bodies that bend along them              |
| `js/orca.js`                   | The 3D body of an orca, its colours, light and shadow              |
| `js/raster.js`                 | Draws 3D surfaces with one pixel per dot                           |
| `js/sparkle.js`                | The sparks in a wake, the spray of a splash and the mist of breath |
| `js/main.js`                   | Screen layout, settings and the drawing of one frame               |
| `../../shared/web/`            | Shared dot field, colour helpers and live page wiring              |
| `preview.gif`, `thumbnail.jpg` | Lively gallery images, made with the commands below                |

To add a scene, add it to `js/scenes.js`, to the `scene` list in `LivelyProperties.json`, and to
`modes` and `modeSettings` in `wallpaper.json`, and to the video jobs in
`.github/workflows/release.yml`. The tests check that they agree.

Remake the gallery images after a visual change. The preview plays the dance at three times its speed, and is
recorded without loss because compression noise makes the GIF several times larger:

```sh
bun tools/wallpapers.js video dot-field-orca --mode moon-pool --width 480 --height 270 --fps 12 --duration 20 --encoder png -o dist
ffmpeg -i dist/dot-field-orca-moon-pool-480x270-12fps.mp4 -vf "split[a][b];[a]palettegen=max_colors=32[p];[b][p]paletteuse=dither=none" wallpapers/dot-field-orca/preview.gif
bun tools/wallpapers.js still dot-field-orca --mode moon-pool --size 800x450 -o dist
ffmpeg -i dist/dot-field-orca-moon-pool-800x450.png -q:v 3 wallpapers/dot-field-orca/thumbnail.jpg
```

## Tests

```sh
bun test wallpapers/dot-field-orca/tests/
```
