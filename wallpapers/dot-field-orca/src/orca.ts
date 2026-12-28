// The body of an orca: a round trunk with flippers, a back fin and flukes, coloured and lit, and seen from
// straight above. Lengths are shares of the body's length, and along it 0 is the nose and 1 the tail.
import { channels, mix } from "../../../shared/web/colour.ts";
import type { RgbChannels } from "../../../shared/web/types.ts";
import { MOON, orcas } from "./dance.ts";
import { surface } from "./raster.ts";
import { blend, cross, scale, unit } from "./swim.ts";
import type {
  OrcaModel,
  OrcaPart,
  OrcaPose,
  OrcaSpec,
  Rasterizer,
  SceneConfig,
  SkinFn,
  SpineFrame,
  SurfaceMesh,
  Vec3,
  ViewTransform,
} from "./types.ts";

// How deep the sand of the shallow scenes lies, and how far a shadow falls aside for each unit of depth.
const SAND = -0.38;
const SLANT = 0.17;
// How far above the water the eye is, which makes a leaping orca look bigger.
const EYE = 0.85;

type ProfileRow = readonly [number, number, number];
type BlackRow = readonly [number, number];

// Half the width and half the height of the trunk.
const TRUNK: readonly ProfileRow[] = [
  [0, 0, 0],
  [0.008, 0.026, 0.022],
  [0.03, 0.046, 0.04],
  [0.07, 0.066, 0.06],
  [0.13, 0.086, 0.08],
  [0.22, 0.103, 0.1],
  [0.33, 0.109, 0.108],
  [0.44, 0.104, 0.104],
  [0.54, 0.091, 0.094],
  [0.64, 0.072, 0.08],
  [0.74, 0.05, 0.064],
  [0.84, 0.03, 0.048],
  [0.92, 0.019, 0.034],
  [1, 0.014, 0.016],
];
// Each fin as [share of its span, front edge, back edge].
const FLIPPER: readonly ProfileRow[] = [
  [0, 0, 0.062],
  [0.25, 0.002, 0.08],
  [0.5, 0.008, 0.092],
  [0.75, 0.024, 0.093],
  [0.92, 0.048, 0.084],
  [1, 0.066, 0.07],
];
const BACK_FIN: readonly ProfileRow[] = [
  [0, 0, 0.13],
  [0.3, 0.036, 0.122],
  [0.6, 0.075, 0.125],
  [0.85, 0.112, 0.138],
  [1, 0.143, 0.148],
];
const FLUKE: readonly ProfileRow[] = [
  [0, -0.055, 0.008],
  [0.12, -0.042, 0.03],
  [0.35, -0.012, 0.044],
  [0.6, 0.022, 0.053],
  [0.82, 0.052, 0.067],
  [1, 0.084, 0.087],
];
// How far down each side the black of the back reaches, in degrees round from the top. It dips over the
// chin and chest, and sweeps up into the white patch on each flank.
const BLACK: readonly BlackRow[] = [
  [0, 105],
  [0.08, 108],
  [0.16, 124],
  [0.24, 145],
  [0.36, 152],
  [0.48, 138],
  [0.57, 116],
  [0.65, 90],
  [0.71, 70],
  [0.76, 60],
  [0.785, 74],
  [0.81, 125],
  [0.87, 152],
  [0.93, 181],
  [1, 181],
];
const BODY = 0;
const WHITE = 1;
const SADDLE = 2;
const FLIPPERS = 3;
const FIN = 4;

function between(table: readonly (readonly number[])[], share: number, column: number): number {
  let i = 1;
  while (i < table.length - 1 && table[i][0] < share) i++;
  const from = table[i - 1];
  const to = table[i];
  const u = (share - from[0]) / (to[0] - from[0]);
  return from[column] + (to[column] - from[column]) * u;
}

// Which colour the trunk has at a share of its length and an angle from the top.
function skin(s: number, degrees: number): number {
  const inside = (middle: number, long: number, top: number, wide: number): boolean =>
    ((s - middle) / long) ** 2 + ((degrees - top) / wide) ** 2 < 1;
  if (degrees > between(BLACK, s, 1)) return WHITE;
  // The eye patch slants down towards the nose.
  if (inside(0.158, 0.058, 57 - 130 * (s - 0.158), 14)) return WHITE;
  // The grey saddle opens forwards round the back of the fin.
  if (inside(0.565, 0.08, 0, 62) && !inside(0.515, 0.062, 0, 24)) return SADDLE;
  return BODY;
}

