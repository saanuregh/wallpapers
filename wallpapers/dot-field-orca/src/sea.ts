// The sea from above. Each kind of water decides how dense and what colour the dots are at a place,
// and all share the moon's reflection, the splashes and the light the orcas leave in the water.
import type { BackgroundProgram } from "../../../shared/web/types.ts";
import { behindNose, LOOP, MOON, orcas, since, splashes } from "./dance.ts";
import type { OrcaSpec, SeaColours, Splash, Vec3, ViewTransform, WaterKind } from "./types.ts";

const SPLASHES = splashes.length;
const RING_SECONDS = 6;
const FOAM_SECONDS = 8;
// The wake of each orca, as a ribbon through this many places along the last seconds of its path.
const WAKE = 20;
const WAKE_SECONDS = 6.5;
// The light behind each orca, as this many soft pools along the last seconds of its path.
const POOLS = 12;
const POOL_SECONDS = 9;

// The kinds of water, as the shader knows them.
const WATERS: Record<WaterKind, number> = { open: 0, dark: 1, sunlitSand: 2, moonlitSand: 3 };
export const isShallow = (water: WaterKind): boolean =>
  water === "sunlitSand" || water === "moonlitSand";
const only = (water: WaterKind): string => `water == ${WATERS[water]}.0`;

