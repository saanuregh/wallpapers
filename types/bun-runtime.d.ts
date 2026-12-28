// Minimal ambient declarations for Bun 1.5 and Node built-ins used by tools/ and renderers,
// keeping the repository dependency-free and offline-checkable under Nix.

interface ImportMeta {
  readonly dir: string;
  readonly main: boolean;
}

declare const process: {
  readonly argv: string[];
  readonly env: Record<string, string | undefined>;
  readonly platform: string;
  exit(code?: number): never;
  on(event: string, listener: (...args: unknown[]) => void): void;
  off(event: string, listener: (...args: unknown[]) => void): void;
};

declare const Buffer: {
  from(input: string, encoding: "base64" | "utf8"): Uint8Array;
};

declare namespace Bun {
  const version: string;

  function which(bin: string): string | null;
  function sleep(ms: number): Promise<void>;
  function deflateSync(data: Uint8Array): Uint8Array;
  function color(input: string, format: "{rgb}"): { r: number; g: number; b: number } | null;

  class CryptoHasher {
    constructor(algorithm: "sha256" | "sha512" | "sha1" | "md5");
    update(data: string | Uint8Array): this;
    digest(encoding: "hex" | "base64"): string;
    digest(): Uint8Array;
  }

  interface HashFn {
    (data: Uint8Array | string): number | bigint;
    crc32(data: Uint8Array): number;
  }
  const hash: HashFn;

  interface BunFile extends Blob {
    readonly type: string;
  }
  function file(path: string): BunFile;

  interface Server {
    readonly port: number;
    stop(closeActiveConnections?: boolean): void;
  }
  function serve(options: {
    hostname?: string;
    port?: number;
    fetch(req: Request): Response | Promise<Response>;
  }): Server;

  interface SpawnSyncResult {
    readonly exitCode: number;
    readonly stdout: Uint8Array & { toString(): string };
    readonly stderr: Uint8Array & { toString(): string };
  }
  function spawnSync(
    cmd: string[],
    options?: {
      cwd?: string;
      stdout?: "inherit" | "pipe" | "ignore";
      stderr?: "inherit" | "pipe" | "ignore";
      maxBuffer?: number;
    },
  ): SpawnSyncResult;

  interface BuildArtifact {
    readonly path: string;
    text(): Promise<string>;
    arrayBuffer(): Promise<ArrayBuffer>;
  }
  interface BuildOutput {
    readonly success: boolean;
    readonly outputs: BuildArtifact[];
    readonly logs: Array<{ message: string; level?: string }>;
  }
  function build(options: {
    entrypoints: string[];
    target?: "browser" | "bun" | "node";
    format?: "esm" | "cjs" | "iife";
    minify?: boolean;
    sourcemap?: "none" | "inline" | "external";
  }): Promise<BuildOutput>;

  namespace YAML {
    function parse(text: string): unknown;
  }

  interface WebViewBackend {
    type: "chrome";
    path: string;
    argv?: string[];
  }
  interface WebViewOptions {
    width: number;
    height: number;
    backend?: WebViewBackend;
  }
  interface WebViewInstance {
    navigate(url: string): Promise<void>;
    resize(width: number, height: number): Promise<void>;
    evaluate<T = unknown>(expression: string): Promise<T>;
    cdp<T = unknown>(method: string, params?: Record<string, unknown>): Promise<T>;
    screenshot(options?: {
      format?: string;
      quality?: number;
    }): Promise<Uint8Array | Blob | ArrayBuffer>;
    close(): void;
  }
  interface WebViewConstructor {
    new (options: WebViewOptions): WebViewInstance;
    closeAll?(): void;
  }
  const WebView: WebViewConstructor;
}

declare module "bun:test" {
  interface Matcher<T> {
    toBe(expected: unknown): void;
    toEqual(expected: unknown): void;
    toStrictEqual(expected: unknown): void;
    toBeCloseTo(expected: number, precision?: number): void;
    toBeLessThan(expected: number): void;
    toBeLessThanOrEqual(expected: number): void;
    toBeGreaterThan(expected: number): void;
    toBeGreaterThanOrEqual(expected: number): void;
    toBeDefined(): void;
    toBeUndefined(): void;
    toBeNull(): void;
    toBeTruthy(): void;
    toBeFalsy(): void;
    toContain(expected: unknown): void;
    toMatch(expected: string | RegExp): void;
    toStartWith(expected: string): void;
    toThrow(expected?: string | RegExp): void;
    readonly not: Matcher<T>;
    readonly resolves: Matcher<Awaited<T>>;
    readonly rejects: Matcher<unknown>;
  }
  export function describe(label: string, fn: () => void): void;
  export interface TestFn {
    (label: string, fn: () => void | Promise<void>, timeout?: number): void;
    skipIf(
      condition: boolean,
    ): (label: string, fn: () => void | Promise<void>, timeout?: number) => void;
  }
  export const test: TestFn;
  export function expect<T>(actual: T): Matcher<T>;
}

declare module "node:fs" {
  export interface Dirent {
    readonly name: string;
    isDirectory(): boolean;
    isFile(): boolean;
  }
  export interface Stats {
    isDirectory(): boolean;
    isFile(): boolean;
  }
  export function existsSync(p: string): boolean;
  export function readFileSync(p: string): Uint8Array;
  export function readFileSync(p: string, encoding: "utf8"): string;
  export function writeFileSync(p: string, data: string | Uint8Array): void;
  export function appendFileSync(p: string, data: string): void;
  export function copyFileSync(src: string, dest: string): void;
  export function cpSync(src: string, dest: string, options?: { recursive?: boolean }): void;
  export function mkdirSync(p: string, options?: { recursive?: boolean }): void;
  export function mkdtempSync(prefix: string): string;
  export function rmSync(p: string, options?: { recursive?: boolean; force?: boolean }): void;
  export function readdirSync(p: string, options: { withFileTypes: true }): Dirent[];
  export function readdirSync(p: string): string[];
  export function statSync(p: string, options: { throwIfNoEntry: false }): Stats | undefined;
  export function statSync(p: string): Stats;
  const fsDefault: {
    existsSync: typeof existsSync;
    readFileSync: typeof readFileSync;
    writeFileSync: typeof writeFileSync;
    appendFileSync: typeof appendFileSync;
    copyFileSync: typeof copyFileSync;
    cpSync: typeof cpSync;
    mkdirSync: typeof mkdirSync;
    mkdtempSync: typeof mkdtempSync;
    rmSync: typeof rmSync;
    readdirSync: typeof readdirSync;
    statSync: typeof statSync;
  };
  export default fsDefault;
}

declare module "node:os" {
  export function tmpdir(): string;
  const osDefault: { tmpdir: typeof tmpdir };
  export default osDefault;
}

declare module "node:path" {
  export const sep: string;
  export function join(...paths: string[]): string;
  export function resolve(...paths: string[]): string;
  export function relative(from: string, to: string): string;
  export function dirname(p: string): string;
  export function basename(p: string, ext?: string): string;
  const pathDefault: {
    readonly sep: string;
    join: typeof join;
    resolve: typeof resolve;
    relative: typeof relative;
    dirname: typeof dirname;
    basename: typeof basename;
  };
  export default pathDefault;
}

declare module "node:zlib" {
  export function deflateSync(data: Uint8Array): Uint8Array;
  export function inflateSync(data: Uint8Array): Uint8Array;
}