const SKIN_LONG = 256;
const SKIN_ROUND = 90;
const SKIN = new Uint8Array(SKIN_LONG * SKIN_ROUND);
for (let i = 0; i < SKIN.length; i++) {
  const row = i % SKIN_ROUND;
  SKIN[i] = skin(((i - row) / SKIN_ROUND + 0.5) / SKIN_LONG, ((row + 0.5) / SKIN_ROUND) * 180);
}
const trunkSkin: SkinFn = (s, round) =>
  SKIN[
    Math.min(SKIN_LONG - 1, Math.floor(s * SKIN_LONG)) * SKIN_ROUND +
      Math.min(SKIN_ROUND - 1, Math.floor(Math.abs(round) * SKIN_ROUND))
  ];

const sum = (place: Vec3, ...parts: [number, Vec3][]): Vec3 =>
  parts.reduce((total, [amount, way]) => blend(1, total, amount, way), place);

interface BodyFrame extends SpineFrame {
  place: Vec3;
}

// The place and directions of the body at a share of its length.
function framer({ points, frames }: OrcaPose): (s: number) => BodyFrame {
  const last = frames.length - 1;
  return (s: number): BodyFrame => {
    const spot = s * points.length - s;
    const i = Math.min(points.length - 2, Math.floor(spot));
    const u = spot - i;
    const place = blend(1 - u, points[i], u, points[i + 1]);
    // Directions belong to the middle of each piece between two joints.
    const near = Math.min(last, Math.max(0, spot - 0.5));
    const j = Math.min(last - 1, Math.floor(near));
    const turn = (name: keyof SpineFrame): Vec3 =>
      blend(1 - near + j, frames[j][name], near - j, frames[j + 1][name]);
    return { place, forward: turn("forward"), right: turn("right"), up: turn("up") };
  };
}

interface KeptSurfaces {
  trunk: SurfaceMesh;
  fins: SurfaceMesh[];
}

// The surfaces of each orca, kept from frame to frame.
const kept = new Map<OrcaSpec, KeptSurfaces>(
  orcas.map((orca) => [
    orca,
    {
      trunk: surface(38, 21),
      fins: Array.from({ length: 10 }, () => surface(7, 5)),
    },
  ]),
);

// Fills a surface: `along` takes how far down the rows it is and returns what gives the place, the
// outward direction, u and v at each share of that row. The rows of a `round` surface close on
// themselves.
function shape(
  mesh: SurfaceMesh,
  round: boolean,
  along: (row: number) => (col: number) => [Vec3, Vec3, number, number],
): void {
  const { rows, cols, place, nx, ny, nz } = mesh;
  for (let row = 0; row < rows; row++) {
    const across = along(row / (rows - 1));
    for (let col = 0; col < cols; col++) {
      const i = row * cols + col;
      const [spot, out, u, v] = across(col / (cols - 1));
      place[3 * i] = spot[0];
      place[3 * i + 1] = spot[1];
      place[3 * i + 2] = spot[2];
      nx[i] = out[0];
      ny[i] = out[1];
      nz[i] = out[2];
      mesh.u[i] = u;
      mesh.v[i] = v;
    }
  }
  // Which way each corner faces follows from its neighbours, on the outward side.
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const i = row * cols + col;
      const down = 3 * (Math.min(rows - 1, row + 1) * cols + col);
      const upper = 3 * (Math.max(0, row - 1) * cols + col);
      const last = cols - 1;
      const next = 3 * (row * cols + (col < last ? col + 1 : round ? 1 : last));
      const before = 3 * (row * cols + (col > 0 ? col - 1 : round ? last - 1 : 0));
      const ax = place[down] - place[upper];
      const ay = place[down + 1] - place[upper + 1];
      const az = place[down + 2] - place[upper + 2];
      const bx = place[next] - place[before];
      const by = place[next + 1] - place[before + 1];
      const bz = place[next + 2] - place[before + 2];
      const x = ay * bz - az * by;
      const y = az * bx - ax * bz;
      const z = ax * by - ay * bx;
      const long = Math.hypot(x, y, z);
      if (long < 1e-12) continue;
      const outside = x * nx[i] + y * ny[i] + z * nz[i] < 0 ? -1 : 1;
      nx[i] = (outside * x) / long;
      ny[i] = (outside * y) / long;
      nz[i] = (outside * z) / long;
    }
  }
}