const shader = `
  uniform vec2 origin;
  uniform float unit, phase, water, audio_level;
  uniform vec3 moon, moon_colour, foam_colour, deep_colour, wake_colour, wake_colour_b, froth_colour;
  // Each ring is its middle, its radius and how strong it still is.
  uniform vec4 rings[${SPLASHES}];
  // Each patch of foam is the way it lies divided by its length, its length over its width, and how
  // much is left.
  uniform vec4 foams[${SPLASHES}];
  // Each place along a wake is its middle, half its width and its strength.
  uniform vec4 wakes[${2 * WAKE}];
  // Each pool of light is its middle and its strength.
  uniform vec3 pools[${2 * POOLS}];

  // 1 below \`low\`, falling to 0 at \`high\`.
  float fade(float low, float high, float x) { return 1.0 - smoothstep(low, high, x); }

  // One train of swells running along \`way\`: 0 behind a crest, rising to 1 at its leading edge.
  float swell(vec2 p, vec2 way, float count, float passes, float bend, float seed) {
    float warp = noise(vec3(p * 1.25 + seed, time + seed)) + 0.35 * noise(vec3(p * 3.1 - seed, time + 2.0 * seed));
    return fract(dot(p, way) * count + bend * warp - passes * phase);
  }
  // The bright net that light draws on shallow sand: thin lines where slow noise crosses zero.
  float net(vec2 p, float size, float width, float seed) {
    vec2 bent = p + 0.05 * vec2(noise(vec3(p * 5.0 + seed, time * 2.0)), noise(vec3(p * 5.0 - seed, time * 2.0 + 9.0)));
    return fade(0.0, width, abs(noise(vec3(bent * size + seed, time * 3.0 + seed))));
  }

  void main() {
    vec2 cell = vec2(gl_FragCoord.x - 0.5, grid.y - gl_FragCoord.y - 0.5);
    vec2 still = vec2(cell.x - origin.x, origin.y - cell.y) / unit;

    // A splash sends out a ring of small waves that bends whatever lies under it, and leaves foam.
    vec2 bend = vec2(0.0);
    float waves = 0.0, foam = 0.0;
    // Neither is ever quite round.
    vec2 rough = still + 0.045 * vec2(noise(vec3(still * 6.0 + 15.0, time * 2.0)), noise(vec3(still * 6.0 - 35.0, time * 2.0)))
      + 0.02 * vec2(noise(vec3(still * 17.0 + 25.0, time * 2.0)), noise(vec3(still * 17.0 - 45.0, time * 2.0)));
    for (int i = 0; i < ${SPLASHES}; i++) {
      vec4 ring = rings[i];
      vec2 d = rough - ring.xy;
      if (ring.w > 0.0) {
        float away = length(d);
        float ahead = away - ring.z;
        float train = ring.w * exp(-ahead * ahead * (ahead > 0.0 ? 3000.0 : 260.0));
        waves += train * cos(105.0 * ahead);
        bend += d / max(away, 0.01) * train * sin(105.0 * ahead);
      }
      vec4 froth_patch = foams[i];
      vec2 lies = vec2(dot(d, froth_patch.xy), dot(d, vec2(-froth_patch.y, froth_patch.x)) * froth_patch.z);
      foam = max(foam, froth_patch.w * exp(-dot(lies, lies)));
    }
    vec2 p = still + 0.02 * bend;

    // The wake: a soft ribbon from place to place, which widens and thins out behind the tail.
    float ribbon = 0.0, wake_strength = 0.0;
    for (int i = 0; i < ${2 * WAKE - 1}; i++) {
      if (i == ${WAKE - 1}) continue;
      vec4 from = wakes[i], to = wakes[i + 1];
      vec2 way = to.xy - from.xy;
      float u = clamp(dot(still - from.xy, way) / max(dot(way, way), 1e-6), 0.0, 1.0);
      vec4 near = mix(from, to, u);
      vec2 d = (still - near.xy) / near.z;
      float here = near.w * exp(-dot(d, d));
      if (here > ribbon) {
        ribbon = here;
        wake_strength = near.w;
      }
    }

    float light = 0.0;
    float spread = ${only("dark")} ? 38.0 : 85.0;
    for (int i = 0; i < ${2 * POOLS}; i++) {
      vec2 d = p - pools[i].xy;
      light += pools[i].z * exp(-dot(d, d) * spread);
    }
    light = clamp((1.0 - exp(-light)) * (1.0 + 0.35 * audio_level), 0.0, 1.0);

    // Swells come and go along their length, so they read as waves and not as stripes.
    float big = swell(p, vec2(0.36, -0.93), 2.9, 8.0, 1.15, 11.0);
    float strength = clamp(0.55 + 1.5 * noise(vec3(p * vec2(1.3, 1.9) + 60.0, time + 60.0)), 0.0, 1.0);
    float edge = fade(0.985, 1.0, big) * strength;
    float body = pow(big, 2.6) * edge;

    float density;
    vec3 colour;
    float star_share = 0.0;
    if (${only("sunlitSand")} || ${only("moonlitSand")}) {
      // Shallow water over sand, under a net of light: by day the net is the bare sand between the
      // dots of the water, and by night it is what glows.
      float shade = 0.50 + 0.70 * noise(vec3(p * vec2(1.1, 1.6) + 60.0, time + 60.0)) + 0.22 * (body - 0.2);
      float broad = net(p, 6.2, 0.085, 3.0);
      float fine = net(p, 11.0, 0.09, 21.0);
      colour = mix(hueA, hueB, clamp(shade * 1.25 - 0.1, 0.0, 1.0));
      if (${only("sunlitSand")}) {
        density = clamp(shade, 0.22, 0.9) * (1.0 - 0.92 * max(broad, 0.75 * fine));
      } else {
        // The net gathers in pools of moonlight, and round the two, and leaves calm dark water between.
        float pool = clamp(smoothstep(0.38, 0.85, shade) + 0.7 * light, 0.0, 1.0);
        float glow = max(broad, 0.4 * fine) * (0.12 + 0.88 * pool);
        density = max(0.07 + 0.24 * shade, 0.95 * glow) + 0.10 * light;
        colour = mix(mix(colour, foam_colour, 0.9 * glow), wake_colour, 0.35 * light);
      }
    } else {
      vec3 hue = mix(hueA, hueB, clamp(0.5 + 2.4 * noise(vec3(p * 0.9 + 40.0, time + 200.0)), 0.0, 1.0));
      float small = swell(p, vec2(-0.25, -0.97), 8.5, 13.0, 0.9, 37.0);
      float patches = clamp(0.35 + 1.7 * noise(vec3(p * vec2(2.6, 3.4) + 90.0, time + 130.0)), 0.0, 1.0);
      float ripple = pow(small, 4.0) * fade(0.96, 1.0, small) * patches;
      float crest = smoothstep(0.945, 0.975, big) * edge * smoothstep(0.35, 0.75, strength);
      if (${only("open")}) {
        star_share = 1.0;
        density = 0.04 + 0.74 * body + 0.34 * ripple + 0.55 * crest;
        colour = mix(mix(deep_colour, hue, 0.45 + 0.55 * strength), foam_colour, 0.6 * crest);
        // The water lights up a little where the two have just swum.
        density += light * (0.10 + 0.5 * body + 0.35 * ripple);
        colour = mix(colour, wake_colour, 0.55 * light);
      } else {
        // Black water: the swells are there, but only the light of the two shows them.
        float shown = 0.05 * strength + light;
        float form = 0.09 + 1.1 * body + 0.95 * ripple + 1.0 * crest;
        density = form * shown + 0.12 * light * light;
        colour = mix(hue, wake_colour, clamp(1.5 * light, 0.0, 1.0));
        colour = mix(colour, foam_colour, 0.7 * crest * light);
        star_share = 0.6;
      }
    }

    if (moon.z > 0.0) {
      // The moon in the water: the swells push slices of its reflection sideways.
      float slide = noise(vec3(p.x * 1.2, p.y * 30.0, time * 3.0 + 7.0));
      vec2 seen = p - moon.xy + vec2(0.36 * moon.z * slide + 0.07 * moon.z * (big - 0.5), 0.0);
      float away = length(seen) / moon.z;
      float torn = noise(vec3(p.x * 3.0, p.y * 52.0, time * 4.0 + 19.0));
      // It is whole in the middle and breaks into thinner and thinner slices towards its rim.
      float disc = fade(0.97, 1.03, away);
      float slices = smoothstep(-0.16, 0.0, torn + 0.62 * (1.0 - away * away));
      float shine = disc * mix(0.10, clamp(0.94 + 0.5 * slide, 0.6, 1.0), slices);
      float halo = 0.30 * exp(-2.0 * max(0.0, length(p - moon.xy) / moon.z - 1.0));
      float glints = smoothstep(0.12, 0.34, torn) * exp(-2.6 * max(0.0, away - 1.0)) * 0.85;
      float moonlight = max(shine, max(glints * (1.0 - disc), halo * (0.5 + 0.8 * strength)));
      density = max(density, moonlight);
      colour = mix(colour, moon_colour, clamp(max(shine * 1.6, max(glints * 1.5, halo * 2.2)), 0.0, 1.0));
    }

    // The wake shimmers along its length, and turns from one colour to the other as it weakens.
    float ripple_light = 0.75 + 0.9 * noise(vec3(still * vec2(9.0, 13.0), time * 6.0 + 41.0));
    float lit_wake = ribbon * ripple_light * (1.0 + 0.35 * audio_level);
    density = max(density, lit_wake) + 0.25 * min(density, lit_wake);
    colour = mix(colour, mix(wake_colour_b, wake_colour, clamp(1.3 * wake_strength, 0.0, 1.0)), clamp(1.6 * lit_wake, 0.0, 1.0));

    // The crests of a ring catch the light, in broken arcs, and its troughs are calm and dark.
    float arcs = 0.55 + 1.9 * noise(vec3(still * 8.0 + 80.0, time * 3.0));
    float crest_light = min(1.0, 1.5 * max(0.0, waves)) * clamp(arcs, 0.08, 1.0);
    density = max(density * (1.0 - 0.75 * clamp(-waves, 0.0, 1.0)), crest_light);
    colour = mix(colour, foam_colour, clamp(1.3 * crest_light, 0.0, 1.0));

    // Foam is solid at first, then tears into flecks that shrink away.
    float torn_foam = 0.5 + 0.75 * noise(vec3(p * 21.0, time * 4.0 + 51.0)) + 0.55 * noise(vec3(p * 47.0, time * 5.0 + 71.0));
    float froth = smoothstep(1.0 - foam, 1.3 - 0.75 * foam, torn_foam) * smoothstep(0.02, 0.2, foam) * (0.35 + 0.65 * min(1.0, 1.2 * foam));
    // The water it churns up is bright too.
    float churned = min(1.0, foam) * (${only("sunlitSand")} ? 1.3 : 1.0);
    density = max(density, 0.55 * churned);
    colour = mix(colour, foam_colour, 0.6 * churned);
    density = max(density, froth);
    colour = mix(colour, froth_colour, clamp(1.5 * froth, 0.0, 1.0));
    density = clamp(density + (0.09 * grain(cell) + 0.06 * audio_level) * step(0.015, density), 0.0, 1.0);

    float threshold = bayer8(cell) + 1.0 / 128.0;
    float lit = smoothstep(max(threshold - 0.02, 0.0), threshold + 0.02, density);
    // Reflected stars, only on the quiet water between swells.
    float stars = star_share * star(cell) * fade(0.1, 0.3, density);
    gl_FragColor = vec4(mix(mix(ground, colour, 0.6 + 0.4 * density), star_colour, stars), max(lit, stars));
  }`;

