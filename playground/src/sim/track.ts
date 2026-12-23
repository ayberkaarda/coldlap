/** The track and the rules it has to keep. Port of `track/model.py` and `track/validate.py`. */

import { curvature, polylineLength, resample, tangents, type Points } from "./geometry.ts";

export const SPACING = 1;
export const MIN_LENGTH = 80;
export const MAX_LENGTH = 1500;
export const MIN_RADIUS = 6;
const MIN_HALF_WIDTH = 2;
const MAX_HALF_WIDTH = 5;
const MAX_BEND = 0.8;
const MIN_GAP = 1;

export interface Track {
  readonly nodes: number;
  readonly spacing: number;
  readonly length: number;
  readonly points: Points;
  readonly tangent: Points;
  readonly curvature: Float64Array;
  readonly halfWidth: Float64Array;
}

export type Reason =
  | "too_short"
  | "too_long"
  | "open"
  | "too_tight"
  | "touches_itself"
  | "bad_width"
  | "not_finite";

export interface Problem {
  readonly reason: Reason;
  readonly x: number;
  readonly y: number;
}

export function trackFromNodes(points: Points, halfWidth: Float64Array): Track {
  const nodes = points.length / 2;
  const length = polylineLength(points, true);
  return {
    nodes,
    spacing: length / nodes,
    length,
    points,
    tangent: tangents(points),
    curvature: curvature(points),
    halfWidth,
  };
}

export function trackFromLine(line: Points, halfWidth: number): Track {
  const points = resample(line, SPACING, true);
  return trackFromNodes(points, new Float64Array(points.length / 2).fill(halfWidth));
}

/** Two nodes whose parts of the road are too close. The Python version explains the rule. */
function closestParts({ points, halfWidth, spacing, nodes }: Track): [number, number] | null {
  let worst = 0;
  let found: [number, number] | null = null;
  for (let i = 0; i < nodes; i++) {
    for (let j = i + 1; j < nodes; j++) {
      const wanted = halfWidth[i]! + halfWidth[j]! + MIN_GAP;
      const dx = points[2 * i]! - points[2 * j]!;
      const dy = points[2 * i + 1]! - points[2 * j + 1]!;
      const distance2 = dx * dx + dy * dy;
      if (distance2 >= wanted * wanted) continue;
      if (Math.min(j - i, nodes - j + i) * spacing <= 0.5 * Math.PI * wanted) continue;
      const missing = wanted - Math.sqrt(distance2);
      if (missing > worst) {
        worst = missing;
        found = [i, j];
      }
    }
  }
  return found;
}

/** The first problem of a track, or null if it can be driven. */
export function findProblem(track: Track): Problem | null {
  const { points, halfWidth, length } = track;
  if (!points.every(Number.isFinite) || !halfWidth.every(Number.isFinite)) {
    return { reason: "not_finite", x: 0, y: 0 };
  }
  const at = (reason: Reason, node: number): Problem => ({
    reason,
    x: points[2 * node]!,
    y: points[2 * node + 1]!,
  });
  if (length < MIN_LENGTH) return at("too_short", 0);
  if (length > MAX_LENGTH) return at("too_long", 0);
  const width = halfWidth.findIndex((w) => w < MIN_HALF_WIDTH || w > MAX_HALF_WIDTH);
  if (width >= 0) return at("bad_width", width);
  const tight = track.curvature.findIndex(
    (k, i) => Math.abs(k) * Math.max(MIN_RADIUS, halfWidth[i]! / MAX_BEND) > 1,
  );
  if (tight >= 0) return at("too_tight", tight);
  const pair = closestParts(track);
  if (pair === null) return null;
  const [i, j] = pair;
  return {
    reason: "touches_itself",
    x: (points[2 * i]! + points[2 * j]!) / 2,
    y: (points[2 * i + 1]! + points[2 * j + 1]!) / 2,
  };
}