// An orca in the pose of this moment, as its surfaces with which colour is where on each.
export function model(body: OrcaPose): OrcaModel {
  const frame = framer(body);
  const { orca, scull, quick, turning } = body;
  const { size } = orca;
  const plump = orca.calf ? 1.1 : 1;
  const surfaces = kept.get(orca);
  if (!surfaces) throw new Error("Unknown orca spec");
  const { trunk, fins } = surfaces;

  shape(trunk, true, (row) => {
    // Rows lie closer together at the head, where the shape changes fastest.
    const s = row ** 1.35;
    const { place, right, up } = frame(s);
    const wide = between(TRUNK, s, 1) * plump * size;
    const high = between(TRUNK, s, 2) * plump * size;
    return (col) => {
      const angle = (2 * col - 1) * Math.PI;
      const [across, over] = [Math.sin(angle), Math.cos(angle)];
      return [
        sum(place, [wide * across, right], [high * over, up]),
        blend(across, right, over, up),
        s,
        2 * col - 1,
      ];
    };
  });
  const parts: OrcaPart[] = [[trunk, trunkSkin]];

  // Both faces of a fin that grows from `root` along `span`, its front edge towards `forward`.
  function fin(
    outline: readonly ProfileRow[],
    root: Vec3,
    span: Vec3,
    forward: Vec3,
    long: number,
    thick: number,
    skinOf: SkinFn,
  ): void {
    const face = cross(span, forward);
    for (const side of [1, -1]) {
      const mesh = fins[parts.length - 1];
      const outward = scale(side, face);
      shape(mesh, false, (row) => {
        const front = between(outline, row, 1);
        const back = between(outline, row, 2);
        const start = sum(root, [row * long * size, span]);
        return (col) => {
          const bulge =
            thick * Math.sin(Math.PI * Math.min(1, 0.08 + 0.92 * col)) * (1 - 0.7 * row);
          const behind = front + (back - front) * col;
          return [
            sum(start, [-behind * size, forward], [bulge * size, outward]),
            outward,
            row,
            side,
          ];
        };
      });
      parts.push([mesh, skinOf]);
    }
  }

  const chest = frame(0.235);
  for (const side of [1, -1]) {
    // The flippers steer: spread when it drifts, swept back when it sprints, and the one inside a turn
    // reaches out further.
    const sweep = 0.42 + 0.55 * quick + 0.3 * Math.tanh(side * turning);
    const droop = 0.5 + 0.16 * Math.sin(scull + side * 0.5) - 0.2 * quick;
    const out = blend(side * Math.cos(droop), chest.right, -Math.sin(droop), chest.up);
    const span = blend(Math.cos(sweep), out, -Math.sin(sweep), chest.forward);
    const forward = blend(Math.cos(sweep), chest.forward, Math.sin(sweep), out);
    const root = sum(
      chest.place,
      [side * 0.076 * plump * size, chest.right],
      [-0.05 * plump * size, chest.up],
    );
    fin(FLIPPER, root, span, forward, orca.calf ? 0.17 : 0.19, 0.014, () => FLIPPERS);
  }
  const back = frame(0.37);
  const tall = orca.calf ? 0.085 : 0.115;
  fin(
    BACK_FIN,
    sum(back.place, [0.09 * plump * size, back.up]),
    back.up,
    back.forward,
    tall,
    0.013,
    () => FIN,
  );
  const tail = frame(1);
  for (const side of [1, -1]) {
    const span = scale(side, tail.right);
    // Underneath it is white inside a dark edge. cross(span, forward) points down on one side and up
    // on the other.
    fin(FLUKE, tail.place, span, tail.forward, 0.155, 0.012, (u, face) =>
      side * face < 0 && u < 0.72 ? WHITE : BODY,
    );
  }
  return { orca, parts, pivot: body.points[12] };
}

