/** Bends of a road: runs of strong curvature. */

import type { Track } from "../sim/track.ts";

export interface Bend {
  /** First node of the bend. */
  readonly from: number;
  /** Number of nodes. */
  readonly length: number;
  /** Node with the smallest radius. */
  readonly middle: number;
  /** 1 for a left turn, -1 for a right turn. */
  readonly side: 1 | -1;
  /** Smallest radius in metres. */
  readonly radius: number;
}

/** A radius of 22 m takes about 56 km/h at the grip limit, so a wider bend is driven like a straight. */
const LIMIT = 1 / 22;
const SHORTEST = 4;
/** The bend goes on until the curvature falls below this share of the limit. */
const RELEASE = 0.8;

export function findBends({ curvature, nodes }: Pick<Track, "curvature" | "nodes">): Bend[] {
  const at = (node: number) => curvature[node % nodes] ?? 0;
  let start = 0;
  // Start outside a bend, so that none is cut in two.
  while (start < nodes && Math.abs(at(start)) > LIMIT * RELEASE) start++;
  const bends: Bend[] = [];
  for (let i = 0; i < nodes; i++) {
    const from = start + i;
    if (Math.abs(at(from)) < LIMIT) continue;
    const side = at(from) > 0 ? 1 : -1;
    let end = from;
    let middle = from;
    while (end < start + nodes && at(end) * side >= LIMIT * RELEASE) {
      if (Math.abs(at(end)) > Math.abs(at(middle))) middle = end;
      end++;
    }
    if (end - from >= SHORTEST) {
      bends.push({
        from: from % nodes,
        length: end - from,
        middle: middle % nodes,
        side,
        radius: 1 / Math.abs(at(middle)),
      });
    }
    i += Math.max(0, end - from - 1);
  }
  return bends.sort((a, b) => a.middle - b.middle);
}
