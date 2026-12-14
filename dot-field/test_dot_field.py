"""Fast unit tests for dot-field's dithering, seam periodicity, and frame rendering."""

import unittest

import make_wallpaper as mw
import numpy as np

DARK = {
    "ground": "#18181f",
    "border": "#353545",
    "hues": ["#6898d4", "#9478d0"],
}


class DotFieldTests(unittest.TestCase):
    def test_bayer_thresholds_cover_unit_interval(self):
        matrix = mw.bayer(8)
        self.assertEqual(matrix.shape, (8, 8))
        self.assertGreater(float(matrix.min()), 0.0)
        self.assertLess(float(matrix.max()), 1.0)
        self.assertEqual(len(np.unique(matrix)), 64)

    def test_loop_is_seamless_and_respects_contrast_ceiling(self):
        field = mw.DotField(DARK)
        first = field.render(0)
        after_last = field.render(mw.LOOP_FRAMES)
        self.assertEqual(first.shape, (mw.HEIGHT, mw.WIDTH, 3))
        self.assertEqual(first.dtype, np.uint8)

        seam = float(
            np.abs(after_last.astype(np.float32) - first.astype(np.float32)).mean()
        )
        self.assertLess(seam, mw.SEAM_TOLERANCE)

        ground = mw.luminance(mw.colour(DARK["ground"]))
        contrast = abs(mw.luminance(first.astype(np.float32)) - ground)
        ceiling = abs(mw.luminance(mw.colour(DARK["border"])) - ground)
        self.assertLess(contrast, ceiling)

    def test_cli_accepts_presets_flags_and_json(self):
        out_dir, light = mw.parse_args(["out", "--preset", "light"])
        self.assertEqual(str(out_dir), "out")
        self.assertEqual(light, mw.PRESETS["light"])

        _, custom = mw.parse_args(
            [
                "out",
                "--ground",
                "#101014",
                "--border",
                "#303040",
                "--hues",
                "#4488cc",
                "#8866cc",
            ]
        )
        self.assertEqual(custom["ground"], "#101014")
        self.assertEqual(custom["hues"], ["#4488cc", "#8866cc"])

        _, from_json = mw.parse_args(
            [
                "out",
                '{"ground":"#18181f","border":"#353545","hues":["#6898d4","#9478d0"]}',
            ]
        )
        self.assertEqual(from_json, DARK)


if __name__ == "__main__":
    unittest.main()
