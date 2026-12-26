import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { REPO_ROOT, listWallpapers, runCli, selectForMode } from "../wallpapers.js";

describe("tools/wallpapers.js CLI", () => {
  test("discovers every wallpaper manifest", () => {
    const items = listWallpapers(REPO_ROOT);
    expect(items.map((w) => w.name)).toEqual([
      "dot-field",
      "dot-field-kitty",
      "dot-field-oled",
      "dot-field-orca",
    ]);
    expect(items.map((w) => w.engine)).toEqual(["script", "web", "script", "web"]);
  });

  test("builds deterministic Lively zips for all wallpapers", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wp-cli-lively-"));
    try {
      await runCli(["lively", "all", "-o", tmp]);
      for (const name of ["dot-field", "dot-field-kitty", "dot-field-oled", "dot-field-orca"]) {
        const zipPath = path.join(tmp, `${name}-lively.zip`);
        expect(fs.existsSync(zipPath)).toBe(true);
        const unzip = Bun.which("unzip");
        if (unzip) {
          expect(Bun.spawnSync([unzip, "-t", zipPath]).exitCode).toBe(0);
          const listing = Bun.spawnSync([unzip, "-Z1", zipPath]).stdout.toString();
          expect(listing).toContain("index.html");
          expect(listing).toContain("js/field.js");
          expect(listing).toContain("js/colour.js");
          expect(listing).toContain("LivelyInfo.json");
        }
      }
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  test("renders still and short video for dot-field via CLI", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wp-cli-df-"));
    try {
      await runCli(["still", "dot-field", "--mode", "dark", "--size", "640x360", "-o", tmp]);
      const stillPath = path.join(tmp, "dot-field-dark-640x360.png");
      expect(fs.existsSync(stillPath)).toBe(true);

      await runCli([
        "video",
        "dot-field",
        "--mode",
        "light",
        "--width",
        "640",
        "--height",
        "360",
        "--fps",
        "15",
        "--duration",
        "2",
        "-o",
        tmp,
      ]);
      expect(fs.existsSync(path.join(tmp, "dot-field-light-640x360-15fps.mp4"))).toBe(true);
      expect(fs.existsSync(path.join(tmp, "dot-field-light-640x360.png"))).toBe(true);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  test("the release records every mode of every wallpaper in every preset once", () => {
    const workflow = fs.readFileSync(path.join(REPO_ROOT, ".github/workflows/release.yml"), "utf8");
    const { preset, target } = Bun.YAML.parse(workflow).jobs.videos.strategy.matrix;
    const all = listWallpapers(REPO_ROOT);
    const recorded = target.flatMap(({ wallpaper, mode }) => {
      const { modes } = all.find((w) => w.name === wallpaper);
      return (mode === "all" ? modes : [mode]).map((each) => `${wallpaper} ${each}`);
    });
    expect(recorded.sort()).toEqual(
      all.flatMap((w) => w.modes.map((m) => `${w.name} ${m}`)).sort(),
    );
    for (const w of all) {
      expect(preset.toSorted()).toEqual(w.video.presets.map((p) => p.name).sort());
    }
  });

  test("picks only the wallpapers that have the requested mode", () => {
    const all = listWallpapers(REPO_ROOT);
    const names = (target, mode) => selectForMode(all, target, mode).map((w) => w.name);
    expect(names("all", "light")).toEqual(["dot-field", "dot-field-kitty"]);
    expect(names("all", "all")).toEqual([
      "dot-field",
      "dot-field-kitty",
      "dot-field-oled",
      "dot-field-orca",
    ]);
    expect(() => names("dot-field-oled", "light")).toThrow(/unknown mode/i);
    expect(() => names("all", "sepia")).toThrow(/unknown mode/i);
  });

  test("rejects unknown commands, wallpapers, presets, and invalid CLI flags without creating outDir", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wp-cli-err-"));
    const unwanted = path.join(tmp, "should-not-exist");
    try {
      await expect(runCli(["bogus", "nope", "-o", unwanted])).rejects.toThrow(/unknown command/i);
      expect(fs.existsSync(unwanted)).toBe(false);
      await expect(runCli(["lively", "does-not-exist"])).rejects.toThrow(/unknown wallpaper/i);
      await expect(runCli(["video", "dot-field", "--preset", "99k"])).rejects.toThrow(/preset/i);
      await expect(runCli(["video", "dot-field", "--width"])).rejects.toThrow(/missing value/i);
      await expect(runCli(["video", "dot-field", "--width", "0"])).rejects.toThrow(
        /positive integer/i,
      );
      await expect(runCli(["still", "dot-field", "--size", "0x100"])).rejects.toThrow(/positive/i);
      await expect(runCli(["--help"])).resolves.toBeUndefined();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
