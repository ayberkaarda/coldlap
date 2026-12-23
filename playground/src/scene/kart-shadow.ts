/** Outlines of the shadow of a kart, so that a path does not need every face of the car. */

import type { Spot } from "./camera.ts";
import { SHADOW_X, SHADOW_Y } from "./frame.ts";
import type { Face } from "./kart-mesh.ts";

type Outline = readonly Spot[];
/** A corner of the car, and where its shadow falls. */
interface Fallen {
  readonly spot: Spot;
  readonly x: number;
  readonly y: number;
}

/** Directions of the car for which the outlines are kept. */
const TURNS = 180;
const SMALLEST = 1e-4;

/** Positive if `c` lies to the left of the line from `a` to `b`. */
const turn = (a: Fallen, b: Fallen, c: Fallen): number =>
  (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

/** The convex outline of the points, always in the same sense of rotation. */
export function hull(points: readonly Fallen[]): Fallen[] {
  const sorted = points.toSorted((a, b) => a.x - b.x || a.y - b.y);
  const half = (row: readonly Fallen[]) => {
    const line: Fallen[] = [];
    for (const point of row) {
      while (line.length > 1 && turn(line.at(-2)!, line.at(-1)!, point) <= 1e-9) line.pop();
      line.push(point);
    }
    return line.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.toReversed())];
}

function area(outline: readonly Fallen[]): number {
  let sum = 0;
  outline.forEach(({ x, y }, i) => {
    const next = outline[(i + 1) % outline.length]!;
    sum += x * next.y - next.x * y;
  });
  return sum;
}

const covers = (outer: readonly Fallen[], inner: readonly Fallen[]): boolean =>
  inner.every((point) =>
    outer.every((corner, i) => turn(corner, outer[(i + 1) % outer.length]!, point) >= 0),
  );

function outlinesFor(faces: readonly Face[], heading: number): Outline[] {
  const cos = Math.cos(heading);
  const sin = Math.sin(heading);
  const along = SHADOW_X * cos + SHADOW_Y * sin;
  const aside = SHADOW_Y * cos - SHADOW_X * sin;
  const fall = (spots: readonly Spot[]): Fallen[] =>
    spots.map((spot) => ({ spot, x: spot[0] + spot[2] * along, y: spot[1] + spot[2] * aside }));

  const bodies = new Set(faces.flatMap(({ body }) => (body === null ? [] : [body])));
  const closed = [...bodies].map((body) => hull(fall(body))).toSorted((a, b) => area(b) - area(a));
  const needed: Fallen[][] = [];
  for (const outline of closed) {
    if (!needed.some((larger) => covers(larger, outline))) needed.push(outline);
  }
  for (const face of faces) {
    if (face.body !== null) continue;
    const outline = fall(face.corners);
    const size = area(outline);
    // All outlines turn the same way. Otherwise they would cut holes into each other.
    if (Math.abs(size) > SMALLEST) needed.push(size < 0 ? outline.reverse() : outline);
  }
  return needed.map((outline) => outline.map(({ spot }) => spot));
}

const known = new WeakMap<readonly Face[], Map<number, Outline[]>>();

/** Corners of the car whose shadows enclose the shadow of each of its parts. */
export function shadowOutlines(faces: readonly Face[], heading: number): readonly Outline[] {
  let turns = known.get(faces);
  if (turns === undefined) {
    turns = new Map();
    known.set(faces, turns);
  }
  const step = Math.round((heading / (2 * Math.PI)) * TURNS);
  const key = ((step % TURNS) + TURNS) % TURNS;
  let outlines = turns.get(key);
  if (outlines === undefined) {
    outlines = outlinesFor(faces, (key / TURNS) * 2 * Math.PI);
    turns.set(key, outlines);
  }
  return outlines;
}
