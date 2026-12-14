# Dot Field

A calm dithered dot field of wide, slow-drifting procedural clouds on a solid background, available
both as a live WebGL wallpaper for [Lively Wallpaper](https://github.com/lively-community/lively)
and as deterministic PNG stills + seamless MP4 loops for Linux.

Both the live WebGL shader (`../../shared/web/field.js`) and the offline Bun renderer (`render.js`)
run the exact same 3D periodic Perlin cloud math, 8×8 Bayer dithering, vertical fade, and dot
colouring.

## Use it

- **Windows (Lively Wallpaper):** download `dot-field-lively.zip` from Releases (or run
  `bun tools/wallpapers.js lively dot-field -o dist`) and drag it into Lively. Right-click →
  **Customise** to pick Dark, Light, or Custom colours, dot size, cloud speed, and frame rate.
- **Browser preview:** open `index.html` directly in any WebGL browser.
- **Linux video / still (Bun + `ffmpeg`, no browser required):**

  ```sh
  # Via unified CLI
  bun tools/wallpapers.js video dot-field --mode all --preset 4k60 -o dist
  bun tools/wallpapers.js still dot-field --mode dark --size 1440p -o dist

  # Or directly with custom colours (verifies seamless loop + border contrast)
  bun wallpapers/dot-field/render.js out --preset dark --width 3840 --height 2160 --fps 30
  bun wallpapers/dot-field/render.js out \
    --ground '#0e0e0e' --border '#3f3f3f' --hues '#82b4fe' '#c09efc'
  ```

## Built-in presets

| Preset  | Ground    | Border    | Hues                 |
| ------- | --------- | --------- | -------------------- |
| `dark`  | `#18181f` | `#353545` | `#6898d4`, `#9478d0` |
| `light` | `#f0eff4` | `#c5c3d2` | `#3a6aa8`, `#6a4ea8` |

## Tests

```sh
bun test wallpapers/dot-field/tests/
```
