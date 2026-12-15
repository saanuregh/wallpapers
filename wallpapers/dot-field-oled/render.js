// Renders Dot Field OLED stills and MP4 loops with Dot Field's renderer.
import { renderDotField } from "../dot-field/render.js";

const PALETTE = { ground: "#000000", border: "#353545", hues: ["#6898d4", "#9478d0"] };
// Stronger compression smears the dots into the gaps, which then no longer stay black.
const CRF = 4;
// Keep in step with js/main.js.
const THIN = 0.3;

// Entrypoint invoked by tools/wallpapers.js (`engine: "script"`).
export function render(options) {
  return renderDotField({ ...options, palette: PALETTE, crf: CRF, thin: THIN });
}
