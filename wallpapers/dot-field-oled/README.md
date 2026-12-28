# Dot Field OLED

The drifting dot clouds of [Dot Field](../dot-field/README.md) on true black, built as a native
`wgpu` scene for [`frame-rust`](https://github.com/aliumutidiz/frame-rust) and tailored for OLED
screens. The background is pinned to `#000000`, and the clouds are thinner than Dot Field's, so
large parts of the screen stay completely off.

## Use it

- **`frame-rust` (Windows, Linux Wayland, macOS):** download `dot-field-oled-frame.zip` from
  Releases (or run `bun tools/wallpapers.ts frame dot-field-oled -o dist`) and drag it into
  `frame-rust`. Customize the two dot colours, dot spacing, cloud speed, and optional **Audio
  reactive** mode (off by default) in the inspector panel.
- **Static PNG still:**

  ```sh
  bun tools/wallpapers.ts still dot-field-oled --size 4k -o dist
  ```

## OLED wear protection

- **Live native scene:** runs directly on the GPU with exact `#000000` gaps and shifts one pixel per
  minute back and forth across an 8×8-cell sweep to spread wear evenly across subpixels.
- **Static still:** exact `#000000` background, does not shift.

## Tests

```sh
bun test wallpapers/dot-field-oled/tests/
```
