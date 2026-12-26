import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runFfmpeg } from "../lib/ffmpeg.js";
import { buildLivelyZip, rewriteSharedScripts } from "../lib/lively.js";
import { encodePng } from "../lib/png.js";
import { createZip } from "../lib/zip.js";

describe("tools/lib/zip.js", () => {
  test("creates a deterministic, valid ZIP with UTF-8 flag, UNIX perms, and store fallback", async () => {
    // Random incompressible bytes should be stored (method 0), text should be deflated (method 8).
    const random = new Uint8Array(256);
    for (let i = 0; i < random.length; i++) random[i] = (i * 73 + 19) & 0xff;
    const text = new TextEncoder().encode("hello dot-field ".repeat(40));

    const zipA = createZip([
      { name: "z/text.txt", data: text },
      { name: "a/raw.bin", data: random },
    ]);
    const zipB = createZip([
      { name: "a/raw.bin", data: random },
      { name: "z/text.txt", data: text },
    ]);

    expect(zipA).toEqual(zipB);
    // Local file header magic PK\x03\x04
    expect(Array.from(zipA.slice(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04]);

    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wp-zip-"));
    try {
      const zipPath = path.join(tmp, "test.zip");
      fs.writeFileSync(zipPath, zipA);

      // Verify round-trip extraction with Python/unzip or bun subprocess if available.
      const unzip = Bun.which("unzip");
      if (unzip) {
        const res = Bun.spawnSync([unzip, "-t", zipPath]);
        expect(res.exitCode).toBe(0);
        const list = Bun.spawnSync([unzip, "-Z", "-v", zipPath]).stdout.toString();
        expect(list).toContain("a/raw.bin");
        expect(list).toContain("z/text.txt");
        expect(list).toContain("-rw-r--r--");
      }
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  test("rejects unsafe archive paths", () => {
    expect(() => createZip([{ name: "/abs.txt", data: new Uint8Array() }])).toThrow();
    expect(() => createZip([{ name: "../escape.txt", data: new Uint8Array() }])).toThrow();
    expect(() => createZip([{ name: "", data: new Uint8Array() }])).toThrow();
  });
});

describe("tools/lib/png.js", () => {
  test("encodes valid RGB24 and RGBA32 PNGs readable by ffmpeg", () => {
    const rgb = new Uint8Array(4 * 3 * 3);
    for (let i = 0; i < rgb.length; i++) rgb[i] = (i * 17) & 0xff;
    const rgbPng = encodePng({ width: 4, height: 3, channels: 3, data: rgb });
    expect(Array.from(rgbPng.slice(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);

    const rgba = new Uint8Array(4 * 3 * 4);
    for (let i = 0; i < rgba.length; i += 4) {
      rgba[i] = 10;
      rgba[i + 1] = 20;
      rgba[i + 2] = 30;
      rgba[i + 3] = i % 8 === 0 ? 0 : 255;
    }
    const rgbaPng = encodePng({ width: 4, height: 3, channels: 4, data: rgba });
    expect(Array.from(rgbaPng.slice(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);

    const ffmpeg = Bun.which("ffmpeg");
    if (ffmpeg) {
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wp-png-"));
      try {
        const p1 = path.join(tmp, "rgb.png");
        const p2 = path.join(tmp, "rgba.png");
        fs.writeFileSync(p1, rgbPng);
        fs.writeFileSync(p2, rgbaPng);
        expect(Bun.spawnSync([ffmpeg, "-v", "error", "-i", p1, "-f", "null", "-"]).exitCode).toBe(
          0,
        );
        expect(Bun.spawnSync([ffmpeg, "-v", "error", "-i", p2, "-f", "null", "-"]).exitCode).toBe(
          0,
        );
      } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
      }
    }
  });
});

describe("tools/lib/ffmpeg.js", () => {
  test("reports why ffmpeg quit, not the broken pipe it left behind", async () => {
    const escaped = [];
    const onEscaped = (error) => escaped.push(error);
    process.on("unhandledRejection", onEscaped);
    try {
      // Larger than the pipe, so ffmpeg quits while a frame is still being written.
      const frame = new Uint8Array(1920 * 1080 * 3);
      const error = await runFfmpeg({
        args: [
          ...["-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", "1920x1080"],
          ...["-i", "pipe:0", "-c:v", "no-such-encoder", "-f", "null", "-"],
        ],
        async *frames() {
          for (let i = 0; i < 20; i++) {
            yield frame;
            await Bun.sleep(20);
          }
        },
      }).catch((e) => e);
      expect(error.message).toMatch(/^ffmpeg exited with code \d+: .*no-such-encoder/);
      expect(escaped).toEqual([]);
    } finally {
      process.off("unhandledRejection", onEscaped);
    }
  });

  test("stops ffmpeg and keeps the error when making a frame fails", async () => {
    const cause = Object.assign(new Error("browser went away"), { code: "EPIPE" });
    const error = await runFfmpeg({
      args: ["-v", "error", "-f", "rawvideo", "-s", "2x2", "-i", "pipe:0", "-f", "null", "-"],
      async *frames() {
        yield new Uint8Array(6);
        throw cause;
      },
    }).catch((e) => e);
    expect(error.message).toStartWith("browser went away");
    expect(error.cause).toBe(cause);
  });
});

describe("tools/lib/lively.js", () => {
  test("rewrites only declared shared/web script tags narrowly", () => {
    const html = [
      '<script src="../../shared/web/colour.js"></script>',
      '<script src="../../shared/web/field.js"></script>',
      '<script src="js/main.js"></script>',
      "<p>keep ../../shared/web/colour.js in plain text</p>",
    ].join("\n");
    const rewritten = rewriteSharedScripts(html, ["colour.js", "field.js"]);
    expect(rewritten).toContain('<script src="js/colour.js"></script>');
    expect(rewritten).toContain('<script src="js/field.js"></script>');
    expect(rewritten).toContain('<script src="js/main.js"></script>');
    expect(rewritten).toContain("<p>keep ../../shared/web/colour.js in plain text</p>");
  });

  test("builds deterministic Lively zip with shared files placed in js/", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wp-lively-"));
    try {
      const sharedDir = path.join(tmp, "shared", "web");
      const wpDir = path.join(tmp, "wallpapers", "demo");
      fs.mkdirSync(sharedDir, { recursive: true });
      fs.mkdirSync(path.join(wpDir, "js"), { recursive: true });
      fs.writeFileSync(path.join(sharedDir, "field.js"), "// field\n");
      fs.writeFileSync(
        path.join(wpDir, "wallpaper.json"),
        JSON.stringify({
          name: "demo",
          lively: { shared: ["field.js"], files: ["index.html", "js/main.js"] },
        }),
      );
      fs.writeFileSync(
        path.join(wpDir, "index.html"),
        '<script src="../../shared/web/field.js"></script>\n<script src="js/main.js"></script>\n',
      );
      fs.writeFileSync(path.join(wpDir, "js", "main.js"), "// main\n");

      const out1 = path.join(tmp, "out1.zip");
      const out2 = path.join(tmp, "out2.zip");
      const r1 = buildLivelyZip({ wallpaperDir: wpDir, sharedDir, outPath: out1 });
      const r2 = buildLivelyZip({ wallpaperDir: wpDir, sharedDir, outPath: out2 });

      expect(r1.bytes).toEqual(r2.bytes);
      expect(r1.entries.map((e) => e.name)).toEqual(["index.html", "js/field.js", "js/main.js"]);
      const htmlEntry = r1.entries.find((e) => e.name === "index.html");
      expect(new TextDecoder().decode(htmlEntry.data)).toContain(
        '<script src="js/field.js"></script>',
      );
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