export const background: BackgroundProgram = {
  shader,
  uniforms: [
    "origin",
    "unit",
    "phase",
    "water",
    "audio_level",
    "moon",
    "moon_colour",
    "foam_colour",
    "deep_colour",
    "wake_colour",
    "wake_colour_b",
    "froth_colour",
    "rings[0]",
    "foams[0]",
    "wakes[0]",
    "pools[0]",
  ],
};

// The wake at a place the tail passed `age` seconds ago. The water evens out the bends of a path, so
// the older it is the longer the stretch of path it is the middle of.
function wake(
  orca: OrcaSpec,
  view: ViewTransform,
  time: number,
  age: number,
): [number, number, number, number] {
  const reach = Math.min(0.9, 0.6 * age);
  const middle: Vec3 = [0, 0, 0];
  const parts = [-1, -0.6, -0.2, 0.2, 0.6, 1];
  for (const part of parts) {
    const spot = behindNose(orca, time - age + part * reach, 0.98);
    spot.forEach((value, k) => {
      middle[k] += value / parts.length;
    });
  }
  const [x, y] = view.turn(middle[0], middle[1]);
  const { speed } = orca.path.pace(time - age);
  const left = 1 - age / WAKE_SECONDS;
  // Neither a drifting orca nor a deep one leaves much of a wake.
  const strength =
    Math.min(1, (speed / orca.size) * 2.8) * Math.exp(4 * Math.min(0, middle[2] + 0.04));
  return [x, y, orca.size * (0.045 + 0.022 * age), 0.95 * strength * left ** 1.5];
}

