"use strict";
// Small helpers for "#rrggbb" colours.
const Colour = (() => {
  // The red, green and blue of a colour, each from 0 to 1.
  function channels(hex) {
    return [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16) / 255);
  }

  // The colour `amount` of the way from hexA to hexB.
  function mix(hexA, hexB, amount) {
    const a = channels(hexA);
    const b = channels(hexB);
    const blended = a.map((value, i) => Math.round((value + (b[i] - value) * amount) * 255));
    return "#" + blended.map((value) => value.toString(16).padStart(2, "0")).join("");
  }

  function isDark(hex) {
    const [red, green, blue] = channels(hex);
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue < 0.5;
  }

  return { channels, mix, isDark };
})();
