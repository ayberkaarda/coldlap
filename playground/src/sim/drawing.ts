/** Turns a stroke into a road, or says where and why it cannot. Port of `track/drawing.py`. */

import { curvature, ease, polylineLength, resample, smooth, type Points } from "./geometry.ts";
import {
  findProblem,
  MAX_LENGTH,
  MIN_LENGTH,
  MIN_RADIUS,
  SPACING,
  trackFromLine,
  type Problem,
  type Reason,
  type Track,
} from "./track.ts";

export const DRAWN_HALF_WIDTH = 3.2;
const FINE = 0.6;
const END_SHARE = 0.22;
const CUT_COST = 0.12;
const MAX_GAP = 16;
const MAX_GAP_SHARE = 0.16;
const SMOOTHING = 2;
const EASED_RADIUS = 1.07 * MIN_RADIUS;
const MAX_SHIFT = 8;

export type Repair =
  | { readonly track: Track; readonly problem: null }
  | { readonly track: null; readonly problem: Problem };

const refused = (reason: Reason, points: Points, node: number): Repair => ({
  track: null,
  problem: { reason, x: points[2 * node] ?? 0, y: points[2 * node + 1] ?? 0 },
});

/** The node near the start and the node near the end that are joined. */
function closingNodes(points: Points): [number, number] {
  const count = points.length / 2;
  const window = Math.floor(count * END_SHARE);
  let best = Infinity;
  let found: [number, number] = [0, count - 1];
  for (let i = 0; i < window; i++) {
    for (let j = count - window; j < count; j++) {
      const gap = Math.hypot(points[2 * i]! - points[2 * j]!, points[2 * i + 1]! - points[2 * j + 1]!);
      const cost = gap + CUT_COST * FINE * (i + count - 1 - j);
      if (cost < best) {
        best = cost;
        found = [i, j];
      }
    }
  }
  return found;
}

/** The node that lies farthest from the drawn line, and its distance. */
function largestShift(points: Points, drawn: Points): { shift: number; node: number } {
  let worst = 0;
  let node = 0;
  for (let i = 0; i < points.length; i += 2) {
    let nearest = Infinity;
    for (let j = 0; j < drawn.length; j += 2) {
      const dx = points[i]! - drawn[j]!;
      const dy = points[i + 1]! - drawn[j + 1]!;
      nearest = Math.min(nearest, dx * dx + dy * dy);
    }
    if (nearest > worst) {
      worst = nearest;
      node = i / 2;
    }
  }
  return { shift: Math.sqrt(worst), node };
}

/** Closes, smooths and widens a stroke given in metres. A line that is fine stays as it is. */
export function repair(stroke: Points): Repair {
  if (!stroke.every(Number.isFinite)) {
    return { track: null, problem: { reason: "not_finite", x: 0, y: 0 } };
  }
  const last = stroke.length / 2 - 1;
  if (last < 2) return refused("too_short", stroke, Math.max(0, last));
  const size = polylineLength(stroke, false);
  if (size < 0.8 * MIN_LENGTH) return refused("too_short", stroke, last);
  if (size > 1.5 * MAX_LENGTH) return refused("too_long", stroke, last);

  const fine = resample(stroke, FINE, false);
  const [from, to] = closingNodes(fine);
  const gap = Math.hypot(fine[2 * from]! - fine[2 * to]!, fine[2 * from + 1]! - fine[2 * to + 1]!);
  if (gap > Math.max(MAX_GAP, MAX_GAP_SHARE * size)) return refused("open", stroke, last);
  // Without a gap, the last node would repeat the first one.
  const line = fine.slice(2 * from, 2 * (to + (gap > FINE / 2 ? 1 : 0)));

  const untouched = trackFromLine(line, DRAWN_HALF_WIDTH);
  if (findProblem(untouched) === null) return { track: untouched, problem: null };

  const even = resample(line, SPACING, true);
  const { points, done } = ease(smooth(even, SMOOTHING), EASED_RADIUS, SPACING);
  if (!done) {
    const bends = curvature(points).map(Math.abs);
    return refused("too_tight", points, bends.indexOf(Math.max(...bends)));
  }
  const { shift, node } = largestShift(points, even);
  if (shift > MAX_SHIFT) return refused("too_tight", points, node);
  const track = trackFromLine(points, DRAWN_HALF_WIDTH);
  const problem = findProblem(track);
  return problem === null ? { track, problem } : { track: null, problem };
}