// Puts every corner on the picture. `move` shifts a place first, for shadows.
function project(
  { parts, pivot }: OrcaModel,
  view: ViewTransform,
  fine: number,
  move: (z: number) => number,
): void {
  const [zeroX, zeroY] = view.place(0, 0);
  const [eastX, eastY] = view.place(1, 0);
  const [northX, northY] = view.place(0, 1);
  for (const [mesh] of parts) {
    for (let i = 0; i < mesh.z.length; i++) {
      const height = mesh.place[3 * i + 2];
      const near = EYE / (EYE - height);
      const x = pivot[0] + (mesh.place[3 * i] - pivot[0]) * near;
      const y = pivot[1] + (mesh.place[3 * i + 1] - pivot[1]) * near;
      const aside = move(height) * view.unit;
      mesh.x[i] = (zeroX + (eastX - zeroX) * x + (northX - zeroX) * y + aside) * fine;
      mesh.y[i] = (zeroY + (eastY - zeroY) * x + (northY - zeroY) * y + aside) * fine;
      mesh.z[i] = height;
    }
  }
}

// Draws the shadows of the orcas. On sand they always show, and come closer to an orca the deeper it
// swims; on deep water only what is out of it casts one, on the surface.
export function drawShadows(
  ctx: CanvasRenderingContext2D,
  raster: Rasterizer,
  view: ViewTransform,
  models: readonly OrcaModel[],
  scene: SceneConfig,
  shallow: boolean,
): void {
  raster.clear();
  const colour = channels(scene.shadow);
  const floor = shallow ? SAND : 0;
  for (const orca of models) {
    project(orca, view, raster.scale(), (z) => SLANT * (z - floor));
    for (const [mesh] of orca.parts) {
      if (!mesh.z.some((z) => z > floor)) continue;
      raster.fill(mesh, 1, (ink, z) => {
        ink[0] = colour[0];
        ink[1] = colour[1];
        ink[2] = colour[2];
        ink[3] = z > floor ? 1 : 0;
      });
    }
  }
  raster.show(ctx, null);
}

// The colours of an orca, in the order of the parts above. A young calf's white has a warm tint and its
// saddle barely shows.
function palette(scene: SceneConfig, calf: boolean): RgbChannels[] {
  const white = calf ? mix(scene.white, "#FFB46B", 0.2) : scene.white;
  const saddle = calf ? mix(scene.saddle, scene.body, 0.45) : scene.saddle;
  return [scene.body, white, saddle, scene.flipper, scene.fin].map(channels);
}

export function draw(
  ctx: CanvasRenderingContext2D,
  raster: Rasterizer,
  view: ViewTransform,
  models: readonly OrcaModel[],
  scene: SceneConfig,
): void {
  raster.clear();
  const rim = channels(scene.rim);
  models.forEach((orcaModel, which) => {
    const { orca, parts, pivot } = orcaModel;
    project(orcaModel, view, raster.scale(), () => 0);
    const colours = palette(scene, orca.calf);
    // Light comes from above and from the side of the moon, also where no moon is drawn. Close to the
    // moon the side fades, so that the light does not flip as an orca crosses it.
    const [sideX, sideY] = unit([MOON.x - pivot[0], MOON.y - pivot[1], 0.16]);
    const light = unit([0.75 * sideX, 0.75 * sideY, 0.8]);
    const shine = unit([light[0], light[1], light[2] + 1]);
    for (const [mesh, skinOf] of parts) {
      raster.fill(mesh, which + 1, (ink, z, x, y, up, u, v) => {
        const long = Math.sqrt(x * x + y * y + up * up) || 1;
        const colour = skinOf(u, v);
        const facing = Math.max(0, (x * light[0] + y * light[1] + up * light[2]) / long);
        const lit = colour === WHITE ? 0.88 + 0.2 * facing : 0.52 + 0.72 * facing;
        const edge = 1 - Math.max(0, up / long);
        const side = Math.max(0, (x * sideX + y * sideY) / long);
        const gloss = Math.max(0, (x * shine[0] + y * shine[1] + up * shine[2]) / long) ** 20;
        const glow = Math.min(
          0.85,
          scene.sideLight * edge ** 1.3 * side + 0.08 * edge + (colour === WHITE ? 0 : 0.2 * gloss),
        );
        for (let k = 0; k < 3; k++) {
          const shaded = colours[colour][k] * lit;
          ink[k] = Math.min(1, shaded + (rim[k] - shaded) * glow);
        }
        // The deeper a part is, the more the water hides it.
        ink[3] = z > 0 ? 1 : Math.max(0.3, Math.exp(2.3 * z));
      });
    }
  });
  raster.show(ctx, channels(scene.outline));
}
