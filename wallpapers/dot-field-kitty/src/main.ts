// Ties the page together: screen layout, frame-rust settings, pointer input and the drawing of
// one frame.
import { channels, isDark, mix } from "../../../shared/web/colour.ts";
import { createField } from "../../../shared/web/field.ts";
import { fitScreen, isManual, play } from "../../../shared/web/runner.ts";
import type { FieldRenderOptions } from "../../../shared/web/types.ts";
import * as Brain from "./brain.ts";
import { draw as drawCat } from "./cat.ts";
import * as Coats from "./coats.ts";
import { draw as drawMagic } from "./magic.ts";
import { drawBall, drawButterfly, drawSymbols } from "./toys.ts";
import type {
  AccessoryKind,
  CatStateName,
  KittyLayout,
  LoopCheckResult,
  LoopSnapshot,
  SceneColours,
  World,
} from "./types.ts";

// The layout is designed on a 4K screen: 216 rows of dots, 10 pixels apart.
const DESIGN_ROWS = 216;
const KITTY_DOTS_PER_UNIT = 2;
const CLOUD_RATE = 0.08;
const CLOUD_TIME_PERIOD = 256;
const BELL_COLOUR = "#FFD166";
// What the kitty wears, in the order of the "Kitty wears" setting.
const ACCESSORIES: AccessoryKind[] = ["none", "wings", "hat"];
// The stars, fireflies and aurora: pale on a dark background, deep on a light one. A dark
// background has a moon and a light one a sun. The aurora drifts between the theme's accent
// colour and `aurora`.
const GLOW = {
  dark: { star: "#FFF1B8", firefly: "#FFE27A", moon: "#FFF3C4", sun: null, aurora: "#7FE8D2" },
  light: { star: "#A66A00", firefly: "#C7860A", moon: null, sun: "#F2A93B", aurora: "#1FA08C" },
};
// How long the stars, fireflies and shooting stars take to come round again.
const SHIMMER_SECONDS = 60;
// On a light background the background itself cannot outline or shade the kitty, so ink does:
// how far the outline and the floor shadow lean from the background towards ink (a dark coat
// gets a pale outline instead, or its parts would merge), how much of each dot's cell the kitty
// fills (more than on dark, where 0.8 already reads as solid), and how strong the ribbons are
// (weaker, or they wash the field out).
const ON_LIGHT = {
  outline: 0.9,
  outlineOfDarkCoat: 0.25,
  shadow: 0.35,
  kittyDotFill: 0.92,
  ribbonStrength: 0.4,
};
const ON_DARK = { kittyDotFill: 0.8, ribbonStrength: 1 };

interface ThemePalette {
  groundColor: string;
  dotColorA: string;
  dotColorB: string;
  schemecolor: string;
}

// The built-in colour themes, in the order of the "Colours" setting; its last choice uses the
// colour pickers instead.
const THEMES: ThemePalette[] = [
  { groundColor: "#0E0E0E", dotColorA: "#82B4FE", dotColorB: "#C09EFC", schemecolor: "#FF8FB3" },
  { groundColor: "#E2E2E2", dotColorA: "#2B61B0", dotColorB: "#764CB2", schemecolor: "#E0508A" },
];
// What is drawn dark on a light background, where the background itself cannot serve as black.
const INK = "#26242B";

const settings = {
  kittySize: 100,
  floorHeight: 7,
  dotGrid: 10,
  cloudSpeed: 100,
  catchChance: 35,
  yarnBall: true,
  butterflies: true,
  magic: true,
  audioReactive: false,
  kitty: 0,
  accessory: 1,
  theme: 0,
  ...THEMES[0],
};

