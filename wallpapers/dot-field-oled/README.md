# Dot Field OLED

The drifting dot clouds of [Dot Field](../dot-field/README.md) on true black, made for OLED screens.
The background is always `#000000`, and the clouds are thinner than Dot Field's, so large parts of the
screen are completely off.

## Use it

- **Windows (Lively Wallpaper):** download `dot-field-oled-lively.zip` from Releases (or run
  `bun tools/wallpapers.js lively dot-field-oled -o dist`) and drag it into Lively. Right-click →
  **Customise** to pick the two dot colours, dot size, cloud speed, and frame rate.
- **Linux still or video:**

  ```sh
  bun tools/wallpapers.js still dot-field-oled --size 4k -o dist
  bun tools/wallpapers.js video dot-field-oled --preset 4k60 -o dist
  ```

## Which version to use on OLED

- **Live version:** the background is exact black, and the image moves one pixel a minute, back and
  forth, to spread wear. The position follows the clock, so it carries on after a restart. It does
  not move while Lively pauses the wallpaper.
- **Still:** exact black, but it does not move.
- **MP4:** does not move either, and compression leaves some of the background only nearly black. It
  is encoded at a higher quality than Dot Field to limit that, so the file is larger. Only the default
  `libx264` encoder uses the higher quality.

## Tests

```sh
bun test wallpapers/dot-field-oled/tests/
```
