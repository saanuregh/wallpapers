// The dot field. Two WebGL passes: the background (clouds by default) is computed once per dot into
// a small texture, then the screen pass draws one square dot per cell, coloured from that texture
// with the overlay layer (a 2D canvas, one pixel per dot) blended on top.
import type {
  BackgroundProgram,
  FieldClock,
  FieldColours,
  FieldLayout,
  FieldRenderOptions,
  GridExport,
} from "./types.ts";

const VERTEX = "attribute vec2 corner; void main() { gl_Position = vec4(corner, 0.0, 1.0); }";

// What every background shader starts with: the clock and base colours, looping noise, the dither
// threshold, grain and the twinkling stars.
const BACKGROUND_HELPERS = `
  precision highp float;
  uniform vec2 grid;
  uniform float time, time_period, shimmer, shimmer_seconds;
  uniform vec3 ground, hueA, hueB, star_colour;
  // The share of dots that are stars.
  const float STAR_SHARE = 0.007;

  vec3 gradient(vec3 corner) {
    // The half keeps a whole number clear of the wrap, where a driver's rounding could miss it.
    corner.z = floor(mod(corner.z + 0.5, time_period));
    vec3 p = fract(corner * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.xxy + p.yxx) * p.zyx) * 2.0 - 1.0;
  }
  float noise(vec3 p) {
    vec3 i = floor(p);
    // Not fract(p): drivers may shorten fract(x + 11.0) to fract(x), which no longer matches floor(p)
    // where x is a hair below zero, and draws a seam there.
    vec3 f = p - i;
    vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    vec2 o = vec2(0.0, 1.0);
    return mix(
      mix(mix(dot(gradient(i + o.xxx), f - o.xxx), dot(gradient(i + o.yxx), f - o.yxx), u.x),
          mix(dot(gradient(i + o.xyx), f - o.xyx), dot(gradient(i + o.yyx), f - o.yyx), u.x), u.y),
      mix(mix(dot(gradient(i + o.xxy), f - o.xxy), dot(gradient(i + o.yxy), f - o.yxy), u.x),
          mix(dot(gradient(i + o.xyy), f - o.xyy), dot(gradient(i + o.yyy), f - o.yyy), u.x), u.y),
      u.z);
  }
  float bayer2(vec2 a) { a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
  float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a); }
  float bayer8(vec2 a) { return bayer4(0.5 * a) * 0.25 + bayer2(a); }
  float grain(vec2 cell) {
    vec3 p = fract(vec3(cell.xyx) * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z) - 0.5;
  }

  // How brightly the star in a cell shines now, or 0 for the many cells with no star. Each
  // star twinkles a whole number of times per shimmer cycle, so the cycle repeats without a seam.
  float star(vec2 cell) {
    float pick = grain(cell) + 0.5;
    if (pick > STAR_SHARE) return 0.0;
    float kind = fract(pick * 7919.0);
    float twinkles = floor(shimmer_seconds * (0.12 + 0.3 * kind) + 0.5);
    return pow(0.5 + 0.5 * sin(6.2832 * (shimmer * twinkles + fract(pick * 4733.0))), 6.0);
  }`;