const manual = isManual();
const screen = document.getElementById("screen") as HTMLCanvasElement;
const field = createField(screen, { preserveDrawingBuffer: manual });
const kittyLayer = document.createElement("canvas");
const ctx = kittyLayer.getContext("2d", { willReadFrequently: manual })!;
let layout!: KittyLayout;
let world!: World;
let colours!: SceneColours;
const surpriseCoat = Math.floor(Math.random() * Coats.names.length);
let cloudTime = 0;
let cloudPeriod = CLOUD_TIME_PERIOD;
let cloudRate = CLOUD_RATE;
let shimmer = 0;
let shimmerSeconds = SHIMMER_SECONDS;
let shimmerCycle = 0;
let lastPointer = 0;
let audioLevel = 0;

function applyColours(): void {
  const palette: ThemePalette = THEMES[settings.theme] || settings;
  const ground = palette.groundColor;
  const darkGround = isDark(ground);
  const ink = darkGround ? ground : INK;
  // The setting's last choice, after the named coats, is a coat picked afresh at each start.
  const coat = settings.kitty < Coats.names.length ? settings.kitty : surpriseCoat;
  const glow = darkGround ? GLOW.dark : GLOW.light;
  const brighten = (colour: string): string => (darkGround ? mix(colour, "#FFFFFF", 0.3) : colour);
  const kitty = Coats.colours(coat, darkGround ? ground : ink, ink, darkGround);
  const outlineOnLight = isDark(kitty.body) ? ON_LIGHT.outlineOfDarkCoat : ON_LIGHT.outline;
  const accent = palette.schemecolor;
  colours = {
    field: {
      ground: channels(ground),
      hueA: channels(palette.dotColorA),
      hueB: channels(palette.dotColorB),
      star: channels(glow.star),
      ribbon: channels(accent),
      ribbonB: channels(glow.aurora),
      ribbonStrength: (darkGround ? ON_DARK : ON_LIGHT).ribbonStrength,
      kittyDotFill: (darkGround ? ON_DARK : ON_LIGHT).kittyDotFill,
      audioLevel,
    },
    kitty: {
      ...kitty,
      shape: Coats.shape(coat),
      ground,
      // The gap drawn round each part of the kitty and the ball, and the shadow under them. On a
      // dark background both are the background itself.
      outline: darkGround ? ground : mix(ground, ink, outlineOnLight),
      shadow: darkGround ? ground : mix(ground, ink, ON_LIGHT.shadow),
      ink,
      spark: darkGround ? "#FFFFFF" : ink,
      bell: BELL_COLOUR,
      magic: settings.magic,
      ...glow,
      accessory: ACCESSORIES[settings.accessory] || "none",
      wing: darkGround ? mix(accent, "#FFFFFF", 0.7) : mix(accent, "#FFFFFF", 0.3),
      wingFar: darkGround ? mix(accent, "#FFFFFF", 0.4) : accent,
      wingVein: accent,
      hat: brighten(palette.dotColorB),
      accent,
      yarn: { fill: accent, strand: mix(accent, ink, 0.3) },
      butterfly: brighten(palette.dotColorA),
    },
  };
  document.body.style.background = ground;
}

function applyOptions(): void {
  world.options.yarnBall = settings.yarnBall;
  world.options.butterflies = settings.butterflies;
  world.options.catchChance = settings.catchChance / 100;
  world.options.sparkles = settings.magic;
}

function applyLayout(): void {
  const grid = fitScreen(screen, settings.dotGrid);
  const unit = (KITTY_DOTS_PER_UNIT * (settings.kittySize / 100) * grid.rows) / DESIGN_ROWS;
  layout = {
    ...grid,
    unit,
    floorRow: grid.rows * (1 - settings.floorHeight / 100),
  };
  kittyLayer.width = grid.cols;
  kittyLayer.height = grid.rows;
  field.resize(layout);
  const width = grid.cols / unit;
  const height = layout.floorRow / unit;
  if (!world) world = Brain.createWorld(width, height);
  world.width = width;
  world.height = height;
  applyOptions();
}

function pointerPosition(event: MouseEvent): [number, number] {
  const scale = screen.width / window.innerWidth;
  return [
    (event.clientX * scale) / layout.cell / layout.unit,
    (layout.floorRow - (event.clientY * scale) / layout.cell) / layout.unit,
  ];
}

