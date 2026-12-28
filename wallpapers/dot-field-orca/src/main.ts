// Ties the page together: screen layout, frame-rust settings and the drawing of one frame.
import { channels } from "../../../shared/web/colour.ts";
import { createField } from "../../../shared/web/field.ts";
import { fitScreen, isManual, play } from "../../../shared/web/runner.ts";
import type { FieldClock, FieldLayout, FieldRenderOptions } from "../../../shared/web/types.ts";
import { LOOP, OPENING, orcas, pose } from "./dance.ts";
import { draw as drawOrcas, drawShadows, model as orcaModel } from "./orca.ts";
import { create as createRaster } from "./raster.ts";
import { SCENES } from "./scenes.ts";
import { background as seaBackground, hideUnderFoam, isShallow, setUniforms } from "./sea.ts";
import { drawBreaths, drawSparks, drawSpray } from "./sparkle.ts";
import type { OrcaSettings, SceneConfig, SeaColours, Vec2, ViewTransform } from "./types.ts";

// The narrowest screen, as width over height, that shows the whole dance; on a narrower one
// everything shrinks to fit.
const FULL_WIDTH = 1.72;
const DOT_FILL = 0.8;
// How many whole steps the sea's noise moves on in one dance. It must be whole for the sea to loop.
const NOISE_PERIOD = 5;

export const DEFAULT_SETTINGS: Readonly<OrcaSettings> = {
  scene: 0,
  dotGrid: 10,
  speed: 100,
  audioReactive: false,
};

function start(screen: HTMLCanvasElement): void {
  const settings: OrcaSettings = { ...DEFAULT_SETTINGS };
  const manual = isManual();
  const field = createField(screen, {
    preserveDrawingBuffer: manual,
    background: seaBackground,
  });
  const layer = document.createElement("canvas");
  const rawCtx = layer.getContext("2d", { willReadFrequently: manual });
  if (!rawCtx) throw new Error("2D canvas context is not available");
  const ctx: CanvasRenderingContext2D = rawCtx;
  // The orcas and their shadows are drawn here first, each as a picture of its own.
  const bodyLayer = document.createElement("canvas");
  const rawBodyCtx = bodyLayer.getContext("2d");
  if (!rawBodyCtx) throw new Error("2D canvas context is not available");
  const bodyCtx: CanvasRenderingContext2D = rawBodyCtx;
  const raster = createRaster();

  let layout: FieldLayout = { cols: 1, rows: 1, cell: 10, dot: 6 };
  let view: ViewTransform = {
    x: 0.5,
    y: 0.5,
    unit: 1,
    turn: (wx, wy) => [wx, wy],
    place: (wx, wy) => [0.5 + wx, 0.5 - wy],
  };
  let scene: SceneConfig = SCENES[0];
  let colours: SeaColours = buildColours(scene);
  let time = OPENING;
  let loopSeconds = LOOP;
  let atLoopStart = false;
  let audioLevel = 0;

  function buildColours(nextScene: SceneConfig): SeaColours {
    return {
      moon: nextScene.moon ? channels(nextScene.moon) : null,
      kittyDotFill: DOT_FILL,
      ground: channels(nextScene.ground),
      hueA: channels(nextScene.hueA),
      hueB: channels(nextScene.hueB),
      deep: channels(nextScene.deep),
      foam: channels(nextScene.foam),
      star: channels(nextScene.star),
      wakeA: channels(nextScene.wakeA),
      wakeB: channels(nextScene.wakeB),
      froth: channels(nextScene.froth),
    };
  }

  function applyColours(): void {
    scene = SCENES[settings.scene] ?? SCENES[0];
    colours = buildColours(scene);
    document.body.style.background = scene.ground;
  }

  function applyLayout(): void {
    layout = fitScreen(screen, settings.dotGrid);
    // Seen from above there is no up, so on a tall screen the whole dance turns a quarter.
    const tall = layout.rows > layout.cols;
    const [long, short] = tall ? [layout.rows, layout.cols] : [layout.cols, layout.rows];
    const unit = Math.min(short, long / FULL_WIDTH);
    const x = layout.cols / 2;
    const y = layout.rows / 2;
    const turn = (worldX: number, worldY: number): Vec2 =>
      tall ? [-worldY, worldX] : [worldX, worldY];
    const place = (worldX: number, worldY: number): Vec2 => {
      const [right, up] = turn(worldX, worldY);
      return [x + right * unit, y - up * unit];
    };
    view = { x, y, unit, turn, place };
    for (const canvas of [layer, bodyLayer]) {
      canvas.width = layout.cols;
      canvas.height = layout.rows;
    }
    raster.resize(layout.cols, layout.rows, unit);
    field.resize(layout);
  }

  // Draws one part on its own, then lays it on the rest at this strength.
  function lay(strength: number, drawPart: (on: CanvasRenderingContext2D) => void): void {
    bodyCtx.clearRect(0, 0, layout.cols, layout.rows);
    drawPart(bodyCtx);
    ctx.globalAlpha = strength;
    ctx.drawImage(bodyLayer, 0, 0);
    ctx.globalAlpha = 1;
  }

  function draw(options: FieldRenderOptions): void {
    const shallow = isShallow(scene.water);
    const models = orcas.map((orca) => orcaModel(pose(orca, time)));

    ctx.clearRect(0, 0, layout.cols, layout.rows);
    drawSparks(ctx, view, time, scene);
    drawSpray(ctx, view, time, scene);
    lay(scene.shadowStrength, (on) => {
      drawShadows(on, raster, view, models, scene, shallow);
      if (shallow) hideUnderFoam(on, view, time);
    });
    lay(1, (on) => drawOrcas(on, raster, view, models, scene));
    drawBreaths(ctx, view, time, scene);

    const phase = time / LOOP;
    const clock: FieldClock = {
      time: phase * NOISE_PERIOD,
      period: NOISE_PERIOD,
      shimmer: phase,
      shimmerSeconds: LOOP,
    };
    field.render(clock, 1, colours, layer, {
      ...options,
      setUniforms: (gl, uniforms) =>
        setUniforms(gl, uniforms, view, time, scene.water, colours, audioLevel),
    });
  }

  function step(dt: number, options: FieldRenderOptions = {}): void {
    // A recording's first frame is the opening moment itself, which is also the still image.
    if (atLoopStart && dt > 0) {
      dt = 0;
      atLoopStart = false;
    }
    time = (time + (dt * (settings.speed / 100) * LOOP) / loopSeconds) % LOOP;
    draw(options);
  }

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
      },
    },
  });
  if (manual) {
    // For recording: nothing moves until the recorder calls wallpaper.step(seconds).
    window.wallpaper = {
      step,
      readGrid: () => field.readGrid(ctx, colours),
      // Plays the whole dance in `seconds`, from its opening moment.
      loopBackground(seconds: number) {
        loopSeconds = seconds;
        time = OPENING;
        atLoopStart = true;
      },
    };
  }
}

if (typeof document !== "undefined") {
  const screen = document.getElementById("screen");
  if (screen instanceof HTMLCanvasElement) start(screen);
}
