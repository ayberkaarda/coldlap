/** The kart, built from flat faces. x forward, y right, z up, in metres. Nobody sits in it. */

import type { Spot } from "./camera.ts";
import type { Colour } from "./maths.ts";

export interface Face {
  readonly corners: readonly Spot[];
  readonly colour: Colour;
  readonly middle: Spot;
  /** Points away from the part that the face belongs to. */
  readonly normal: Spot;
  /** Edge of a square with the same area. Small faces are left out in the distance. */
  readonly size: number;
  /** Seen from both sides, such as the rim of the steering wheel. */
  readonly open: boolean;
  /** Draws the face earlier or later than its distance says. */
  readonly bias: number;
  /** All corners of the closed part that the face belongs to. `null` if light falls through it. */
  readonly body: readonly Spot[] | null;
}

interface Plate {
  readonly corners: readonly Spot[];
  readonly colour: Colour;
  readonly open?: boolean;
  readonly bias?: number;
}

const FRAME: Colour = [46, 49, 54];
const BLACK: Colour = [30, 32, 36];
const STEEL: Colour = [176, 182, 188];
const WHITE: Colour = [240, 240, 236];
const SEAT: Colour = [42, 45, 51];
const CUSHION: Colour = [66, 70, 78];
const TYRE: Colour = [38, 40, 44];
const TYRE_SIDE: Colour = [34, 36, 40];
const SENSOR_BOX: Colour = [226, 228, 228];
const TURN = 2 * Math.PI;

const subtract = (a: Spot, b: Spot): Spot => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Spot, b: Spot): Spot => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const dot = (a: Spot, b: Spot) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const scaled = (a: Spot, by: number): Spot => [a[0] * by, a[1] * by, a[2] * by];
const lengthOf = (a: Spot) => Math.hypot(a[0], a[1], a[2]);

function middleOf(spots: readonly Spot[]): Spot {
  const sum = spots.reduce<Spot>((a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], [0, 0, 0]);
  return scaled(sum, 1 / spots.length);
}

/** Turns the plates of one part into faces that know their outer side. */
function part(plates: readonly Plate[], closed = true): Face[] {
  const spots = plates.flatMap((plate) => plate.corners);
  const centre = middleOf(spots);
  const body = closed ? spots : null;
  return plates.map(({ corners, colour, open = false, bias = 0 }) => {
    const middle = middleOf(corners);
    const first = corners[0]!;
    let area: Spot = [0, 0, 0];
    for (let i = 1; i + 1 < corners.length; i++) {
      const piece = cross(subtract(corners[i]!, first), subtract(corners[i + 1]!, first));
      area = [area[0] + piece[0], area[1] + piece[1], area[2] + piece[2]];
    }
    const size = lengthOf(area);
    const normal = scaled(area, 1 / (size || 1));
    const outside = open ? normal[2] : dot(subtract(middle, centre), normal);
    return {
      corners,
      colour,
      middle,
      normal: outside < 0 ? scaled(normal, -1) : normal,
      size: Math.sqrt(size / 2),
      open,
      bias,
      body,
    };
  });
}

type Quad = readonly [Spot, Spot, Spot, Spot];

/** A body between a lower and an upper quadrilateral. */
function block(low: Quad, high: Quad, colour: Colour): Face[] {
  const sides = [0, 1, 2, 3].map((i): Plate => {
    const j = (i + 1) % 4;
    return { corners: [low[i]!, low[j]!, high[j]!, high[i]!], colour };
  });
  return part([{ corners: high, colour }, { corners: low, colour }, ...sides]);
}

type Range = readonly [from: number, to: number];

const level = ([x0, x1]: Range, [y0, y1]: Range, z: number): Quad => [
  [x0, y0, z],
  [x1, y0, z],
  [x1, y1, z],
  [x0, y1, z],
];

/** A box whose top is smaller by `inset` on every side. */
function box(x: Range, y: Range, z: Range, colour: Colour, inset = 0): Face[] {
  return block(
    level(x, y, z[0]),
    level([x[0] + inset, x[1] - inset], [y[0] + inset, y[1] - inset], z[1]),
    colour,
  );
}

