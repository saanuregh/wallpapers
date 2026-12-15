"use strict";
// Live WebGL version of the Dot Field OLED wallpaper (Lively Wallpaper & browser).
Runner.start({
  settings: {
    dotColorA: "#6898D4",
    dotColorB: "#9478D0",
    dotGrid: 10,
    cloudSpeed: 100,
    frameRate: 0,
  },
  palette: ({ dotColorA, dotColorB }) => ({ groundColor: "#000000", dotColorA, dotColorB }),
  pixelShift: true,
  thin: 0.3,
});
