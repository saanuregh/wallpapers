# wallpapers

A collection of live wallpapers, built and tested with Nix.

## Wallpapers

| Name                      | Target           | Build               | Details                            |
| ------------------------- | ---------------- | ------------------- | ---------------------------------- |
| `kitty` (Dot Field Kitty) | Lively Wallpaper | `nix build .#kitty` | [kitty/README.md](kitty/README.md) |

## Common tasks

| I want to…            | Run                  |
| --------------------- | -------------------- |
| Build a wallpaper     | `nix build .#<name>` |
| Run all checks        | `nix flake check -L` |
| Format the repository | `nix fmt`            |

## Adding a wallpaper

1. Create `<name>/` with `default.nix` (builds the deliverable), `check.nix` (tests it), and `README.md`.
2. Add `"<name>"` to the `wallpapers` list in `flake.nix`.
3. Add or extend a workflow under `.github/workflows/` if you want CI artifacts.