function tube(from: Spot, to: Spot, radius: number, colour: Colour): Face[] {
  const along = subtract(to, from);
  const size = lengthOf(along);
  const helper: Spot = Math.abs(along[2]) > size * 0.8 ? [1, 0, 0] : [0, 0, 1];
  const first = cross(along, helper);
  const u = scaled(first, radius / lengthOf(first));
  const v = scaled(cross(along, u), 1 / size);
  const ring = (centre: Spot, i: number): Spot => {
    const angle = (i / 5) * TURN;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    return [
      centre[0] + u[0] * cos + v[0] * sin,
      centre[1] + u[1] * cos + v[1] * sin,
      centre[2] + u[2] * cos + v[2] * sin,
    ];
  };
  return part(
    Array.from({ length: 5 }, (_, i) => ({
      corners: [ring(from, i), ring(from, i + 1), ring(to, i + 1), ring(to, i)],
      colour,
    })),
  );
}

function wheel(x: number, y: number, radius: number, width: number, steer: number): Face[] {
  const cos = Math.cos(steer);
  const sin = Math.sin(steer);
  const at = (along: number, aside: number, up: number): Spot => [
    x + along * cos - aside * sin,
    y + along * sin + aside * cos,
    radius + up,
  ];
  const circle = (count: number, size: number, aside: number) =>
    Array.from({ length: count }, (_, i) => {
      const angle = (i / count) * TURN;
      return at(Math.cos(angle) * size, aside, Math.sin(angle) * size);
    });
  const left = circle(14, radius, -width / 2);
  const right = circle(14, radius, width / 2);
  const tread = left.map((spot, i): Plate => {
    const j = (i + 1) % left.length;
    return { corners: [left[j]!, spot, right[i]!, right[j]!], colour: TYRE };
  });
  const sides: Plate[] = [left, right].map((corners) => ({ corners, colour: TYRE_SIDE }));
  const rims: Plate[] = [-1, 1].map((side) => ({
    corners: circle(9, radius * 0.58, side * (width / 2 + 0.006)),
    colour: STEEL,
    open: true,
  }));
  return part([...tread, ...sides, ...rims]);
}

/** The wheel that the policy turns. `simple` has fewer faces, for cars in the distance. */
function steeringWheel(steer: number, simple: boolean): Face[] {
  const tilt = 0.95;
  const turned = steer * 2.4;
  const at = (radius: number, angle: number): Spot => {
    const up = Math.cos(angle + turned) * radius;
    return [
      0.3 + up * Math.cos(tilt) * 0.9,
      Math.sin(angle + turned) * radius,
      0.53 + up * Math.sin(tilt),
    ];
  };
  const count = simple ? 8 : 16;
  const rim = Array.from({ length: count }, (_, i): Plate => {
    const from = (i / count) * TURN;
    const to = ((i + 1) / count) * TURN;
    return {
      corners: [at(0.135, from), at(0.175, from), at(0.175, to), at(0.135, to)],
      colour: i % (count / 2) === 0 ? WHITE : BLACK,
      open: true,
      bias: 0.3,
    };
  });
  const spoke: Plate = {
    corners: [at(0.14, 1.4), at(0.14, 1.75), at(0.14, 4.5), at(0.14, 4.9)],
    colour: BLACK,
    open: true,
    bias: 0.3,
  };
  return part([...rim, spoke], false);
}

function sidePods(paint: Colour): Face[] {
  return [-1, 1].flatMap((side) => {
    const y: Range = side < 0 ? [-0.68, -0.4] : [0.4, 0.68];
    const inner = (by: number): Range => [y[0] + by, y[1] - by];
    const slope = (x: Range, across: readonly [Range, Range], z: readonly [number, number]): Quad => [
      [x[0], across[0][0], z[0]],
      [x[1], across[1][0], z[1]],
      [x[1], across[1][1], z[1]],
      [x[0], across[0][1], z[0]],
    ];
    const plate: Range = [-0.2, 0.2];
    const plateSides = [inner(0.06), inner(0.07)] as const;
    return [
      ...block(
        level([-0.36, 0.52], y, 0.05),
        slope([-0.33, 0.36], [inner(0.03), inner(0.05)], [0.27, 0.21]),
        paint,
      ),
      ...block(
        slope(plate, plateSides, [0.262, 0.236]),
        slope(plate, plateSides, [0.268, 0.242]),
        WHITE,
      ),
    ];
  });
}

