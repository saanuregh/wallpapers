// Offline PNG still renderer for Dot Field OLED, reusing Dot Field's renderer on true black.
import {
  type DotFieldPalette,
  type ScriptRenderOptions,
  renderDotField,
} from "../dot-field/render.ts";

const PALETTE: DotFieldPalette = {
  ground: "#000000",
  border: "#353545",
  hues: ["#6898d4", "#9478d0"],
};
// Keep in step with materials/dotfield.json (`constantshadervalues.thin`).
const THIN = 0.3;

// Entrypoint invoked by tools/wallpapers.ts (`still.engine: "script"`).
export function render(options: ScriptRenderOptions): Promise<{ stillPath: string }> {
  return renderDotField({ ...options, palette: PALETTE, thin: THIN });
}
