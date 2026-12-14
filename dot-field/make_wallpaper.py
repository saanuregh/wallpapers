"""Render the dithered dot-field wallpaper for one mode: a still PNG and a seamless video loop.

Usage:
  make_wallpaper.py OUTDIR [--preset dark|light]
  make_wallpaper.py OUTDIR --ground '#rrggbb' --border '#rrggbb' --hues '#rrggbb' '#rrggbb'
  make_wallpaper.py OUTDIR MODE-JSON

MODE-JSON holds the mode's colours as "#rrggbb": ground (the desktop), border (window borders) and
hues (the two dot colours, blended across the field).

A grid of small square dots shows wide, streaky clouds that slowly reshape in place. Each cloud's
density is a noise field, with fine detail and a fixed grain, turned into dots by 8x8 ordered
(Bayer) dithering, so denser clouds light more dots and slightly brighter ones. The field fades a
little towards the bottom edge. Writes OUTDIR/still.png (the calmest frame) and OUTDIR/loop.mp4
(LOOP_FRAMES frames at FPS).

The noise is a sum of Fourier waves, and each wave's phase turns a whole number of times per loop,
so frame LOOP_FRAMES equals frame 0 and the loop has no seam. The build fails when the seam shows,
when the still stands out from the desktop more than window borders do, or when the video's
length is wrong.
"""

import argparse
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image

PRESETS = {
    "dark": {
        "ground": "#18181f",
        "border": "#353545",
        "hues": ["#6898d4", "#9478d0"],
    },
    "light": {
        "ground": "#f0eff4",
        "border": "#c5c3d2",
        "hues": ["#3a6aa8", "#6a4ea8"],
    },
}

WIDTH, HEIGHT = 3840, 2160
CELL, DOT = 10, 6
COLS, ROWS = WIDTH // CELL, HEIGHT // CELL
FPS = 15
LOOP_FRAMES = 450

# (seed, size): size is the highest spatial frequency, in waves per screen, that a field keeps.
DENSITY_FIELD, DETAIL_FIELD, TINT_FIELD = (1, 7), (2, 45), (3, 3)
# Clouds are this many times wider than tall.
STRETCH = 2.2
# Wave amplitude falls as frequency ** -FALLOFF, so broad clouds carry finer ripples.
FALLOFF = 0.6
DETAIL_WEIGHT = 0.45
DENSITY_SPREAD = 0.36
DENSITY_CURVE = 1.5
# Standard deviation of the fixed per-cell grain added to the density.
GRAIN = 0.06
# Density scale at the top and bottom edges.
TOP_FADE, BOTTOM_FADE = 1.0, 0.85
TINT_SPREAD = 0.25
# How far a dot's colour moves from the ground towards its hue, at the sparsest and densest spots.
FAINTEST_DOT, BRIGHTEST_DOT = 0.7, 1.0

# Mean absolute difference, in 8-bit levels, allowed between frame LOOP_FRAMES and frame 0.
SEAM_TOLERANCE = 0.01


def colour(hex_colour):
    return np.array([int(hex_colour[i : i + 2], 16) for i in (1, 3, 5)], np.float32)


def luminance(rgb):
    return float(
        (rgb.reshape(-1, 3) @ np.array([0.2126, 0.7152, 0.0722], np.float32)).mean()
    )


def bayer(size):
    """The size x size ordered-dither thresholds, spread evenly over (0, 1)."""
    matrix = np.zeros((1, 1), int)
    while matrix.shape[0] < size:
        matrix = np.block(
            [[4 * matrix, 4 * matrix + 2], [4 * matrix + 3, 4 * matrix + 1]]
        )
    return (matrix + 0.5) / matrix.size


class NoiseField:
    """Smooth periodic noise over the cell grid, with unit standard deviation in every frame."""

    def __init__(self, seed, size):
        rng = np.random.default_rng(seed)
        ky, kx = np.meshgrid(
            np.fft.fftfreq(ROWS) * ROWS, np.fft.rfftfreq(COLS) * COLS, indexing="ij"
        )
        frequency = np.hypot(kx * STRETCH, ky)
        amplitude = (
            (frequency > 0)
            * np.maximum(frequency, 1) ** -FALLOFF
            * np.exp(-((frequency / size) ** 2))
        )
        self.spectrum = amplitude * np.exp(2j * np.pi * rng.random(amplitude.shape))
        self.turns = rng.integers(-1, 2, amplitude.shape)
        # Turning phases keeps each wave's amplitude, so the spread is the same in every frame.
        self.spread = np.fft.irfft2(self.spectrum, s=(ROWS, COLS)).std()

    def at(self, frame):
        phase = np.exp(2j * np.pi * self.turns * frame / LOOP_FRAMES)
        return np.fft.irfft2(self.spectrum * phase, s=(ROWS, COLS)) / self.spread


