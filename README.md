# wallpapers

A collection of live wallpapers.

## Wallpapers

| Wallpaper           | Platform / Format                          | How to use                                                                             |
| ------------------- | ------------------------------------------ | -------------------------------------------------------------------------------------- |
| **Dot Field Kitty** | Windows ([Lively Wallpaper]) / any browser | Download `dot-field-kitty.zip` or open `kitty/index.html` ([details](kitty/README.md)) |
| **Dot Field**       | 4K still PNG + seamless 30 s MP4 loop      | Render with Python + FFmpeg ([details](dot-field/README.md))                           |

[Lively Wallpaper]: https://github.com/lively-community/lively

## Nix

If you use Nix / NixOS, `flake.nix` exposes:

- `packages.<system>.kitty` — builds `dot-field-kitty.zip`
- `packages.<system>.dot-field` — builds default dark/light PNGs and MP4 loops
- `lib.mkDotField { inherit pkgs modes; }` and `overlays.default` (`pkgs.mkDotFieldWallpaper`) — render `dot-field` with custom palettes
- `nix flake check` — runs all tests and formatting checks
