"use strict";
// Live WebGL version of the standalone Dot Field wallpaper (Lively Wallpaper & browser).
(() => {
  const THEMES = [
    { groundColor: "#18181F", dotColorA: "#6898D4", dotColorB: "#9478D0" },
    { groundColor: "#F0EFF4", dotColorA: "#3A6AA8", dotColorB: "#6A4EA8" },
  ];

  Runner.start({
    settings: {
      theme: 0,
      dotGrid: 10,
      cloudSpeed: 100,
      frameRate: 0,
      ...THEMES[0],
    },
    palette: (settings) => THEMES[settings.theme] || settings,
  });
})();
