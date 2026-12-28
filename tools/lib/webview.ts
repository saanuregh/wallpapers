// Isolates Bun's experimental Bun.WebView API behind a small typed helper so platform backend
// options and future Bun updates stay in one place.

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

export function resolveChromePath(): string | null {
  if (process.env.BUN_CHROME_PATH) return process.env.BUN_CHROME_PATH;
  for (const name of ["chromium", "chromium-browser", "google-chrome", "google-chrome-stable"]) {
    const found = Bun.which(name);
    if (found) return found;
  }
  return null;
}

function buildBackend(
  extraArgs: string[] = [],
  { requireChrome = false }: { requireChrome?: boolean } = {},
): Bun.WebViewBackend | undefined {
  const chrome = resolveChromePath();
  if (process.platform === "darwin" && !process.env.BUN_CHROME_PATH && !requireChrome) {
    return undefined; // Use native macOS WKWebView
  }
  if (!chrome) {
    if (process.platform === "linux" || requireChrome) {
      throw new Error(
        "No Chromium/Chrome binary found. Install chromium/chrome or set BUN_CHROME_PATH (under Nix: nix develop .#render).",
      );
    }
    return undefined;
  }
  const baseFlags = process.platform === "linux" ? LINUX_CHROME_FLAGS : EXTRA_CHROME_FLAGS;
  return {
    type: "chrome",
    path: chrome,
    argv: [...baseFlags, ...extraArgs],
  };
}

async function toUint8Array(value: Uint8Array | Blob | ArrayBuffer): Promise<Uint8Array> {
  if (value instanceof Uint8Array) return value;
  if (value instanceof Blob) return new Uint8Array(await value.arrayBuffer());
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  throw new TypeError("Unexpected screenshot return type from Bun.WebView");
}

export interface OpenViewOptions {
  width: number;
  height: number;
  url?: string;
  extraArgs?: string[];
  requireChrome?: boolean;
}

export interface ScreenshotOptions {
  format?: string;
  quality?: number;
  clip?: Record<string, number>;
}

export interface WebViewHandle {
  view: Bun.WebViewInstance;
  navigate(nextUrl: string): Promise<void>;
  evaluate<T = unknown>(expression: string): Promise<T>;
  resize(nextWidth: number, nextHeight: number): Promise<void>;
  cdp<T = unknown>(method: string, params?: Record<string, unknown>): Promise<T>;
  screenshot(options?: ScreenshotOptions): Promise<Uint8Array>;
  close(): void;
}

export async function openView({
  width,
  height,
  url,
  extraArgs = [],
  requireChrome = false,
}: OpenViewOptions): Promise<WebViewHandle> {
  const backend = buildBackend(extraArgs, { requireChrome });
  const options: Bun.WebViewOptions = backend ? { width, height, backend } : { width, height };

  const view = new Bun.WebView(options);
  let closed = false;

  const close = (): void => {
    if (closed) return;
    closed = true;
    try {
      view.close();
    } catch {
      // Ignore double-close errors during teardown
    }
  };

  const resize = async (nextWidth: number, nextHeight: number): Promise<void> => {
    await view.resize(nextWidth, nextHeight);
    await view.evaluate('window.dispatchEvent(new Event("resize"))');
  };

  try {
    if (url) {
      await view.navigate(url);
      await resize(width, height);
    }
  } catch (error) {
    close();
    throw error;
  }

  return {
    view,
    navigate: (nextUrl) => view.navigate(nextUrl),
    evaluate: <T = unknown>(expression: string) => view.evaluate<T>(expression),
    resize,
    cdp: <T = unknown>(method: string, params?: Record<string, unknown>) =>
      view.cdp<T>(method, params),
    async screenshot({ format = "png", quality, clip }: ScreenshotOptions = {}) {
      if (clip) {
        const params: Record<string, unknown> = { format, clip };
        if (quality !== undefined) params.quality = quality;
        const { data } = await view.cdp<{ data: string }>("Page.captureScreenshot", params);
        return Buffer.from(data, "base64");
      }
      const opts: { format?: string; quality?: number } = { format };
      if (quality !== undefined) opts.quality = quality;
      return toUint8Array(await view.screenshot(opts));
    },
    close,
  };
}

export function closeAllViews(): void {
  if (typeof Bun.WebView?.closeAll === "function") {
    Bun.WebView.closeAll();
  }
}