function step(dt: number, options: FieldRenderOptions = {}): void {
  Brain.update(world, dt);
  cloudTime = (cloudTime + dt * cloudRate * (settings.cloudSpeed / 100)) % cloudPeriod;
  shimmer += dt / shimmerSeconds;
  if (shimmer >= 1) {
    shimmer -= 1;
    shimmerCycle += 1;
  }
  if (options.simulateOnly) return;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, layout.cols, layout.rows);
  if (settings.magic) {
    drawMagic(ctx, layout, colours.kitty, shimmer, shimmerCycle, shimmerSeconds);
  }
  drawButterfly(ctx, world.fly, layout.unit, layout.floorRow, colours.kitty, world.time);
  // A held ball is drawn over the kitty, between its paws; a free one passes behind it.
  if (!world.ball.held) {
    drawBall(ctx, world.ball, layout.unit, layout.floorRow, colours.kitty);
  }
  drawCat(ctx, world.cat, layout.unit, layout.floorRow, colours.kitty, world.time);
  if (world.ball.held) {
    drawBall(ctx, world.ball, layout.unit, layout.floorRow, colours.kitty);
  }
  drawSymbols(ctx, world.symbols, layout.unit, layout.floorRow, colours.kitty);
  const clock = { time: cloudTime, period: cloudPeriod, shimmer, shimmerSeconds };
  field.render(clock, settings.magic ? 1 : 0, colours.field, kittyLayer, options);
}

function snapshot(): LoopSnapshot {
  const { cat, ball } = world;
  return {
    state: cat.state,
    catX: cat.x,
    catY: cat.y,
    facing: cat.facing,
    blinking: cat.blink > 0,
    ballX: ball.x,
    ballY: ball.y,
  };
}

function checkLoop(start: unknown, end: unknown): LoopCheckResult {
  const s = start as LoopSnapshot;
  const e = end as LoopSnapshot;
  const ballGap = Math.hypot(e.ballX - s.ballX, e.ballY - s.ballY);
  const kittyGap = Math.hypot(e.catX - s.catX, e.catY - s.catY);
  const ok =
    ballGap <= 0.1 && kittyGap <= 0.3 && e.facing === s.facing && !s.blinking && !e.blinking;
  return {
    ok,
    ballGap,
    kittyGap,
    facingMatch: e.facing === s.facing,
    startBlinking: s.blinking,
    endBlinking: e.blinking,
  };
}

window.addEventListener("mousemove", (event) => {
  const now = performance.now();
  const [x, y] = pointerPosition(event);
  Brain.pointerMoved(world, x, y, (now - lastPointer) / 1000);
  lastPointer = now;
});
window.addEventListener("mousedown", (event) => {
  const [x, y] = pointerPosition(event);
  Brain.clicked(world, x, y);
});

play({
  screen,
  settings,
  applyColours,
  applyLayout,
  step,
  audio: {
    setting: "audioReactive",
    onLevel: (level) => {
      audioLevel = level;
      colours.field.audioLevel = level;
    },
  },
});
const held = new URLSearchParams(location.search).get("hold") as CatStateName | null;
if (held && held in Brain.STATES) Brain.hold(world, held);
if (manual) {
  // For recording: nothing moves until the recorder calls wallpaper.step(seconds). The recorder
  // directs the scene through `world`, and loopBackground makes the clouds, stars and everything
  // else behind the kitty repeat every `seconds`.
  window.wallpaper = {
    step,
    world,
    brain: Brain,
    readGrid: () => field.readGrid(ctx, colours.field),
    snapshot,
    checkLoop,
    loopBackground(seconds: number) {
      // Keep period >= 2 so integer z-slices in field.ts do not collapse under mod(z, 1).
      cloudPeriod = Math.max(2, Math.round(CLOUD_RATE * seconds));
      cloudRate = cloudPeriod / seconds;
      cloudTime = 0;
      shimmerSeconds = seconds;
      shimmer = 0;
    },
  };
}
