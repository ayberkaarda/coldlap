/** Finds room for the signs that stand over places of the lap, so that none covers another. */

import { clamp } from "./maths.ts";

export interface SignRoom {
  readonly width: number;
  readonly height: number;
  readonly left: number;
  readonly right: number;
  readonly top: number;
  /** Boxes that other things on the page need: left, top, right, bottom. */
  readonly taken: readonly (readonly [number, number, number, number])[];
}

export interface PlacedSign {
  readonly x: number;
  readonly y: number;
  /** The line from the sign to its place. */
  readonly stem: {
    readonly fromX: number;
    readonly fromY: number;
    readonly toX: number;
    readonly toY: number;
  };
}

const HEIGHTS = [22, 34, 48, 66, 90, 120, 150] as const;
const SHIFTS = [0, -0.35, 0.35, -0.7, 0.7, -1.15, 1.15] as const;
const GAP = 6;
/** Costs in pixels. If there is no free place, a crossed line is better than a hidden sign. */
const DISTURBS = 1e3;
const HIDES = 1e5;

interface Candidate {
  readonly x: number;
  readonly y: number;
  readonly anchorX: number;
  readonly anchorY: number;
}

/** Places signs above their anchors. The result has the order of the anchors. */
export function placeSigns(
  anchors: readonly (readonly [x: number, y: number])[],
  room: SignRoom,
): PlacedSign[] {
  const { width, height } = room;
  const meets = (a: Candidate, b: Candidate) =>
    a.x < b.x + width + GAP &&
    a.x + width + GAP > b.x &&
    a.y < b.y + height + GAP &&
    a.y + height + GAP > b.y;
  /** The stem of one sign runs through another. */
  const crosses = (a: Candidate, b: Candidate) =>
    a.anchorX > b.x - 3 && a.anchorX < b.x + width + 3 && a.y < b.y && a.anchorY > b.y;
  const isTaken = ({ x, y }: Candidate) =>
    room.taken.some(
      ([left, top, right, bottom]) => x < right && x + width > left && y < bottom && y + height > top,
    );

  const placed: Candidate[] = [];
  const result = new Map<readonly [number, number], PlacedSign>();
  for (const anchor of anchors.toSorted((a, b) => a[1] - b[1])) {
    const [anchorX, anchorY] = anchor;
    const covers = ({ x, y }: Candidate) =>
      anchors.some(
        ([px, py]) => (px !== anchorX || py !== anchorY) && px > x - 4 && px < x + width + 4 && py > y - 4 && py < y + height + 4,
      );
    let best: Candidate = {
      x: clamp(anchorX - width / 2, room.left, room.right - width),
      y: Math.max(room.top, anchorY - height - HEIGHTS[0]),
      anchorX,
      anchorY,
    };
    let lowest = Infinity;
    for (const above of HEIGHTS) {
      for (const shift of SHIFTS) {
        const candidate: Candidate = {
          x: clamp(anchorX - width / 2 + shift * width, room.left, room.right - width),
          y: anchorY - height - above,
          anchorX,
          anchorY,
        };
        if (candidate.y < room.top) continue;
        const hides = isTaken(candidate) || placed.some((other) => meets(candidate, other));
        const disturbs =
          covers(candidate) ||
          placed.some((other) => crosses(candidate, other) || crosses(other, candidate));
        const cost =
          above + Math.abs(shift) * 46 + (disturbs ? DISTURBS : 0) + (hides ? HIDES : 0);
        if (cost < lowest) {
          lowest = cost;
          best = candidate;
        }
      }
    }
    placed.push(best);
    result.set(anchor, {
      x: Math.round(best.x),
      y: Math.round(best.y),
      stem: {
        fromX: clamp(anchorX, best.x + 8, best.x + width - 8),
        fromY: best.y + height - 2,
        toX: anchorX,
        toY: anchorY - 3,
      },
    });
  }
  return anchors.flatMap((anchor) => result.get(anchor) ?? []);
}
