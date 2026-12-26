"use strict";
// Runs a wallpaper live in Lively or a browser: settings, layout and frame timing.
const Runner = (() => {
  const CLOUD_RATE = 0.08;
  const CLOUD_TIME_PERIOD = 256;
  const LONGEST_STEP = 0.05;
  const FRAME_RATES = [0, 120, 60, 30];
  // A shift spans one repeat of the 8x8 dither pattern, so gaps and bright cells both even out.
  const SHIFT_CELLS = 8;

  // True when a recorder drives the page (?manual) through `window.wallpaper`.
  const isManual = () => new URLSearchParams(location.search).has("manual");

  // Sizes the canvas to the window's real pixels and returns the dot layout for it. A recording keeps
  // to the size it asked for, whatever the display's scaling.
  function fitScreen(screen, dotGrid) {
    const scale = isManual() ? 1 : window.devicePixelRatio || 1;
    screen.width = Math.max(1, Math.round(window.innerWidth * scale));
    screen.height = Math.max(1, Math.round(window.innerHeight * scale));
    return Field.computeLayout(screen.width, screen.height, dotGrid);
  }

  // Connects a page to Lively and the browser, and plays it unless a recorder drives it. `settings`
  // holds the starting value of every Lively property, including `frameRate`. `applyColours` and
  // `applyLayout` run at the start and after a change, and `step` moves on by some seconds and draws.
  function play({ screen, settings, applyColours, applyLayout, step }) {
    let paused = false;
    let lastFrame = 0;

    function frame(now) {
      requestAnimationFrame(frame);
      const rate = FRAME_RATES[settings.frameRate] || 0;
      if (paused || (rate && now - lastFrame < 1000 / rate - 1)) return;
      const dt = Math.min((now - lastFrame) / 1000, LONGEST_STEP);
      lastFrame = now;
      step(dt);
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

    applyColours();
    applyLayout();
    if (isManual()) return;
    requestAnimationFrame((now) => {
      lastFrame = now;
      requestAnimationFrame(frame);
    });
  }

  // Runs a pure dot-field wallpaper. `palette` turns the current settings into { groundColor,
  // dotColorA, dotColorB }. `pixelShift` slowly moves the image to spread wear on OLED screens. `thin`
  // is how much to thin the clouds, as in Field.render.
  function start({ settings, palette, pixelShift = false, thin = 0 }) {
    const screen = document.getElementById("screen");
    const field = Field.create(screen, { preserveDrawingBuffer: isManual() });

    let colours = null;
    let layout = null;
    let cloudTime = 0;
    let cloudPeriod = CLOUD_TIME_PERIOD;
    let cloudRate = CLOUD_RATE;

    function applyColours() {
      const { groundColor, dotColorA, dotColorB } = palette(settings);
      colours = {
        ground: Colour.channels(groundColor),
        hueA: Colour.channels(dotColorA),
        hueB: Colour.channels(dotColorB),
      };
      document.body.style.background = groundColor;
    }

    function applyLayout() {
      layout = fitScreen(screen, settings.dotGrid);
      if (pixelShift) {
        layout.cols += SHIFT_CELLS;
        layout.rows += SHIFT_CELLS;
      }
      field.resize(layout);
    }

    function step(dt, minute = 0) {
      cloudTime = (cloudTime + dt * cloudRate * (settings.cloudSpeed / 100)) % cloudPeriod;
      const clock = { time: cloudTime, period: cloudPeriod, shimmer: 0, shimmerSeconds: 60 };
      const shift = pixelShift ? Field.pixelShift(minute, SHIFT_CELLS * layout.cell) : null;
      field.render(clock, 0, colours, null, { shift, thin });
    }

    play({
      screen,
      settings,
      applyColours,
      applyLayout,
      step: (dt) => step(dt, Math.floor(Date.now() / 60000)),
    });
    if (isManual()) {
      window.wallpaper = {
        step,
        loopBackground(seconds) {
          cloudPeriod = Math.max(2, Math.round(CLOUD_RATE * seconds));
          cloudRate = cloudPeriod / seconds;
          cloudTime = 0;
        },
      };
      step(0);
    }
  }

  return { isManual, fitScreen, play, start };
})();
