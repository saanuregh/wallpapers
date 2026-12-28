import type { FieldColours, RgbChannels } from "../../../shared/web/types.ts";

export type Vec2 = [number, number];
export type Vec3 = [number, number, number];
export type Rgba4 = [number, number, number, number];

export type WaterKind = "open" | "dark" | "sunlitSand" | "moonlitSand";

export interface SceneConfig {
  name: string;
  water: WaterKind;
  ground: string;
  hueA: string;
  hueB: string;
  deep: string;
  foam: string;
  froth: string;
  spray: string;
  moon: string | null;
  star: string;
  wakeA: string;
  wakeB: string;
  body: string;
  flipper: string;
  white: string;
  saddle: string;
  rim: string;
  sideLight: number;
  fin: string;
  outline: string;
  shadow: string;
  shadowStrength: number;
}

export interface SeaColours extends FieldColours {
  moon: RgbChannels | null;
  deep: RgbChannels;
  foam: RgbChannels;
  froth: RgbChannels;
  wakeA: RgbChannels;
  wakeB: RgbChannels;
  star: RgbChannels;
}

export interface PathPoint {
  time: number;
  x: number;
  y: number;
}

export type HeightStep = [time: number, z: number];

export interface SwimPace {
  speed: number;
  turning: number;
}

export interface SwimPath {
  length: number;
  at(time: number): Vec3;
  distance(time: number): number;
  along(wanted: number): Vec3;
  pace(time: number): SwimPace;
}

export interface SpineFrame {
  forward: Vec3;
  right: Vec3;
  up: Vec3;
}

export interface SpineResult {
  points: Vec3[];
  frames: SpineFrame[];
}

export interface OrcaRoll {
  time: number;
  seconds: number;
  turns: number;
}

export interface OrcaSpec {
  size: number;
  calf: boolean;
  path: SwimPath;
  rolls: OrcaRoll[];
  slaps: number[];
  breaths: number[];
}

export interface OrcaPose extends SpineResult {
  orca: OrcaSpec;
  scull: number;
  quick: number;
  turning: number;
}

export interface Splash {
  time: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
  strength: number;
  long: number;
  wide: number;
}

export interface SurfaceMesh {
  rows: number;
  cols: number;
  corners: Uint16Array;
  place: Float64Array;
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  nx: Float32Array;
  ny: Float32Array;
  nz: Float32Array;
  u: Float32Array;
  v: Float32Array;
}

export type PaintFn = (
  ink: Rgba4,
  depth: number,
  nx: number,
  ny: number,
  nz: number,
  u: number,
  v: number,
) => void;

export interface Rasterizer {
  resize(newCols: number, newRows: number, unit: number): void;
  clear(): void;
  fill(mesh: SurfaceMesh, who: number, paint: PaintFn): void;
  show(ctx: CanvasRenderingContext2D, outline: RgbChannels | null): void;
  scale(): number;
}

export interface ViewTransform {
  x: number;
  y: number;
  unit: number;
  turn(worldX: number, worldY: number): Vec2;
  place(worldX: number, worldY: number): Vec2;
}

export type SkinFn = (u: number, v: number) => number;
export type OrcaPart = [mesh: SurfaceMesh, skinOf: SkinFn];

export interface OrcaModel {
  orca: OrcaSpec;
  parts: OrcaPart[];
  pivot: Vec3;
}

export interface OrcaSettings {
  [key: string]: string | number | boolean;
  scene: number;
  dotGrid: number;
  speed: number;
  audioReactive: boolean;
}
