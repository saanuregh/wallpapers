# Wallpapers

Cross-platform live and looping wallpapers built with plain HTML/JS/WebGL and [Bun](https://bun.sh).
Every wallpaper ships as both a **Lively Wallpaper** `.zip` (Windows & browsers) and seamless
**Linux video loops (MP4) + stills (PNG)** in dark and light modes (`dot-field-oled`
is dark only, and `dot-field-orca` has four scenes) at 1080p, 1440p, and 4K (30 and 60 fps).

## Wallpapers

| Wallpaper                                                 | Description                                                                               | Lively (Windows / Web) | Linux MP4 & PNG |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ---------------------- | --------------- |
| [`dot-field`](wallpapers/dot-field/README.md)             | Calm dithered dot-field of slow-drifting procedural clouds in dark, light, or custom hues | Yes                    | Yes             |
| [`dot-field-kitty`](wallpapers/dot-field-kitty/README.md) | Dot field with stars, aurora, moon/sun, and an interactive kitty playing with a yarn ball | Yes                    | Yes             |
| [`dot-field-oled`](wallpapers/dot-field-oled/README.md)   | Dot field on true black for OLED screens, with a slow pixel shift in the live version     | Yes                    | Yes             |
| [`dot-field-orca`](wallpapers/dot-field-orca/README.md)   | A mother orca and her calf play in a dithered sea seen from above, in four scenes         | Yes                    | Yes             |

## Quick install (prebuilt)

Download from [GitHub Releases](https://github.com/saanuregh/wallpapers/releases):

- **Windows ([Lively Wallpaper](https://github.com/lively-community/lively)):** download
  `<name>-lively.zip` and drag it into the Lively window. Right-click → **Customise** for theme,
  dot size, speed, and coat settings.
- **Linux (live video loop on Wayland):** download `<name>-video-<res>-<fps>fps.zip` (contains
  each mode's `.mp4` + `.png`) and run with [`mpvpaper`](https://github.com/GhostNaN/mpvpaper):

  ```sh
  mpvpaper -o "no-audio loop-file=inf" '*' dot-field-kitty-dark-3840x2160-60fps.mp4
  ```

- **Linux (static PNG):** download `<name>-stills.zip` and set with `hyprpaper`, `swww`, or your
  desktop's wallpaper picker:

  ```sh
  swww img dot-field-dark-4k.png
  ```

## Render locally

Requirements: [Bun](https://bun.sh) 1.4+ and `ffmpeg` (plus Chromium/Chrome on Linux or Windows
when recording web wallpapers like `dot-field-kitty` and `dot-field-orca`; macOS uses native `WKWebView`).

On Linux, web wallpapers record much faster with Mesa's lavapipe than with Chromium's own software
renderer. Install it (`mesa-vulkan-drivers` on Ubuntu) and set `VK_DRIVER_FILES` to its driver file, such
as `/usr/share/vulkan/icd.d/lvp_icd.json`.

```sh
# List available wallpapers and video presets
bun tools/wallpapers.js list

# Build Lively Wallpaper zips
bun tools/wallpapers.js lively all -o dist

# Render PNG stills (1080p, 1440p, 4k, or custom WxH)
bun tools/wallpapers.js still dot-field --mode all --size 4k -o dist

# Render seamless MP4 loops (preset or custom dimensions/fps/encoder)
bun tools/wallpapers.js video dot-field-kitty --mode dark --preset 4k60 -o dist
bun tools/wallpapers.js video dot-field-orca --mode moon-pool --preset 4k60 -o dist
bun tools/wallpapers.js video dot-field --mode dark --width 2560 --height 1440 --fps 60 --encoder libx265 -o dist

# Run the test suite
bun tools/wallpapers.js test
```

## Layout

- `wallpapers/<name>/` — self-contained wallpapers auto-discovered via `wallpaper.json`.
- `shared/web/` — shared browser WebGL dot-field shader (`field.js`), live runner
  (`runner.js`), and colour helpers (`colour.js`).
- `tools/` — zero-dependency Bun CLI (`wallpapers.js`), web recorder (`record-web.js`), and ZIP/PNG/WebView helpers (`lib/`).
- `nix/` & `flake.nix` — optional Nix flake integration.

## Optional: Nix

Nix is not required, but `flake.nix` exposes packages, an overlay, and dev shells for NixOS users:

```nix
inputs.wallpapers.url = "github:saanuregh/wallpapers";
# Apply inputs.wallpapers.overlays.default, then:
pkgs.mkDotFieldWallpaper {
  dark = { ground = "#0e0e0e"; border = "#3f3f3f"; hues = [ "#82b4fe" "#c09efc" ]; };
  light = { ground = "#e2e2e2"; border = "#cbcbcb"; hues = [ "#2b61b0" "#764cb2" ]; };
}
```

```sh
nix build .#dot-field                  # dark & light 4K stills + 15fps loops (offline, no Chromium)
nix build .#dot-field-lively           # dot-field-lively.zip
nix build .#dot-field-oled             # true-black 4K still + 15fps loop (offline, no Chromium)
nix build .#dot-field-oled-lively      # dot-field-oled-lively.zip
nix build .#dot-field-kitty-lively     # dot-field-kitty-lively.zip
nix build .#dot-field-orca-lively      # dot-field-orca-lively.zip
nix run . -- list                      # run the unified Bun CLI
nix develop .#render                   # shell with bun, ffmpeg, and chromium
nix flake check -L                     # run offline tests and formatting checks
```

## License

[MIT](LICENSE)
