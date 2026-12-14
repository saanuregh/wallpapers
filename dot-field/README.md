# Dot Field

A procedural 4K dithered dot-field wallpaper generator. For a colour palette it renders:

- `still.png` — the calmest still frame (checked against a border-contrast ceiling)
- `loop.mp4` — a seamless 30 s, 15 fps H.264 video loop (for `mpvpaper`, Lively, Wallpaper Engine,
  etc.)

## Requirements

- Python 3 with `numpy` and `pillow` (`pip install -r requirements.txt`)
- `ffmpeg` and `ffprobe` on your `PATH`

## Render a wallpaper

```sh
# Built-in dark or light preset
python3 make_wallpaper.py out-dark --preset dark
python3 make_wallpaper.py out-light --preset light

# Custom colours
python3 make_wallpaper.py out-custom \
  --ground '#18181f' \
  --border '#353545' \
  --hues '#6898d4' '#9478d0'
```

## Working on it

| Task          | Command                                          |
| ------------- | ------------------------------------------------ |
| Run the tests | `python3 -m unittest discover -p 'test_*.py' -v` |

Nix users can also build the default dark/light pair with `nix build .#dot-field` from the repo
root, or pass custom palettes through `overlays.default` (`pkgs.mkDotFieldWallpaper`).