class DotField:
    def __init__(self, palette):
        self.ground = colour(palette["ground"])
        self.first_hue, self.second_hue = (colour(hue) for hue in palette["hues"])
        self.density_noise = NoiseField(*DENSITY_FIELD)
        self.detail_noise = NoiseField(*DETAIL_FIELD)
        self.tint_noise = NoiseField(*TINT_FIELD)
        rows, cols = np.mgrid[0:ROWS, 0:COLS]
        self.thresholds = bayer(8)[rows % 8, cols % 8]
        self.grain = np.random.default_rng(4).normal(0, GRAIN, (ROWS, COLS))
        self.fade = np.linspace(TOP_FADE, BOTTOM_FADE, ROWS)[:, None]

    def density(self, frame):
        noise = self.density_noise.at(frame) + DETAIL_WEIGHT * self.detail_noise.at(
            frame
        )
        clouds = np.clip(0.5 + DENSITY_SPREAD * noise, 0, 1) ** DENSITY_CURVE
        return np.clip(clouds * self.fade + self.grain, 0, 1)

    def render(self, frame, density=None):
        """The frame as an RGB uint8 image."""
        if density is None:
            density = self.density(frame)
        tint = np.clip(0.5 + TINT_SPREAD * self.tint_noise.at(frame), 0, 1)[..., None]
        hue = self.first_hue + (self.second_hue - self.first_hue) * tint
        strength = (FAINTEST_DOT + (BRIGHTEST_DOT - FAINTEST_DOT) * density)[..., None]
        dots = np.where(
            (density > self.thresholds)[..., None],
            self.ground + (hue - self.ground) * strength,
            self.ground,
        )
        image = np.empty((ROWS, CELL, COLS, CELL, 3), np.uint8)
        image[:] = (self.ground + 0.5).astype(np.uint8)
        image[:, :DOT, :, :DOT] = (dots + 0.5).astype(np.uint8)[:, None, :, None, :]
        return image.reshape(HEIGHT, WIDTH, 3)


def check_video(path):
    probe = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-count_frames",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=nb_read_frames:format=duration",
            "-of",
            "json",
            str(path),
        ],
        check=True,
        capture_output=True,
        text=True,
    )
    info = json.loads(probe.stdout)
    frames, seconds = (
        int(info["streams"][0]["nb_read_frames"]),
        float(info["format"]["duration"]),
    )
    print(f"video: {frames} frames, {seconds:.3f} s")
    if frames != LOOP_FRAMES or abs(seconds - LOOP_FRAMES / FPS) > 1e-3:
        sys.exit(
            f"video has {frames} frames and {seconds} s; expected {LOOP_FRAMES} and {LOOP_FRAMES / FPS}"
        )


def parse_args(argv=None):
    parser = argparse.ArgumentParser(
        description="Render a 4K dithered dot-field still PNG and seamless 30 s MP4 loop."
    )
    parser.add_argument(
        "out_dir", type=Path, help="Directory to write still.png and loop.mp4 into"
    )
    parser.add_argument(
        "palette_json",
        nargs="?",
        help='Optional JSON object with "ground", "border", and two "hues" (#rrggbb)',
    )
    parser.add_argument(
        "--preset",
        choices=sorted(PRESETS),
        default="dark",
        help="Built-in colour preset (default: dark)",
    )
    parser.add_argument("--ground", help="Desktop background colour (#rrggbb)")
    parser.add_argument("--border", help="Border contrast ceiling colour (#rrggbb)")
    parser.add_argument(
        "--hues", nargs=2, metavar=("HUE1", "HUE2"), help="Two dot colours (#rrggbb)"
    )
    args = parser.parse_args(argv)

    if args.palette_json is not None:
        palette = json.loads(args.palette_json)
    else:
        palette = dict(PRESETS[args.preset])
        if args.ground is not None:
            palette["ground"] = args.ground
        if args.border is not None:
            palette["border"] = args.border
        if args.hues is not None:
            palette["hues"] = list(args.hues)

    return args.out_dir, palette


def main(argv=None):
    out_dir, palette = parse_args(argv)
    out_dir.mkdir(parents=True, exist_ok=True)
    field = DotField(palette)

    encoder = subprocess.Popen(
        [
            "ffmpeg",
            "-loglevel",
            "error",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "rgb24",
            "-s",
            f"{WIDTH}x{HEIGHT}",
            "-r",
            str(FPS),
            "-i",
            "-",
            "-c:v",
            "libx264",
            "-preset",
            "slow",
            "-crf",
            "18",
            "-tune",
            "animation",
            "-pix_fmt",
            "yuv420p",
            "-movflags",
            "+faststart",
            "-y",
            str(out_dir / "loop.mp4"),
        ],
        stdin=subprocess.PIPE,
    )
    calmest = (np.inf, None)
    for frame in range(LOOP_FRAMES):
        density = field.density(frame)
        total_density = density.sum()
        image = field.render(frame, density)
        encoder.stdin.write(image.tobytes())
        if total_density < calmest[0]:
            calmest = (total_density, image)
    encoder.stdin.close()
    if encoder.wait() != 0:
        sys.exit(f"ffmpeg failed with exit status {encoder.returncode}")

    after_last, first = field.render(LOOP_FRAMES), field.render(0)
    seam = float(
        np.abs(after_last.astype(np.float32) - first.astype(np.float32)).mean()
    )
    print(f"seam difference {seam:.4f}/255, tolerance {SEAM_TOLERANCE}/255")
    if seam >= SEAM_TOLERANCE:
        sys.exit(
            "the loop is not seamless: the frame after the last differs from the first"
        )

    still = calmest[1]
    ground = luminance(colour(palette["ground"]))
    contrast = abs(luminance(still.astype(np.float32)) - ground)
    limit = abs(luminance(colour(palette["border"])) - ground)
    print(
        f"still contrast with the desktop {contrast:.1f}/255, ceiling {limit:.1f}/255"
    )
    if contrast >= limit:
        sys.exit("the still stands out from the desktop more than window borders do")
    Image.fromarray(still).save(out_dir / "still.png", optimize=True)

    check_video(out_dir / "loop.mp4")


if __name__ == "__main__":
    main()