const CLOUDS = `
  uniform float magic, ribbon_strength, audio_level;
  uniform vec3 ribbon_colour, ribbon_colour_b;
  // Clouds are this many times wider than tall.
  const float STRETCH = 2.2;
  // Half the width of a ribbon in units of its noise.
  const float RIBBON_WIDTH = 0.03;

  void main() {
    vec2 cell = vec2(gl_FragCoord.x - 0.5, grid.y - gl_FragCoord.y - 0.5);
    vec2 screen = cell / grid.y;
    vec2 p = vec2(screen.x / STRETCH, screen.y);
    float broad = noise(vec3(p * 2.2, time))
      + 0.66 * noise(vec3(p * 4.4 + 7.0, time + 31.0))
      + 0.44 * noise(vec3(p * 8.8 + 13.0, time + 57.0));
    float detail = noise(vec3(p * 18.0 + 3.0, time + 90.0))
      + 0.66 * noise(vec3(p * 36.0 + 5.0, time + 120.0));
    float clouds = pow(clamp(0.5 + 0.36 * (4.6 * broad + 0.45 * 3.0 * detail), 0.0, 1.0), 1.5);
    float density = clamp(clouds * mix(1.0, 0.85, screen.y) * (1.0 + 0.16 * audio_level) + 0.2 * grain(cell), 0.0, 1.0);
    float tint = clamp(0.5 + 2.4 * noise(vec3(p * 1.5 + 40.0, time + 200.0)), 0.0, 1.0);
    vec3 hue = mix(hueA, hueB, tint);

    // Two ribbons of aurora wind through the field where a slow noise crosses a level. Each is
    // a bright core inside a faint, rippling veil, and its colour drifts along its length.
    float flow = noise(vec3(p * vec2(1.3, 2.6) + 70.0, time + 300.0));
    float ripple = noise(vec3(p * vec2(3.0, 1.2) + 20.0, time * 2.0 + 500.0));
    float near = abs(flow - 0.08 - 0.05 * ripple);
    float far = abs(flow + 0.17 + 0.04 * ripple);
    float core = max(smoothstep(RIBBON_WIDTH, 0.0, near), 0.7 * smoothstep(RIBBON_WIDTH, 0.0, far));
    float veil = max(smoothstep(4.0 * RIBBON_WIDTH, 0.0, near), 0.7 * smoothstep(4.0 * RIBBON_WIDTH, 0.0, far));
    float ribbon = magic * ribbon_strength * (1.0 + 0.35 * audio_level) * max(0.85 * core, 0.4 * veil * (0.65 + 0.35 * ripple * 3.0));
    ribbon = clamp(ribbon, 0.0, 1.0);
    float drift = 0.5 + 0.5 * sin(p.x * 9.0 + flow * 18.0 + 6.2832 * shimmer);
    density = max(density, ribbon);
    hue = mix(hue, mix(ribbon_colour, ribbon_colour_b, drift), min(1.0, 1.3 * ribbon));

    float threshold = bayer8(cell) + 1.0 / 128.0;
    float lit = smoothstep(threshold - 0.012, threshold + 0.012, density);
    vec3 dot_colour = mix(ground, hue, clamp(0.7 + 0.3 * density + 0.15 * audio_level, 0.0, 1.0));

    // A star at its brightest also lights the four dots round it, as a glint.
    float glint = max(
      max(star(cell + vec2(1.0, 0.0)), star(cell - vec2(1.0, 0.0))),
      max(star(cell + vec2(0.0, 1.0)), star(cell - vec2(0.0, 1.0))));
    float shine = magic * max(star(cell), 0.55 * smoothstep(0.7, 1.0, glint));
    gl_FragColor = vec4(mix(dot_colour, star_colour, shine), max(lit, shine));
  }`;

const DOTS = `
  precision highp float;
  uniform vec2 resolution, grid;
  uniform float cell, dot_size, kitty_dot_size;
  uniform vec3 ground;
  uniform sampler2D clouds, kitty;
  void main() {
    vec2 pixel = vec2(gl_FragCoord.x - 0.5, resolution.y - gl_FragCoord.y - 0.5);
    vec2 index = floor(pixel / cell);
    vec2 inside = pixel - index * cell;
    vec3 colour = ground;
    vec2 uv = vec2((index.x + 0.5) / grid.x, 1.0 - (index.y + 0.5) / grid.y);
    vec4 cat = texture2D(kitty, uv);
    // The kitty's dots are larger, so it reads as solid against the clouds.
    float size = mix(dot_size, kitty_dot_size, cat.a);
    if (inside.x < size && inside.y < size) {
      vec4 cloud = texture2D(clouds, uv);
      colour = mix(mix(ground, cloud.rgb, cloud.a), cat.rgb, cat.a);
    }
    gl_FragColor = vec4(colour, 1.0);
  }`;

const CLOUD_UNIFORMS = [
  "magic",
  "ribbon_colour",
  "ribbon_colour_b",
  "ribbon_strength",
  "audio_level",
];

function compile(gl: WebGLRenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("Failed to allocate WebGL shader");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(`shader failed to compile: ${gl.getShaderInfoLog(shader)}`);
  }
  return shader;
}