function nose(paint: Colour): Face[] {
  return [
    ...block(
      [[0.86, -0.62, 0.05], [1.24, -0.42, 0.05], [1.24, 0.42, 0.05], [0.86, 0.62, 0.05]],
      [[0.88, -0.56, 0.2], [1.12, -0.34, 0.15], [1.12, 0.34, 0.15], [0.88, 0.56, 0.2]],
      paint,
    ),
    ...block(
      [[0.5, -0.17, 0.09], [0.95, -0.14, 0.09], [0.95, 0.14, 0.09], [0.5, 0.17, 0.09]],
      [[0.52, -0.15, 0.5], [0.72, -0.12, 0.36], [0.72, 0.12, 0.36], [0.52, 0.15, 0.5]],
      WHITE,
    ),
  ];
}

function seat(): Face[] {
  const sides = [-1, 1].flatMap((side) => {
    const across = (y: number, half: number): Range => [side * y - half, side * y + half];
    const low = across(0.2, 0.025);
    const back = across(0.17, 0.02);
    const front = across(0.2, 0.02);
    return block(
      level([-0.38, 0.1], low, 0.1),
      [
        [-0.46, back[0], 0.4],
        [-0.06, front[0], 0.24],
        [-0.06, front[1], 0.24],
        [-0.46, back[1], 0.4],
      ],
      SEAT,
    );
  });
  return [
    ...box([-0.3, 0.16], [-0.2, 0.2], [0.09, 0.15], CUSHION),
    ...block(
      [[-0.42, -0.21, 0.1], [-0.3, -0.23, 0.1], [-0.3, 0.23, 0.1], [-0.42, 0.21, 0.1]],
      [[-0.52, -0.12, 0.5], [-0.47, -0.12, 0.5], [-0.47, 0.12, 0.5], [-0.52, 0.12, 0.5]],
      SEAT,
    ),
    ...sides,
  ];
}

function build(paint: Colour, steer: number, simple: boolean): readonly Face[] {
  return [
    ...box([-0.72, 0.98], [-0.34, 0.34], [0.05, 0.09], FRAME),
    ...sidePods(paint),
    ...nose(paint),
    ...box([-0.92, -0.84], [-0.62, 0.62], [0.08, 0.2], paint, 0.02),
    ...box([-0.935, -0.9], [-0.2, 0.2], [0.09, 0.19], WHITE),
    ...tube([-0.55, -0.62, 0.15], [-0.55, 0.62, 0.15], 0.025, STEEL),
    // Engine, fuel tank and exhaust.
    ...box([-0.62, -0.34], [0.4, 0.6], [0.1, 0.36], STEEL, 0.02),
    ...box([-0.6, -0.38], [0.4, 0.56], [0.36, 0.44], BLACK, 0.03),
    ...box([-0.5, -0.1], [-0.56, -0.42], [0.27, 0.33], BLACK, 0.01),
    ...tube([-0.42, 0.52, 0.3], [-0.86, 0.3, 0.22], 0.04, STEEL),
    ...seat(),
    ...tube([0.62, 0, 0.2], [0.3, 0, 0.53], 0.018, STEEL),
    ...steeringWheel(steer, simple),
    // The distance sensor on its mast.
    ...tube([-0.62, -0.3, 0.15], [-0.62, -0.3, 0.62], 0.014, STEEL),
    ...box([-0.68, -0.56], [-0.36, -0.24], [0.62, 0.7], SENSOR_BOX, 0.008),
    ...wheel(-0.55, -0.57, 0.145, 0.22, 0),
    ...wheel(-0.55, 0.57, 0.145, 0.22, 0),
    ...wheel(0.7, -0.55, 0.13, 0.14, steer),
    ...wheel(0.7, 0.55, 0.13, 0.14, steer),
  ];
}

const STEER_STEPS = 40;
const built = new Map<string, readonly Face[]>();

/** The faces for a colour and a steering angle. Angles are rounded, so few versions are built. */
export function kartFaces(paint: Colour, steer: number, simple: boolean): readonly Face[] {
  const step = Math.round(steer * STEER_STEPS);
  const key = `${paint.join()}/${String(step)}/${String(simple)}`;
  let faces = built.get(key);
  if (faces === undefined) {
    faces = build(paint, step / STEER_STEPS, simple);
    built.set(key, faces);
  }
  return faces;
}
