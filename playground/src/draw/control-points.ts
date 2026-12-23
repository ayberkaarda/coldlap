/** A closed curve through a few movable points: drawing without a pointer. */

export interface Point {
  readonly x: number;
  readonly y: number;
}

const STEPS = 12;

/** Points at equal distances along a line of x0, y0, x1, y1, … */
export function pickPoints(line: Float64Array, count: number): Point[] {
  const nodes = line.length / 2;
  const lengths = [0];
  for (let i = 1; i < nodes; i++) {
    const step = Math.hypot(at(line, i).x - at(line, i - 1).x, at(line, i).y - at(line, i - 1).y);
    lengths.push((lengths[i - 1] ?? 0) + step);
  }
  const total = lengths.at(-1) ?? 0;
  return Array.from({ length: count }, (_, k) => {
    const node = lengths.findIndex((length) => length >= (total * k) / count);
    return at(line, Math.max(0, node));
  });
}

const at = (line: Float64Array, node: number): Point => ({
  x: line[2 * node] ?? 0,
  y: line[2 * node + 1] ?? 0,
});

/** A Catmull-Rom spline through the points. The last node lies one step before the first point. */
export function loopThrough(points: readonly Point[]): Float64Array {
  const curve: number[] = [];
  const count = points.length;
  const pick = (i: number): Point => points[(i + count) % count] ?? { x: 0, y: 0 };
  for (let i = 0; i < count; i++) {
    const [a, b, c, d] = [pick(i - 1), pick(i), pick(i + 1), pick(i + 2)];
    for (let step = 0; step < STEPS; step++) {
      const t = step / STEPS;
      const spline = (p0: number, p1: number, p2: number, p3: number) =>
        0.5 *
        (2 * p1 +
          (p2 - p0) * t +
          (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t +
          (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
      curve.push(spline(a.x, b.x, c.x, d.x), spline(a.y, b.y, c.y, d.y));
    }
  }
  return Float64Array.from(curve);
}

/** Metres that an arrow key moves a point, or null for any other key. */
export function keyMove(key: string, fast: boolean): Point | null {
  const step = fast ? 3 : 1;
  switch (key) {
    case "ArrowLeft":
      return { x: -step, y: 0 };
    case "ArrowRight":
      return { x: step, y: 0 };
    case "ArrowUp":
      return { x: 0, y: -step };
    case "ArrowDown":
      return { x: 0, y: step };
    default:
      return null;
  }
}