function program(
  gl: WebGLRenderingContext,
  fragment: string,
  uniformNames: string[],
): { linked: WebGLProgram; uniforms: Record<string, WebGLUniformLocation | null> } {
  const linked = gl.createProgram();
  if (!linked) throw new Error("Failed to allocate WebGL program");
  gl.attachShader(linked, compile(gl, gl.VERTEX_SHADER, VERTEX));
  gl.attachShader(linked, compile(gl, gl.FRAGMENT_SHADER, fragment));
  gl.bindAttribLocation(linked, 0, "corner");
  gl.linkProgram(linked);
  if (!gl.getProgramParameter(linked, gl.LINK_STATUS)) {
    throw new Error(`shaders failed to link: ${gl.getProgramInfoLog(linked)}`);
  }
  const uniforms: Record<string, WebGLUniformLocation | null> = {};
  for (const name of uniformNames) uniforms[name] = gl.getUniformLocation(linked, name);
  return { linked, uniforms };
}

function createTexture(gl: WebGLRenderingContext): WebGLTexture {
  const created = gl.createTexture();
  if (!created) throw new Error("Failed to allocate WebGL texture");
  gl.bindTexture(gl.TEXTURE_2D, created);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return created;
}

export function computeLayout(width: number, height: number, dotGrid = 10): FieldLayout {
  const cell = Math.max(3, Math.round((dotGrid * height) / 2160));
  const cols = Math.ceil(width / cell);
  const rows = Math.ceil(height / cell);
  const dot = Math.max(1, Math.round(cell * 0.6));
  return { cols, rows, cell, dot };
}

export interface DotFieldHandle {
  resize(next: FieldLayout): void;
  render(
    clock: FieldClock,
    magic: number,
    colours: FieldColours,
    overlayCanvas?: HTMLCanvasElement | null,
    renderOptions?: FieldRenderOptions,
  ): void;
  readGrid(overlayCtx: CanvasRenderingContext2D, colours: FieldColours): GridExport;
}

export interface CreateFieldOptions {
  preserveDrawingBuffer?: boolean;
  background?: BackgroundProgram;
}

