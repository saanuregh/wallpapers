"use strict";
// Live WebGL runner for the standalone Dot Field wallpaper (Lively Wallpaper & browser).
(() => {
  const CLOUD_RATE = 0.08;
  const CLOUD_TIME_PERIOD = 256;
  const LONGEST_STEP = 0.05;
  const FRAME_RATES = [0, 120, 60, 30];

  const THEMES = [
    { groundColor: "#18181F", dotColorA: "#6898D4", dotColorB: "#9478D0" },
    { groundColor: "#F0EFF4", dotColorA: "#3A6AA8", dotColorB: "#6A4EA8" },
  ];

  const settings = {
    theme: 0,
    dotGrid: 10,
    cloudSpeed: 100,
    frameRate: 0,
    ...THEMES[0],
  };

  const query = new URLSearchParams(location.search);
  const screen = document.getElementById("screen");
  const field = Field.create(screen, { preserveDrawingBuffer: query.has("manual") });

  let colours = null;
  let cloudTime = 0;
  let cloudPeriod = CLOUD_TIME_PERIOD;
  let cloudRate = CLOUD_RATE;
  let paused = false;
  let lastFrame = 0;

  function applyColours() {
    const palette = THEMES[settings.theme] || settings;
    colours = {
      ground: Colour.channels(palette.groundColor),
      hueA: Colour.channels(palette.dotColorA),
      hueB: Colour.channels(palette.dotColorB),
    };
    document.body.style.background = palette.groundColor;
  }

  function applyLayout() {
    const scale = query.has("manual") ? 1 : window.devicePixelRatio || 1;
    screen.width = Math.max(1, Math.round(window.innerWidth * scale));
    screen.height = Math.max(1, Math.round(window.innerHeight * scale));
    field.resize(Field.computeLayout(screen.width, screen.height, settings.dotGrid));
  }

  function step(dt) {
    cloudTime = (cloudTime + dt * cloudRate * (settings.cloudSpeed / 100)) % cloudPeriod;
    const clock = { time: cloudTime, period: cloudPeriod, shimmer: 0, shimmerSeconds: 60 };
    field.render(clock, 0, colours, null);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const rate = FRAME_RATES[settings.frameRate] || 0;
    if (paused || (rate && now - lastFrame < 1000 / rate - 1)) return;
    const dt = Math.min((now - lastFrame) / 1000, LONGEST_STEP);
    lastFrame = now;
    step(dt);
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
})();