// How far the foam of a splash reaches along its heading, and how much of it is left: 0 for none, and
// more than 1 for the solid white of the first moment.
function foamOf(splash: Splash, time: number): { long: number; amount: number } {
  const age = since(time, splash.time);
  if (age > FOAM_SECONDS) return { long: 0, amount: 0 };
  const burst = Math.min(1, age / 0.12) * (1 + 0.7 * Math.exp(-1.4 * age));
  return {
    long: splash.long * (0.45 + 0.55 * (1 - Math.exp(-3.5 * age)) + 0.05 * age),
    amount: burst * (1 - age / FOAM_SECONDS) ** 0.9 * (0.7 + 0.35 * splash.strength),
  };
}

// Foam floats, so it hides the shadows that lie on the sand under it.
export function hideUnderFoam(
  ctx: CanvasRenderingContext2D,
  view: ViewTransform,
  time: number,
): void {
  ctx.globalCompositeOperation = "destination-out";
  for (const splash of splashes) {
    const { long, amount } = foamOf(splash, time);
    if (amount === 0) continue;
    const [x, y] = view.place(splash.x, splash.y);
    const [ahead, aside] = view.turn(splash.dx, splash.dy);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(-aside, ahead));
    ctx.scale(long * view.unit, (long * view.unit * splash.wide) / splash.long);
    const cover = ctx.createRadialGradient(0, 0, 0, 0, 0, 1.6);
    for (const far of [0, 0.4, 0.8, 1.2, 1.6]) {
      const left = far < 1.6 ? Math.min(1, 1.8 * amount * Math.exp(-far * far)) : 0;
      cover.addColorStop(far / 1.6, `rgba(0, 0, 0, ${left})`);
    }
    ctx.fillStyle = cover;
    ctx.fillRect(-1.6, -1.6, 3.2, 3.2);
    ctx.restore();
  }
  ctx.globalCompositeOperation = "source-over";
}

