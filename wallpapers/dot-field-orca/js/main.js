"use strict";
// Ties the page together: screen layout, Lively's settings and the drawing of one frame.
(() => {
  // The narrowest screen, as width over height, that shows the whole dance; on a narrower one
  // everything shrinks to fit.
  const FULL_WIDTH = 1.72;
  const DOT_FILL = 0.8;
  // How many whole steps the sea's noise moves on in one dance. It must be whole for the sea to loop.
  const NOISE_PERIOD = 5;

  const settings = { scene: 0, dotGrid: 10, speed: 100, frameRate: 0 };

  const manual = Runner.isManual();
  const screen = document.getElementById("screen");
  const field = Field.create(screen, {
    preserveDrawingBuffer: manual,
    background: Sea.background,
  });
  const layer = document.createElement("canvas");
  const ctx = layer.getContext("2d", { willReadFrequently: manual });
  // The orcas and their shadows are drawn here first, each as a picture of its own.
  const bodyLayer = document.createElement("canvas");
  const bodyCtx = bodyLayer.getContext("2d");
  const raster = Raster.create();
  let layout = null;
  let view = null;
  let scene = null;
  let colours = null;
  let time = Dance.OPENING;
  let loopSeconds = Dance.LOOP;
  let atLoopStart = false;

  function applyColours() {
    const { channels } = Colour;
    scene = Scenes[settings.scene] || Scenes[0];
    colours = { moon: scene.moon && channels(scene.moon), kittyDotFill: DOT_FILL };
    for (const name of [
      "ground",
      "hueA",
      "hueB",
      "deep",
      "foam",
      "star",
      "wakeA",
      "wakeB",
      "froth",
    ]) {
      colours[name] = channels(scene[name]);
    }
    document.body.style.background = scene.ground;
  }

  function applyLayout() {
    layout = Runner.fitScreen(screen, settings.dotGrid);
    // Seen from above there is no up, so on a tall screen the whole dance turns a quarter.
    const tall = layout.rows > layout.cols;
    const [long, short] = tall ? [layout.rows, layout.cols] : [layout.cols, layout.rows];
    const unit = Math.min(short, long / FULL_WIDTH);
    const x = layout.cols / 2;
    const y = layout.rows / 2;
    const turn = (worldX, worldY) => (tall ? [-worldY, worldX] : [worldX, worldY]);
    const place = (worldX, worldY) => {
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
  function lay(strength, drawPart) {
    bodyCtx.clearRect(0, 0, layout.cols, layout.rows);
    drawPart(bodyCtx);
    ctx.globalAlpha = strength;
    ctx.drawImage(bodyLayer, 0, 0);
    ctx.globalAlpha = 1;
  }

  function draw(options) {
    const shallow = Sea.isShallow(scene.water);
    const models = Dance.orcas.map((orca) => Orca.model(Dance.pose(orca, time)));

    ctx.clearRect(0, 0, layout.cols, layout.rows);
    Sparkle.drawSparks(ctx, view, time, scene);
    Sparkle.drawSpray(ctx, view, time, scene);
    lay(scene.shadowStrength, (on) => {
      Orca.drawShadows(on, raster, view, models, scene, shallow);
      if (shallow) Sea.hideUnderFoam(on, view, time);
    });
    lay(1, (on) => Orca.draw(on, raster, view, models, scene));
    Sparkle.drawBreaths(ctx, view, time, scene);

    const phase = time / Dance.LOOP;
    const clock = {
      time: phase * NOISE_PERIOD,
      period: NOISE_PERIOD,
      shimmer: phase,
      shimmerSeconds: Dance.LOOP,
    };
    field.render(clock, 1, colours, layer, {
      ...options,
      setUniforms: (gl, uniforms) =>
        Sea.setUniforms(gl, uniforms, view, time, scene.water, colours),
    });
  }

  function step(dt, options = {}) {
    // A recording's first frame is the opening moment itself, which is also the still image.
    if (atLoopStart && dt > 0) {
      dt = 0;
      atLoopStart = false;
    }
    time = (time + (dt * (settings.speed / 100) * Dance.LOOP) / loopSeconds) % Dance.LOOP;
    draw(options);
  }

  Runner.play({ screen, settings, applyColours, applyLayout, step });
  if (manual) {
    // For recording: nothing moves until the recorder calls wallpaper.step(seconds).
    window.wallpaper = {
      step,
      readGrid: () => field.readGrid(ctx, colours),
      // Plays the whole dance in `seconds`, from its opening moment.
      loopBackground(seconds) {
        loopSeconds = seconds;
        time = Dance.OPENING;
        atLoopStart = true;
      },
    };
  }
})();
