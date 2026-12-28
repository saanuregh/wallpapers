# Wallpapers

Cross-platform live wallpapers built in TypeScript and GLSL for
[`frame-rust`](https://github.com/aliumutidiz/frame-rust) (Windows, Linux Wayland, and macOS via
[`frame-rust-for-mac`](https://github.com/ExorTek/frame-rust-for-mac)), plus static PNG stills at
1080p, 1440p, and 4K.

Pure-shader wallpapers (`dot-field`, `dot-field-oled`) run as **native `wgpu` scenes**
(`type: "scene"`, zero browser process); interactive Canvas2D + WebGL wallpapers (`dot-field-kitty`,
`dot-field-orca`) ship as **self-contained web bundles** (`type: "web"`).

## Wallpapers

| Wallpaper                                                 | Description                                                                               | `frame-rust` engine | Static PNG stills |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------- | ----------------- |
| [`dot-field`](wallpapers/dot-field/README.md)             | Calm dithered dot-field of slow-drifting procedural clouds in dark, light, or custom hues | Native `wgpu` scene | Dark, Light       |
| [`dot-field-kitty`](wallpapers/dot-field-kitty/README.md) | Dot field with stars, aurora, moon/sun, and an interactive kitty playing with a yarn ball | Web (interactive)   | Dark, Light       |
| [`dot-field-oled`](wallpapers/dot-field-oled/README.md)   | Dot field on true black for OLED screens with a 1-minute GPU pixel shift                  | Native `wgpu` scene | Dark              |
| [`dot-field-orca`](wallpapers/dot-field-orca/README.md)   | A mother orca and her calf play in a dithered sea seen from above, in four scenes         | Web                 | Four scenes       |

## Quick install (prebuilt)

Download from [GitHub Releases](https://github.com/saanuregh/wallpapers/releases):

- **Live wallpaper ([`frame-rust`](https://github.com/aliumutidiz/frame-rust) on Windows, Linux Wayland, or macOS):**
  download `<name>-frame.zip` and drag it into the `frame-rust` window (or **Import → Import File or Archive…**).
  - Customize themes, colours, dot spacing, speed, coats, and scenes in the right-hand inspector panel.
  - On **Hyprland**, enable **Settings → Playback & Rules → Interactive web wallpapers** (or run
    `frame-tools run-web <dir> --interactive`) so `dot-field-kitty` receives clicks to throw the yarn ball.
  - No Steam or Wallpaper Engine installation is required.
- **Static PNG still:** download `<name>-stills.zip` and set with `hyprpaper`, `swww`, or your desktop's wallpaper picker:

  ```sh
  swww img dot-field-dark-4k.png
  ```

## Build and develop locally

Requirements: [Bun](https://bun.sh) 1.5+ (plus Chromium/Chrome on Linux or Windows when capturing
PNG stills for web wallpapers like `dot-field-kitty` and `dot-field-orca`; macOS uses native `WKWebView`).

On Linux, headless Chromium renders faster with Mesa's lavapipe (`mesa-vulkan-drivers`) by setting
`VK_DRIVER_FILES=/usr/share/vulkan/icd.d/lvp_icd.json`.

```sh
# List wallpapers, frame-rust engines, and modes
bun tools/wallpapers.ts list

# Build frame-rust wallpaper archives (dist/*-frame.zip)
bun tools/wallpapers.ts frame all -o dist

# Render static PNG stills (1080p, 1440p, 4k, or custom WxH)
bun tools/wallpapers.ts still dot-field --mode all --size 4k -o dist
bun tools/wallpapers.ts still dot-field-kitty --mode dark --size 1440p -o dist

# Typecheck, lint, format check, and tests (all built into Bun 1.5)
bun check
bun lint
bun fmt --check
bun tools/wallpapers.ts test
```

## Layout and adding a wallpaper

- `wallpapers/<name>/` — self-contained wallpaper auto-discovered via `wallpaper.json` and `project.json`:
  - **Native `wgpu` scene (`frame.type: "scene"`):** `project.json`, `scene.json`, `models/`, `materials/`, and optional shared shaders from `shared/scene/`.
  - **Web wallpaper (`frame.type: "web"`):** `project.json`, `index.html` (`<script src="app.js"></script>`), and typed ES modules under `src/` bundled by `Bun.build`.
- `shared/scene/` — shared native `wgpu` GLSL dot-field shader (`dotfield.vert`, `dotfield.frag`).
- `shared/web/` — shared typed browser runtime (`colour.ts`, `field.ts`, `runner.ts`, `types.ts`).
- `tools/` — zero-dependency TypeScript CLI (`wallpapers.ts`), `frame-rust` packager (`lib/frame.ts`), schema validators (`lib/manifest.ts`), still capture (`record-web.ts`), and ZIP/PNG/WebView helpers (`lib/`).
- `nix/` & `flake.nix` — optional Nix flake integration.

## Optional: Nix

`flake.nix` exposes `frame-rust` archives, offline PNG stills, an overlay, and dev shells:

```nix
inputs.wallpapers.url = "github:saanuregh/wallpapers";
# Apply inputs.wallpapers.overlays.default, then:
pkgs.mkDotFieldWallpaper {
  dark = { ground = "#0e0e0e"; border = "#3f3f3f"; hues = [ "#82b4fe" "#c09efc" ]; };
  light = { ground = "#e2e2e2"; border = "#cbcbcb"; hues = [ "#2b61b0" "#764cb2" ]; };
}
```

```sh
nix build .#dot-field-frame            # dot-field-frame.zip (native wgpu scene)
nix build .#dot-field-oled-frame       # dot-field-oled-frame.zip (native wgpu scene)
nix build .#dot-field-kitty-frame      # dot-field-kitty-frame.zip (interactive web bundle)
nix build .#dot-field-orca-frame       # dot-field-orca-frame.zip (web bundle)
nix build .#dot-field                  # dark & light 4K PNG stills (offline, no Chromium)
nix build .#dot-field-oled             # true-black 4K PNG still (offline, no Chromium)
nix run . -- list                      # run the unified Bun CLI
nix develop .#render                   # shell with bun, typescript, and chromium
nix flake check -L                     # run offline tests, typecheck, and formatting checks
```

## License

[MIT](LICENSE)