export function createField(
  canvas: HTMLCanvasElement,
  options: CreateFieldOptions = {},
): DotFieldHandle {
  const ctx = canvas.getContext("webgl", {
    alpha: false,
    antialias: false,
    depth: false,
    preserveDrawingBuffer: Boolean(options.preserveDrawingBuffer),
  });
  if (!ctx) throw new Error("WebGL is not available");
  const gl: WebGLRenderingContext = ctx;

  const background = options.background ?? { shader: CLOUDS, uniforms: CLOUD_UNIFORMS };
  const cloudPass = program(gl, BACKGROUND_HELPERS + background.shader, [
    ...background.uniforms,
    "grid",
    "time",
    "time_period",
    "shimmer",
    "shimmer_seconds",
    "ground",
    "hueA",
    "hueB",
    "star_colour",
  ]);
  const dotPass = program(gl, DOTS, [
    "resolution",
    "grid",
    "cell",
    "dot_size",
    "kitty_dot_size",
    "ground",
    "clouds",
    "kitty",
  ]);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const cloudTexture = createTexture(gl);
  const overlayTexture = createTexture(gl);
  const emptyTexture = createTexture(gl);
  gl.bindTexture(gl.TEXTURE_2D, emptyTexture);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    1,
    1,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    new Uint8Array([0, 0, 0, 0]),
  );

  const cloudTarget = gl.createFramebuffer();
  let layout: FieldLayout = { cols: 1, rows: 1, cell: 10, dot: 6 };
  let cloudReadBuf: Uint8Array | null = null;
  let cloudFlippedBuf: Uint8Array | null = null;
  let gridPacket = new Uint8Array(4);

  const kittyDotSize = ({ kittyDotFill }: FieldColours): number =>
    kittyDotFill ? Math.round(layout.cell * kittyDotFill) : layout.dot;

  function resize(next: FieldLayout): void {
    layout = next;
    gl.bindTexture(gl.TEXTURE_2D, cloudTexture);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      layout.cols,
      layout.rows,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      null,
    );
    gl.bindFramebuffer(gl.FRAMEBUFFER, cloudTarget);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, cloudTexture, 0);
  }

  function render(
    clock: FieldClock,
    magic: number,
    colours: FieldColours,
    overlayCanvas: HTMLCanvasElement | null = null,
    renderOptions: FieldRenderOptions = {},
  ): void {
    gl.bindFramebuffer(gl.FRAMEBUFFER, cloudTarget);
    gl.viewport(0, 0, layout.cols, layout.rows);
    gl.useProgram(cloudPass.linked);
    gl.uniform2f(cloudPass.uniforms.grid, layout.cols, layout.rows);
    gl.uniform1f(cloudPass.uniforms.time, clock.time);
    gl.uniform1f(cloudPass.uniforms.time_period, clock.period);
    gl.uniform1f(cloudPass.uniforms.shimmer, clock.shimmer);
    gl.uniform1f(cloudPass.uniforms.shimmer_seconds, clock.shimmerSeconds);
    gl.uniform1f(cloudPass.uniforms.magic, magic);
    gl.uniform3fv(cloudPass.uniforms.star_colour, colours.star ?? colours.ground);
    gl.uniform3fv(cloudPass.uniforms.ribbon_colour, colours.ribbon ?? colours.ground);
    gl.uniform3fv(cloudPass.uniforms.ribbon_colour_b, colours.ribbonB ?? colours.ground);
    gl.uniform1f(cloudPass.uniforms.ribbon_strength, colours.ribbonStrength ?? 0);
    if (cloudPass.uniforms.audio_level) {
      gl.uniform1f(cloudPass.uniforms.audio_level, colours.audioLevel ?? 0);
    }
    gl.uniform3fv(cloudPass.uniforms.ground, colours.ground);
    gl.uniform3fv(cloudPass.uniforms.hueA, colours.hueA);
    gl.uniform3fv(cloudPass.uniforms.hueB, colours.hueB);
    if (renderOptions.setUniforms) renderOptions.setUniforms(gl, cloudPass.uniforms);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    if (renderOptions.gridOnly) return;

    gl.activeTexture(gl.TEXTURE1);
    if (overlayCanvas) {
      gl.bindTexture(gl.TEXTURE_2D, overlayTexture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, overlayCanvas);
    } else {
      gl.bindTexture(gl.TEXTURE_2D, emptyTexture);
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, cloudTexture);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(dotPass.linked);
    gl.uniform2f(dotPass.uniforms.resolution, canvas.width, canvas.height);
    gl.uniform2f(dotPass.uniforms.grid, layout.cols, layout.rows);
    gl.uniform1f(dotPass.uniforms.cell, layout.cell);
    gl.uniform1f(dotPass.uniforms.dot_size, layout.dot);
    gl.uniform1f(dotPass.uniforms.kitty_dot_size, kittyDotSize(colours));
    gl.uniform3fv(dotPass.uniforms.ground, colours.ground);
    gl.uniform1i(dotPass.uniforms.clouds, 0);
    gl.uniform1i(dotPass.uniforms.kitty, 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function readCloudCells(): Uint8Array {
    const size = layout.cols * layout.rows * 4;
    if (!cloudReadBuf || !cloudFlippedBuf || cloudReadBuf.length !== size) {
      cloudReadBuf = new Uint8Array(size);
      cloudFlippedBuf = new Uint8Array(size);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, cloudTarget);
    gl.readPixels(0, 0, layout.cols, layout.rows, gl.RGBA, gl.UNSIGNED_BYTE, cloudReadBuf);
    const rowBytes = layout.cols * 4;
    for (let row = 0; row < layout.rows; row++) {
      const srcRow = layout.rows - 1 - row;
      cloudFlippedBuf.set(
        cloudReadBuf.subarray(srcRow * rowBytes, (srcRow + 1) * rowBytes),
        row * rowBytes,
      );
    }
    return cloudFlippedBuf;
  }

  function readGrid(overlayCtx: CanvasRenderingContext2D, colours: FieldColours): GridExport {
    const cloud = readCloudCells();
    const cat = overlayCtx.getImageData(0, 0, layout.cols, layout.rows).data;
    const count = layout.cols * layout.rows;
    if (gridPacket.length !== count * 4) gridPacket = new Uint8Array(count * 4);
    const [gr, gg, gb] = colours.ground.map((channel) => channel * 255) as [number, number, number];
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
      kittyDotSize: kittyDotSize(colours),
      ground: [Math.round(gr), Math.round(gg), Math.round(gb)],
      cells: gridPacket,
    };
  }

  return { resize, render, readGrid };
}
