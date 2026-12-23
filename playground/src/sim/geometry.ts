/**
 * Closed polylines: resampling, curvature and smoothing.
 *
 * Port of `src/coldlap/track/geometry.py`. Golden vectors keep both equal. Points are stored as
 * x0, y0, x1, y1, …
 */

export type Points = Float64Array;

const CURVATURE_REACH = 2;
const EASE_ROUNDS = 400;
const EASE_REACH = 6;

const modulo = (value: number, size: number) => ((value % size) + size) % size;

export function polylineLength(points: Points, closed: boolean): number {
  const count = points.length / 2;
  let total = 0;
  for (let i = 0; i < (closed ? count : count - 1); i++) {
    const j = (i + 1) % count;
    total += Math.hypot(points[2 * j]! - points[2 * i]!, points[2 * j + 1]! - points[2 * i + 1]!);
  }
  return total;
}

/** Places nodes at equal distances. An open line keeps both ends. */
export function resample(points: Points, spacing: number, closed: boolean): Points {
  const count = points.length / 2;
  const segments = closed ? count : count - 1;
  const ends = new Float64Array(segments + 1);
  for (let i = 0; i < segments; i++) {
    const j = (i + 1) % count;
    ends[i + 1] =
      ends[i]! +
      Math.hypot(points[2 * j]! - points[2 * i]!, points[2 * j + 1]! - points[2 * i + 1]!);
  }
  const total = ends[segments]!;
  const steps = Math.max(4, Math.floor(total / spacing + 0.5));
  const nodes = closed ? steps : steps + 1;
  const result = new Float64Array(2 * nodes);
  let segment = 0;
  for (let k = 0; k < nodes; k++) {
    const along = (total * k) / steps;
    while (segment < segments - 1 && ends[segment + 1]! < along) segment++;
    const size = ends[segment + 1]! - ends[segment]!;
    const part = size > 0 ? (along - ends[segment]!) / size : 0;
    const j = (segment + 1) % count;
    for (let axis = 0; axis < 2; axis++) {
      const from = points[2 * segment + axis]!;
      result[2 * k + axis] = from + (points[2 * j + axis]! - from) * part;
    }
  }
  return result;
}

/** Signed curvature at each node of a closed line, positive for a left turn. */
export function curvature(points: Points): Float64Array {
  const count = points.length / 2;
  const result = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    const a = modulo(i - CURVATURE_REACH, count);
    const c = (i + CURVATURE_REACH) % count;
    const abx = points[2 * i]! - points[2 * a]!;
    const aby = points[2 * i + 1]! - points[2 * a + 1]!;
    const acx = points[2 * c]! - points[2 * a]!;
    const acy = points[2 * c + 1]! - points[2 * a + 1]!;
    const bcx = points[2 * c]! - points[2 * i]!;
    const bcy = points[2 * c + 1]! - points[2 * i + 1]!;
    const product = Math.hypot(abx, aby) * Math.hypot(bcx, bcy) * Math.hypot(acx, acy);
    result[i] = product > 1e-12 ? (2 * (abx * acy - aby * acx)) / product : 1e6;
  }
  return result;
}

/** Unit direction of travel at each node of a closed line. */
export function tangents(points: Points): Points {
  const count = points.length / 2;
  const result = new Float64Array(2 * count);
  for (let i = 0; i < count; i++) {
    const a = modulo(i - 1, count);
    const b = (i + 1) % count;
    const dx = points[2 * b]! - points[2 * a]!;
    const dy = points[2 * b + 1]! - points[2 * a + 1]!;
    const size = Math.hypot(dx, dy);
    result[2 * i] = size > 0 ? dx / size : 1;
    result[2 * i + 1] = size > 0 ? dy / size : 0;
  }
  return result;
}

/** Smooths a closed line with a Gaussian window of `sigma` nodes. */
export function smooth(points: Points, sigma: number): Points {
  const count = points.length / 2;
  const reach = Math.ceil(3 * sigma);
  const weights: number[] = [];
  let total = 0;
  for (let k = -reach; k <= reach; k++) {
    const weight = Math.exp((-k * k) / (2 * sigma * sigma));
    weights.push(weight);
    total += weight;
  }
  const result = new Float64Array(2 * count);
  for (let i = 0; i < count; i++) {
    let x = 0;
    let y = 0;
    for (let k = -reach; k <= reach; k++) {
      const j = modulo(i + k, count);
      x += points[2 * j]! * weights[k + reach]!;
      y += points[2 * j + 1]! * weights[k + reach]!;
    }
    result[2 * i] = x / total;
    result[2 * i + 1] = y / total;
  }
  return result;
}

/** Widens every bend that is tighter than `radius`. `done` is false if that did not succeed. */
export function ease(
  line: Points,
  radius: number,
  spacing: number,
): { points: Points; done: boolean } {
  let points = resample(line, spacing, true);
  for (let turn = 0; turn < EASE_ROUNDS; turn++) {
    const count = points.length / 2;
    const bends = curvature(points);
    const pull = new Float64Array(count);
    let done = true;
    for (let i = 0; i < count; i++) {
      if (Math.abs(bends[i]!) * radius <= 1) continue;
      done = false;
      for (let k = -EASE_REACH; k <= EASE_REACH; k++) {
        const j = modulo(i + k, count);
        pull[j] = Math.max(pull[j]!, 1 - Math.abs(k) / (EASE_REACH + 1));
      }
    }
    if (done) return { points, done };
    const moved = new Float64Array(2 * count);
    for (let i = 0; i < count; i++) {
      const a = modulo(i - 2, count);
      const b = (i + 2) % count;
      for (let axis = 0; axis < 2; axis++) {
        const here = points[2 * i + axis]!;
        const middle = 0.5 * (points[2 * a + axis]! + points[2 * b + axis]!);
        moved[2 * i + axis] = here + 0.5 * pull[i]! * (middle - here);
      }
    }
    points = turn % 5 === 4 ? resample(moved, spacing, true) : moved;
  }
  return { points, done: false };
}
