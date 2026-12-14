// Isolates Bun's experimental Bun.WebView API behind a small helper so platform backend options
// and future Bun updates stay in one place.

const LINUX_CHROME_FLAGS = [
  "--no-sandbox",
  "--disable-dev-shm-usage",
  "--force-device-scale-factor=1",
  "--use-gl=angle",
  "--use-angle=swiftshader",
  "--enable-unsafe-swiftshader",
  "--hide-scrollbars",
];

const EXTRA_CHROME_FLAGS = ["--force-device-scale-factor=1"];

export function resolveChromePath() {
  if (process.env.BUN_CHROME_PATH) return process.env.BUN_CHROME_PATH;
  for (const name of ["chromium", "chromium-browser", "google-chrome", "google-chrome-stable"]) {
    const found = Bun.which(name);
    if (found) return found;
  }
  return null;
}

function buildBackend(extraArgs = [], { requireChrome = false } = {}) {
  const chrome = resolveChromePath();
  if (process.platform === "darwin" && !process.env.BUN_CHROME_PATH && !requireChrome) {
    return undefined; // Use native macOS WKWebView
  }
  if (process.platform === "linux" || requireChrome) {
    if (!chrome) {
      throw new Error(
        "No Chromium/Chrome binary found. Install chromium/chrome or set BUN_CHROME_PATH (under Nix: nix develop .#render).",
      );
    }
    const baseFlags = process.platform === "linux" ? LINUX_CHROME_FLAGS : EXTRA_CHROME_FLAGS;
    return {
      type: "chrome",
      path: chrome,
      argv: [...baseFlags, ...extraArgs],
    };
  }
  if (chrome) {
    return { type: "chrome", path: chrome, argv: [...EXTRA_CHROME_FLAGS, ...extraArgs] };
  }
  return undefined;
}

async function toUint8Array(value) {
  if (value instanceof Uint8Array) return value;
  if (value instanceof Blob) return new Uint8Array(await value.arrayBuffer());
  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  throw new TypeError("Unexpected screenshot return type from Bun.WebView");
}

export async function openView({ width, height, url, extraArgs = [], requireChrome = false }) {
  const backend = buildBackend(extraArgs, { requireChrome });
  const options = { width, height };
  if (backend) options.backend = backend;

  const view = new Bun.WebView(options);
  let closed = false;

  const close = () => {
    if (closed) return;
    closed = true;
    try {
      view.close();
    } catch {
      // Ignore double-close errors during teardown
    }
  };

  const resize = async (nextWidth, nextHeight) => {
    await view.resize(nextWidth, nextHeight);
    await view.evaluate('window.dispatchEvent(new Event("resize"))');
  };

  try {
    if (url) {
      await view.navigate(url);
      // Explicit resize after initial navigation sets exact CSS viewport dimensions on Chrome;
      // dispatch resize synchronously so page listeners update canvas dimensions immediately.
      await resize(width, height);
    }
  } catch (error) {
    close();
    throw error;
  }

  return {
    view,
    navigate: (nextUrl) => view.navigate(nextUrl),
    evaluate: (expression) => view.evaluate(expression),
    resize,
    cdp: (method, params) => view.cdp(method, params),
    async screenshot({ format = "png", quality, clip } = {}) {
      if (clip) {
        const params = { format, clip };
        if (quality !== undefined) params.quality = quality;
        const { data } = await view.cdp("Page.captureScreenshot", params);
        return Buffer.from(data, "base64");
      }
      const opts = { format };
      if (quality !== undefined) opts.quality = quality;
      return toUint8Array(await view.screenshot(opts));
    },
    close,
  };
}

export function closeAllViews() {
  if (typeof Bun.WebView?.closeAll === "function") {
    Bun.WebView.closeAll();
  }
}
