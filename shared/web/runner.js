"use strict";
// Runs a pure dot-field wallpaper live in Lively or a browser: settings, layout and frame timing.
const Runner = (() => {
  const CLOUD_RATE = 0.08;
  const CLOUD_TIME_PERIOD = 256;
  const LONGEST_STEP = 0.05;
  const FRAME_RATES = [0, 120, 60, 30];
  // A shift spans one repeat of the 8x8 dither pattern, so gaps and bright cells both even out.
  const SHIFT_CELLS = 8;

  // `settings` holds the starting value of every Lively property. `palette` turns the current
  // settings into { groundColor, dotColorA, dotColorB }. `pixelShift` slowly moves the image to
  // spread wear on OLED screens. `thin` is how much to thin the clouds, as in Field.render.
  function start({ settings, palette, pixelShift = false, thin = 0 }) {
    const query = new URLSearchParams(location.search);
    const screen = document.getElementById("screen");
    const field = Field.create(screen, { preserveDrawingBuffer: query.has("manual") });

    let colours = null;
    let layout = null;
    let cloudTime = 0;
    let cloudPeriod = CLOUD_TIME_PERIOD;
    let cloudRate = CLOUD_RATE;
    let paused = false;
    let lastFrame = 0;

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
      const scale = query.has("manual") ? 1 : window.devicePixelRatio || 1;
      screen.width = Math.max(1, Math.round(window.innerWidth * scale));
      screen.height = Math.max(1, Math.round(window.innerHeight * scale));
      layout = Field.computeLayout(screen.width, screen.height, settings.dotGrid);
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

    function frame(now) {
      requestAnimationFrame(frame);
      const rate = FRAME_RATES[settings.frameRate] || 0;
      if (paused || (rate && now - lastFrame < 1000 / rate - 1)) return;
      const dt = Math.min((now - lastFrame) / 1000, LONGEST_STEP);
      lastFrame = now;
      step(dt, Math.floor(Date.now() / 60000));
    }

    window.livelyPropertyListener = (name, value) => {
      if (!(name in settings)) return;
      settings[name] = value;
      applyColours();
      applyLayout();
    };

    window.livelyWallpaperPlaybackChanged = (data) => {
      paused = Boolean(JSON.parse(data).IsPaused);
      lastFrame = performance.now();
    };

    screen.addEventListener("webglcontextlost", (event) => event.preventDefault());
    screen.addEventListener("webglcontextrestored", () => location.reload());
    window.addEventListener("resize", applyLayout);

    applyColours();
    applyLayout();
    if (query.has("manual")) {
      window.wallpaper = {
        step,
        loopBackground(seconds) {
          cloudPeriod = Math.max(2, Math.round(CLOUD_RATE * seconds));
          cloudRate = cloudPeriod / seconds;
          cloudTime = 0;
        },
      };
      step(0);
    } else {
      requestAnimationFrame((now) => {
        lastFrame = now;
        requestAnimationFrame(frame);
      });
    }
  }

  return { start };
})();