export function setUniforms(
  gl: WebGLRenderingContext,
  uniforms: Record<string, WebGLUniformLocation | null>,
  view: ViewTransform,
  time: number,
  water: WaterKind,
  colours: SeaColours,
  audioLevel = 0,
): void {
  const rings = new Float32Array(SPLASHES * 4);
  const foams = new Float32Array(SPLASHES * 4);
  splashes.forEach((splash, i) => {
    const age = since(time, splash.time);
    const [x, y] = view.turn(splash.x, splash.y);
    const soon = Math.min(1, age / 0.25);
    const left = Math.max(0, 1 - age / RING_SECONDS);
    rings.set([x, y, 0.5 * splash.wide + 0.085 * age, splash.strength * soon * left ** 1.6], i * 4);
    const { long, amount } = foamOf(splash, time);
    if (amount === 0) return;
    const [ahead, aside] = view.turn(splash.dx, splash.dy);
    foams.set([ahead / long, aside / long, splash.long / splash.wide, amount], i * 4);
  });
  const wakes = new Float32Array(2 * WAKE * 4);
  orcas.forEach((orca, which) => {
    for (let i = 0; i < WAKE; i++) {
      const age = (i / (WAKE - 1)) * WAKE_SECONDS;
      wakes.set(wake(orca, view, time, age), (which * WAKE + i) * 4);
    }
  });
  const pools = new Float32Array(2 * POOLS * 3);
  orcas.forEach((orca, which) => {
    for (let i = 0; i < POOLS; i++) {
      const back = i / (POOLS - 1);
      const [px, py] = orca.path.at(time - back * POOL_SECONDS);
      const [x, y] = view.turn(px, py);
      pools.set([x, y, (orca.calf ? 0.55 : 0.8) * (1 - back) ** 1.3], (which * POOLS + i) * 3);
    }
  });
  gl.uniform2f(uniforms.origin, view.x, view.y);
  gl.uniform1f(uniforms.unit, view.unit);
  gl.uniform1f(uniforms.phase, time / LOOP);
  gl.uniform1f(uniforms.water, WATERS[water]);
  gl.uniform1f(uniforms.audio_level, audioLevel);
  const [moonX, moonY] = view.turn(MOON.x, MOON.y);
  gl.uniform3f(uniforms.moon, moonX, moonY, colours.moon ? MOON.radius : 0);
  gl.uniform3fv(uniforms.moon_colour, colours.moon ?? colours.ground);
  gl.uniform3fv(uniforms.foam_colour, colours.foam);
  gl.uniform3fv(uniforms.deep_colour, colours.deep);
  gl.uniform3fv(uniforms.wake_colour, colours.wakeA);
  gl.uniform3fv(uniforms.wake_colour_b, colours.wakeB);
  gl.uniform3fv(uniforms.froth_colour, colours.froth);
  gl.uniform4fv(uniforms["rings[0]"], rings);
  gl.uniform4fv(uniforms["foams[0]"], foams);
  gl.uniform4fv(uniforms["wakes[0]"], wakes);
  gl.uniform3fv(uniforms["pools[0]"], pools);
}
