"use strict";
// Opens the wallpaper in headless Chromium in its recording mode, where nothing moves until
// `wallpaper.step(seconds)` is called in the page, and drives it over the debugging protocol.
// Needs `chromium` on the PATH. Drawing is done in software, so it works without a GPU.
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const PAGE = "file://" + path.resolve(__dirname, "..", "index.html") + "?manual";
const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

// Resolves to { run, capture, close } once the page is `width` by `height` pixels and ready.
//   run(expression)   evaluates JavaScript in the page and returns its value
//   capture(options)  returns a screenshot as a Buffer; options are those of Page.captureScreenshot
//   close()           stops the browser and removes its temporary profile
async function openWallpaper({ width, height }) {
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), "kitty-wallpaper-browser-"));
  const port = 9300 + Math.floor(Math.random() * 500);
  const browser = spawn("chromium", [
    "--headless=new", "--no-sandbox", `--user-data-dir=${profileDir}`, "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader", "--hide-scrollbars", `--window-size=${width},${height}`,
    `--remote-debugging-port=${port}`, PAGE,
  ], { stdio: "ignore" });

  // The profile can only be removed once Chromium has stopped writing to it.
  const close = () => new Promise((resolve) => {
    browser.once("exit", () => {
      fs.rmSync(profileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      resolve();
    });
    browser.kill();
  });

  try {
    let target;
    for (let attempt = 0; attempt < 50 && !target; attempt++) {
      await sleep(200);
      try {
        const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
        target = targets.find((candidate) => candidate.type === "page");
      } catch (error) {
        if (attempt === 49) throw new Error("Chromium did not start", { cause: error });
      }
    }
    if (!target) throw new Error("Chromium opened no page");
    const socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve) => (socket.onopen = resolve));
    let lastId = 0;
    const waiting = new Map();
    socket.onmessage = (message) => {
      const reply = JSON.parse(message.data);
      if (waiting.has(reply.id)) {
        waiting.get(reply.id)(reply);
        waiting.delete(reply.id);
      }
    };
    const send = (method, params = {}) => new Promise((resolve) => {
      waiting.set(++lastId, resolve);
      socket.send(JSON.stringify({ id: lastId, method, params }));
    });
    const run = async (expression) => {
      const reply = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (reply.result.exceptionDetails) throw new Error("page error: " + JSON.stringify(reply.result.exceptionDetails));
      return reply.result.result.value;
    };
    const capture = async (options) => {
      await run("new Promise(requestAnimationFrame)");
      return Buffer.from((await send("Page.captureScreenshot", options)).result.data, "base64");
    };

    // The window size includes the browser's own frame, so the page size is set separately.
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    for (let attempt = 0; ; attempt++) {
      const size = await run("innerWidth + 'x' + innerHeight + (window.wallpaper ? '' : ' loading')");
      if (size === `${width}x${height}`) break;
      if (attempt === 50) throw new Error(`the page is ${size}, not ${width}x${height}`);
      await sleep(100);
    }
    // One more pause lets the page's own resize handler run before the scene is set up.
    await sleep(300);
    return { run, capture, close };
  } catch (error) {
    await close();
    throw error;
  }
}

module.exports = { openWallpaper };
