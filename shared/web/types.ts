export type RgbChannels = [number, number, number];

export interface FieldLayout {
  cols: number;
  rows: number;
  cell: number;
  dot: number;
}

export interface FieldClock {
  time: number;
  period: number;
  shimmer: number;
  shimmerSeconds: number;
}

export interface FieldColours {
  ground: RgbChannels;
  hueA: RgbChannels;
  hueB: RgbChannels;
  star?: RgbChannels;
  ribbon?: RgbChannels;
  ribbonB?: RgbChannels;
  ribbonStrength?: number;
  kittyDotFill?: number;
  audioLevel?: number;
}

export interface BackgroundProgram {
  shader: string;
  uniforms: string[];
}

export interface FieldRenderOptions {
  gridOnly?: boolean;
  simulateOnly?: boolean;
  setUniforms?: (
    gl: WebGLRenderingContext,
    uniforms: Record<string, WebGLUniformLocation | null>,
  ) => void;
}

export interface GridExport {
  cols: number;
  rows: number;
  cell: number;
  dotSize: number;
  kittyDotSize: number;
  ground: [number, number, number];
  cells: Uint8Array;
}

export interface WallpaperPropertyEntry {
  value: unknown;
  type?: string;
}

export type WallpaperPropertyMap = Record<string, WallpaperPropertyEntry | undefined>;

export interface WallpaperGeneralProperties {
  fps?: number;
  language?: string;
}

export interface WallpaperPropertyListener {
  applyUserProperties?(properties: WallpaperPropertyMap): void;
  applyGeneralProperties?(properties: WallpaperGeneralProperties): void;
  setPaused?(isPaused: boolean): void;
}

export interface ManualWallpaperBridge {
  step(dt: number, options?: FieldRenderOptions): void;
  readGrid?(): GridExport;
  loopBackground?(seconds: number): void;
  world?: unknown;
  brain?: unknown;
  snapshot?(): unknown;
  checkLoop?(start: unknown, end: unknown): unknown;
}

declare global {
  interface Window {
    wallpaperPropertyListener?: WallpaperPropertyListener;
    wallpaperRegisterAudioListener?: (callback: (audioArray: number[]) => void) => void;
    wallpaper?: ManualWallpaperBridge;
  }
}
