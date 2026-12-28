import type { FieldColours, FieldLayout } from "../../../shared/web/types.ts";

export type BodyPatch = [number, number, number, number, string];
export type HeadPatch = [number, number, number, number, string];

export interface CoatPatches {
  body: BodyPatch[];
  head: HeadPatch[];
  haunch: string | null;
}

export interface CoatShape {
  tailWidth: number;
  tailLength: number;
  bushyTail: boolean;
  earHeight: number;
  foldedEars: boolean;
  earTufts: boolean;
  cheekFluff: number;
  bodyWidth: number;
}

export interface CoatColours {
  body: string;
  far: string;
  belly: string;
  marking: string;
  stripes: boolean;
  line: string;
  eye: string;
  ear: string;
  tail: string;
  tailTip: string;
  sock: string;
  sockFar: string;
  muzzle: string;
  point: string | null;
  pointFar: string | null;
  patches: CoatPatches | null;
  whisker: string;
}

export type AccessoryKind = "none" | "wings" | "hat";

export interface KittyColours extends CoatColours {
  shape: CoatShape;
  ground: string;
  outline: string;
  shadow: string;
  ink: string;
  spark: string;
  bell: string;
  magic: boolean;
  star: string;
  firefly: string;
  moon: string | null;
  sun: string | null;
  aurora: string;
  accessory: AccessoryKind;
  wing: string;
  wingFar: string;
  wingVein: string;
  hat: string;
  accent: string;
  yarn: { fill: string; strand: string };
  butterfly: string;
}

export interface SceneColours {
  field: FieldColours;
  kitty: KittyColours;
}

export interface KittyLayout extends FieldLayout {
  unit: number;
  floorRow: number;
}

export interface Pose {
  hipX: number;
  hipY: number;
  shoulderX: number;
  shoulderY: number;
  bodyRadius: number;
  headX: number;
  headY: number;
  tilt: number;
  frontNearX: number;
  frontNearY: number;
  frontFarX: number;
  frontFarY: number;
  hindNearX: number;
  hindNearY: number;
  hindFarX: number;
  hindFarY: number;
  haunch: number;
  tailAngle: number;
  tailBend: number;
  tailWag: number;
  eye: number;
  happy: number;
  ear: number;
  pitch: number;
  pupil: number;
}

export type PoseName = "stand" | "sit" | "lie" | "crouch" | "bow" | "air";

export type TrailPoint = [number, number, number];

export interface Ball {
  active: boolean;
  thrown: boolean;
  held: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  trail: TrailPoint[];
}

export interface Butterfly {
  active: boolean;
  x: number;
  y: number;
  direction: number;
  age: number;
  lift: number;
  seed: number;
  wait: number;
}

export type SymbolKind = "heart" | "sleep" | "alert" | "spark";

export interface FloatingSymbol {
  kind: SymbolKind;
  x: number;
  y: number;
  drift: number;
  age: number;
}

export interface Cursor {
  x: number;
  y: number;
  idle: number;
  speed: number;
}

export type TargetKind = "ball" | "cursor" | "fly";

export type CatStateName =
  | "sit"
  | "home"
  | "notice"
  | "walk"
  | "twirl"
  | "groom"
  | "stretch"
  | "nap"
  | "pet"
  | "hop"
  | "chase"
  | "crouch"
  | "pounce"
  | "land"
  | "approach"
  | "bat"
  | "hug";

export interface StatePlan {
  dwell?: number;
  kind?: TargetKind;
  hits?: number;
  limit?: number;
  tries?: number;
  bats?: number;
  batLimit?: number;
  crouchFor?: number;
  struck?: boolean;
  hugFor?: number;
  nextSymbol?: number;
  announced?: boolean;
  goal?: number;
  spins?: number;
  duration?: number;
  resting?: boolean;
  away?: number;
  height?: number;
  joy?: boolean;
  launched?: boolean;
}

export interface CatEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  turn: number;
  state: CatStateName;
  stateTime: number;
  plan: StatePlan;
  energy: number;
  pose: Pose;
  look: { x: number; y: number };
  phase: number;
  blinkIn: number;
  blink: number;
  joy: number;
  sparkleIn: number;
  readyAt: Record<string, number>;
  held: boolean;
}

export interface WorldOptions {
  yarnBall: boolean;
  butterflies: boolean;
  catchChance: number;
  sparkles: boolean;
}

export interface HomingTarget {
  x: number;
  facing: number;
  ballX?: number;
}

export interface World {
  width: number;
  height: number;
  time: number;
  cat: CatEntity;
  cursor: Cursor;
  ball: Ball;
  ballDropIn: number;
  fly: Butterfly;
  symbols: FloatingSymbol[];
  options: WorldOptions;
  homing: HomingTarget | null;
}

export interface LookTarget {
  x: number;
  y: number;
}

export interface StateStepResult {
  pose: Pose;
  rate?: number;
  look: LookTarget | null;
  forward?: boolean;
}

export type StateHandler = (world: World, cat: CatEntity, dt: number) => StateStepResult;

export interface LoopSnapshot {
  state: CatStateName;
  catX: number;
  catY: number;
  facing: number;
  blinking: boolean;
  ballX: number;
  ballY: number;
}

export interface LoopCheckResult {
  ok: boolean;
  ballGap: number;
  kittyGap: number;
  facingMatch: boolean;
  startBlinking: boolean;
  endBlinking: boolean;
}
