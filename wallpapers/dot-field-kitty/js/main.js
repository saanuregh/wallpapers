"use strict";
// Ties the page together: screen layout, Lively's settings and pause events, pointer input, and
// the frame loop.
(() => {
  // The layout is designed on a 4K screen: 216 rows of dots, 10 pixels apart.
  const DESIGN_ROWS = 216;
  const KITTY_DOTS_PER_UNIT = 2;
  const CLOUD_RATE = 0.08;
  const CLOUD_TIME_PERIOD = 256;
  const BELL_COLOUR = "#FFD166";
  // What the kitty wears, in the order of the "Kitty wears" setting.
  const ACCESSORIES = ["none", "wings", "hat"];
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
  // gets a pale outline instead, or its parts would merge), how much of
  // each dot's cell the kitty fills (more than on dark, where 0.8 already reads as solid), and
  // how strong the ribbons are (weaker, or they wash the field out).
  const ON_LIGHT = {
    outline: 0.9,
    outlineOfDarkCoat: 0.25,
    shadow: 0.35,
    kittyDotFill: 0.92,
    ribbonStrength: 0.4,
  };
  const ON_DARK = { kittyDotFill: 0.8, ribbonStrength: 1 };
  const LONGEST_STEP = 0.05;
  const FRAME_RATES = [0, 120, 60, 30];

  // The built-in colour themes, in the order of the "Colours" setting; its last choice uses the
  // colour pickers instead.
  const THEMES = [
    { groundColor: "#0E0E0E", dotColorA: "#82B4FE", dotColorB: "#C09EFC", accentColor: "#FF8FB3" },
    { groundColor: "#E2E2E2", dotColorA: "#2B61B0", dotColorB: "#764CB2", accentColor: "#E0508A" },
  ];
  // What is drawn dark on a light background, where the background itself cannot serve as black.
  const INK = "#26242B";

  const settings = {
    kittySize: 100,
    floorHeight: 7,
    dotGrid: 10,
    cloudSpeed: 100,
    catchChance: 35,
    frameRate: 0,
    yarnBall: true,
    butterflies: true,
    magic: true,
    kitty: 0,
    accessory: 1,
    theme: 0,
    ...THEMES[0],
  };

  const query = new URLSearchParams(location.search);
  const screen = document.getElementById("screen");
  const field = Field.create(screen, { preserveDrawingBuffer: query.has("manual") });
  const kittyLayer = document.createElement("canvas");
  const ctx = kittyLayer.getContext("2d", { willReadFrequently: query.has("manual") });
  let layout = null;
  let world = null;
  let colours = null;
  const surpriseCoat = Math.floor(Math.random() * Coats.names.length);
  let cloudTime = 0;
  let cloudPeriod = CLOUD_TIME_PERIOD;
  let cloudRate = CLOUD_RATE;
  let shimmer = 0;
  let shimmerSeconds = SHIMMER_SECONDS;
  let shimmerCycle = 0;
  let paused = false;
  let lastFrame = 0;
  let lastPointer = 0;

  function applyColours() {
    const { channels, mix } = Colour;
    const palette = THEMES[settings.theme] || settings;
    const ground = palette.groundColor;
    const darkGround = Colour.isDark(ground);
    const ink = darkGround ? ground : INK;
    // The setting's last choice, after the named coats, is a coat picked afresh at each start.
    const coat = settings.kitty < Coats.names.length ? settings.kitty : surpriseCoat;
    const glow = darkGround ? GLOW.dark : GLOW.light;
    const brighten = (colour) => (darkGround ? mix(colour, "#FFFFFF", 0.3) : colour);
    const kitty = Coats.colours(coat, darkGround ? ground : ink, ink, darkGround);
    const outlineOnLight = Colour.isDark(kitty.body)
      ? ON_LIGHT.outlineOfDarkCoat
      : ON_LIGHT.outline;
    colours = {
      field: {
        ground: channels(ground),
        hueA: channels(palette.dotColorA),
        hueB: channels(palette.dotColorB),
        star: channels(glow.star),
        ribbon: channels(palette.accentColor),
        ribbonB: channels(glow.aurora),
        ribbonStrength: (darkGround ? ON_DARK : ON_LIGHT).ribbonStrength,
        kittyDotFill: (darkGround ? ON_DARK : ON_LIGHT).kittyDotFill,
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
        accessory: ACCESSORIES[settings.accessory],
        wing: darkGround
          ? mix(palette.accentColor, "#FFFFFF", 0.7)
          : mix(palette.accentColor, "#FFFFFF", 0.3),
        wingFar: darkGround ? mix(palette.accentColor, "#FFFFFF", 0.4) : palette.accentColor,
        wingVein: palette.accentColor,
        hat: brighten(palette.dotColorB),
        accent: palette.accentColor,
        yarn: { fill: palette.accentColor, strand: mix(palette.accentColor, ink, 0.3) },
        butterfly: brighten(palette.dotColorA),
      },
    };
    document.body.style.background = ground;
  }

  function applyLayout() {
    // Recording mode (?manual) pins scale to 1 so pixel dimensions match the requested viewport
    // even on HiDPI / Retina displays.
    const scale = query.has("manual") ? 1 : window.devicePixelRatio || 1;
    screen.width = Math.max(1, Math.round(window.innerWidth * scale));
    screen.height = Math.max(1, Math.round(window.innerHeight * scale));
    const grid = Field.computeLayout(screen.width, screen.height, settings.dotGrid);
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

  function applyOptions() {
    world.options.yarnBall = settings.yarnBall;
    world.options.butterflies = settings.butterflies;
    world.options.catchChance = settings.catchChance / 100;
    world.options.sparkles = settings.magic;
  }

  function pointerPosition(event) {
    const scale = screen.width / window.innerWidth;
    return [
      (event.clientX * scale) / layout.cell / layout.unit,
      (layout.floorRow - (event.clientY * scale) / layout.cell) / layout.unit,
    ];
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const rate = FRAME_RATES[settings.frameRate] || 0;
    if (paused || (rate && now - lastFrame < 1000 / rate - 1)) return;
    const dt = Math.min((now - lastFrame) / 1000, LONGEST_STEP);
    lastFrame = now;
    step(dt);
  }

  function step(dt, options = {}) {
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
    if (settings.magic)
      Magic.draw(ctx, layout, colours.kitty, shimmer, shimmerCycle, shimmerSeconds);
    Toys.drawButterfly(ctx, world.fly, layout.unit, layout.floorRow, colours.kitty, world.time);
    // A held ball is drawn over the kitty, between its paws; a free one passes behind it.
    if (!world.ball.held)
      Toys.drawBall(ctx, world.ball, layout.unit, layout.floorRow, colours.kitty);
    Cat.draw(ctx, world.cat, layout.unit, layout.floorRow, colours.kitty, world.time);
    if (world.ball.held)
      Toys.drawBall(ctx, world.ball, layout.unit, layout.floorRow, colours.kitty);
    Toys.drawSymbols(ctx, world.symbols, layout.unit, layout.floorRow, colours.kitty);
    const clock = { time: cloudTime, period: cloudPeriod, shimmer, shimmerSeconds };
    field.render(clock, settings.magic ? 1 : 0, colours.field, kittyLayer, options);
  }

  let gridPacket = new Uint8Array(4);
  function readGrid() {
    const cloud = field.readCloudCells();
    const cat = ctx.getImageData(0, 0, layout.cols, layout.rows).data;
    const count = layout.cols * layout.rows;
    if (gridPacket.length !== count * 4) gridPacket = new Uint8Array(count * 4);
    const gr = colours.field.ground[0] * 255;
    const gg = colours.field.ground[1] * 255;
    const gb = colours.field.ground[2] * 255;
    for (let i = 0; i < count * 4; i += 4) {
      const ca = cloud[i + 3] / 255;
      const bgR = gr + (cloud[i] - gr) * ca;
      const bgG = gg + (cloud[i + 1] - gg) * ca;
      const bgB = gb + (cloud[i + 2] - gb) * ca;
      const ka = cat[i + 3] / 255;
      gridPacket[i] = Math.round(bgR + (cat[i] - bgR) * ka);
      gridPacket[i + 1] = Math.round(bgG + (cat[i + 1] - bgG) * ka);
      gridPacket[i + 2] = Math.round(bgB + (cat[i + 2] - bgB) * ka);
      gridPacket[i + 3] = cat[i + 3];
    }
    return {
      cols: layout.cols,
      rows: layout.rows,
      cell: layout.cell,
      dotSize: layout.dot,
      kittyDotSize: Math.round(layout.cell * colours.field.kittyDotFill),
      ground: [Math.round(gr), Math.round(gg), Math.round(gb)],
      cells: gridPacket,
    };
  }

  function snapshot() {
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

  function checkLoop(start, end) {
    const ballGap = Math.hypot(end.ballX - start.ballX, end.ballY - start.ballY);
    const kittyGap = Math.hypot(end.catX - start.catX, end.catY - start.catY);
    const ok =
      ballGap <= 0.1 &&
      kittyGap <= 0.3 &&
      end.facing === start.facing &&
      !start.blinking &&
      !end.blinking;
    return {
      ok,
      ballGap,
      kittyGap,
      facingMatch: end.facing === start.facing,
      startBlinking: start.blinking,
      endBlinking: end.blinking,
    };
  }

  // Lively calls this once per setting at start, then whenever one changes.
  window.livelyPropertyListener = (name, value) => {
    if (!(name in settings)) return;
    settings[name] = value;
    applyColours();
    applyLayout();
  };

  // Lively calls this when it pauses or resumes the wallpaper, for example behind a fullscreen
  // window.
  window.livelyWallpaperPlaybackChanged = (data) => {
    paused = Boolean(JSON.parse(data).IsPaused);
    lastFrame = performance.now();
  };

  // A graphics driver reset loses everything drawn so far; starting the page again recovers.
  screen.addEventListener("webglcontextlost", (event) => event.preventDefault());
  screen.addEventListener("webglcontextrestored", () => location.reload());
  window.addEventListener("resize", applyLayout);
  window.addEventListener("mousemove", (event) => {
    const now = performance.now();
    Brain.pointerMoved(world, ...pointerPosition(event), (now - lastPointer) / 1000);
    lastPointer = now;
  });
  window.addEventListener("mousedown", (event) => Brain.clicked(world, ...pointerPosition(event)));

  applyColours();
  applyLayout();
  const held = query.get("hold");
  if (held && Brain.STATES[held]) Brain.hold(world, held);
  if (query.has("manual")) {
    // For recording: nothing moves until the recorder calls wallpaper.step(seconds). The recorder
    // directs the scene through `world`, and loopBackground makes the clouds, stars and everything
    // else behind the kitty repeat every `seconds`.
    window.wallpaper = {
      step,
      world,
      brain: Brain,
      readGrid,
      snapshot,
      checkLoop,
      loopBackground(seconds) {
        // Keep period >= 2 so integer z-slices in field.js do not collapse under mod(z, 1).
        cloudPeriod = Math.max(2, Math.round(CLOUD_RATE * seconds));
        cloudRate = cloudPeriod / seconds;
        cloudTime = 0;
        shimmerSeconds = seconds;
        shimmer = 0;
      },
    };
  } else {
    requestAnimationFrame((now) => {
      lastFrame = now;
      requestAnimationFrame(frame);
    });
  }
})();
