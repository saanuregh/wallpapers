import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { REPO_ROOT, listWallpapers, runCli, selectForMode } from "../wallpapers.ts";

describe("tools/wallpapers.ts CLI", () => {
  test("discovers every wallpaper manifest with expected frame-rust and still engines", () => {
    const items = listWallpapers(REPO_ROOT);
    expect(items.map((w) => w.name)).toEqual([
      "dot-field",
      "dot-field-kitty",
      "dot-field-oled",
      "dot-field-orca",
    ]);
    expect(items.map((w) => w.frame.type)).toEqual(["scene", "web", "scene", "web"]);
    expect(items.map((w) => w.still.engine)).toEqual(["script", "web", "script", "web"]);
  });

  test("builds deterministic frame-rust zips for all wallpapers", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wp-cli-frame-"));
    try {
      await runCli(["frame", "all", "-o", tmp]);
      for (const w of listWallpapers(REPO_ROOT)) {
        const zipPath = path.join(tmp, `${w.name}-frame.zip`);
        expect(fs.existsSync(zipPath)).toBe(true);
        const unzip = Bun.which("unzip");
        if (unzip) {
          expect(Bun.spawnSync([unzip, "-t", zipPath]).exitCode).toBe(0);
          const listing = Bun.spawnSync([unzip, "-Z1", zipPath]).stdout.toString();
          expect(listing).toContain("project.json");
          expect(listing).toContain("preview.gif");
          if (w.frame.type === "scene") {
            expect(listing).toContain("scene.json");
            expect(listing).toContain("shaders/dotfield.vert");
            expect(listing).toContain("shaders/dotfield.frag");
          } else {
            expect(listing).toContain("index.html");
            expect(listing).toContain("app.js");
          }
        }
      }
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  test("renders still for dot-field via CLI", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wp-cli-df-"));
    try {
      await runCli(["still", "dot-field", "--mode", "dark", "--size", "640x360", "-o", tmp]);
      expect(fs.existsSync(path.join(tmp, "dot-field-dark-640x360.png"))).toBe(true);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  test("release workflow builds frame-rust zips and stills with no video matrix", () => {
    const workflow = fs.readFileSync(path.join(REPO_ROOT, ".github/workflows/release.yml"), "utf8");
    const parsed = Bun.YAML.parse(workflow) as { jobs: Record<string, unknown> };
    expect(Object.keys(parsed.jobs)).toEqual(["build", "publish"]);
    expect(workflow).toContain("bun tools/wallpapers.ts frame all -o dist");
    expect(workflow).toContain(
      "bun tools/wallpapers.ts still all --mode all --size all --zip -o dist",
    );
  });

  test("picks only the wallpapers that have the requested mode", () => {
    const all = listWallpapers(REPO_ROOT);
    const names = (target: string, mode: string) =>
      selectForMode(all, target, mode).map((w) => w.name);
    expect(names("all", "light")).toEqual(["dot-field", "dot-field-kitty"]);
    expect(names("all", "all")).toEqual([
      "dot-field",
      "dot-field-kitty",
      "dot-field-oled",
      "dot-field-orca",
    ]);
    expect(() => names("dot-field-oled", "light")).toThrow(/unknown mode/i);
    expect(() => names("all", "sepia")).toThrow(/moon-pool/);
    expect(() => selectForMode([], "all", "dark")).toThrow(/no wallpapers found/i);
  });

  test("rejects unknown commands, wallpapers, and invalid CLI flags without creating outDir", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wp-cli-err-"));
    const unwanted = path.join(tmp, "should-not-exist");
    try {
      await expect(runCli(["bogus", "nope", "-o", unwanted])).rejects.toThrow(/unknown command/i);
      expect(fs.existsSync(unwanted)).toBe(false);
      await expect(runCli(["frame", "does-not-exist"])).rejects.toThrow(/unknown wallpaper/i);
      await expect(runCli(["still", "dot-field", "--size", "0x100"])).rejects.toThrow(/positive/i);
      await expect(runCli(["--help"])).resolves.toBeUndefined();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
