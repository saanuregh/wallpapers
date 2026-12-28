# Dot Field

A calm dithered dot field of wide, slow-drifting procedural clouds on a solid background, built as a
native `wgpu` scene for [`frame-rust`](https://github.com/aliumutidiz/frame-rust) plus deterministic
offline PNG stills.

Both the live scene shader (`../../shared/scene/dotfield.frag`) and the offline Bun still renderer
(`render.ts`) run the exact same 3D periodic Perlin cloud math, 8×8 Bayer dithering, vertical fade,
and dot colouring.

## Use it

- **`frame-rust` (Windows, Linux Wayland, macOS):** download `dot-field-frame.zip` from Releases (or
  run `bun tools/wallpapers.ts frame dot-field -o dist`) and drag it into `frame-rust`. Customize
  Dark, Light, or Custom colours, dot spacing, cloud speed, and optional **Audio reactive** mode
  (off by default) in the inspector panel.
- **Static PNG still (Bun, no browser required):**

  ```sh
  # Via unified CLI
  bun tools/wallpapers.ts still dot-field --mode all --size 4k -o dist

  # Or directly with custom colours (verifies border contrast)
  bun wallpapers/dot-field/render.ts out --preset dark --width 3840 --height 2160
  bun wallpapers/dot-field/render.ts out \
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
