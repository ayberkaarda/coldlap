/** Finds room for the signs that stand over places of the lap, so that none covers another. */

import { clamp } from "./maths.ts";

export interface SignRoom {
  readonly width: number;
  readonly height: number;
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  /** Boxes that other things on the page need: left, top, right, bottom. */
  readonly taken: readonly Box[];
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

type Box = readonly [left: number, top: number, right: number, bottom: number];

/** Pixels between a sign and the place below it. */
const ABOVE = [22, 34, 48, 66, 90, 120, 150] as const;
/** The same for a sign that hangs below its place. */
const BELOW = [22, 48, 90] as const;
/** Sideways, in widths of a sign. */
const SHIFTS = [0, -0.35, 0.35, -0.7, 0.7, -1.15, 1.15, -1.6, 1.6] as const;
/** A sign as high as its place has to stand beside it. */
const BESIDE = 0.7;
const GAP = 6;
/** Free pixels around the places of the other signs. */
const CLEAR = 4;
/** Costs in pixels. A sign below its place hides the wall, and a crossed line is hard to follow. */
const HIDES_WALL = 60;
const DISTURBS = 1e3;
/** Arrangements that are followed at the same time. */
const KEPT = 200;

interface Candidate extends PlacedSign {
  readonly cost: number;
  readonly box: Box;
  readonly stemBox: Box;
}

interface Arrangement {
  readonly cost: number;
  readonly signs: readonly Candidate[];
}

const meet = (a: Box, b: Box, gap: number) =>
  a[0] < b[2] + gap && a[2] + gap > b[0] && a[1] < b[3] + gap && a[3] + gap > b[1];

/** All the places where the sign for one anchor may stand. */
function candidatesFor([anchorX, anchorY]: readonly [number, number], room: SignRoom): Candidate[] {
  const { width, height } = room;
  const rows = [
    ...ABOVE.map((gap) => ({ y: anchorY - height - gap, toY: anchorY - 3, cost: gap })),
    { y: anchorY - height / 2, toY: anchorY, cost: HIDES_WALL },
    ...BELOW.map((gap) => ({ y: anchorY + gap, toY: anchorY + 3, cost: HIDES_WALL + gap })),
  ];
  return rows.flatMap((row) =>
    SHIFTS.flatMap((shift) => {
      const wanted = anchorX - width / 2 + shift * width;
      const x = Math.round(clamp(wanted, room.left, room.right - width));
      const y = Math.round(row.y);
      const box: Box = [x, y, x + width, y + height];
      const isBeside = Math.abs(x + width / 2 - anchorX) >= BESIDE * width - 1;
      if (y < room.top || y + height > room.bottom) return [];
      if (row.toY === anchorY && !isBeside) return [];
      if (room.taken.some((other) => meet(box, other, 0))) return [];
      const fromX = clamp(anchorX, x + 8, x + width - 8);
      const fromY = clamp(anchorY, y + 2, y + height - 2);
      return {
        x,
        y,
        stem: { fromX, fromY, toX: anchorX, toY: row.toY },
        cost: row.cost + Math.abs(shift) * 46,
        box,
        stemBox: [
          Math.min(fromX, anchorX),
          Math.min(fromY, row.toY),
          Math.max(fromX, anchorX),
          Math.max(fromY, row.toY),
        ] as const,
      };
    }),
  );
}

/**
 * Places a sign for every anchor, the most important one first. If there is no room for all of
 * them, the result is shorter: it holds the signs of the first anchors.
 */
export function placeSigns(
  anchors: readonly (readonly [x: number, y: number])[],
  room: SignRoom,
): PlacedSign[] {
  let kept: readonly Arrangement[] = [{ cost: 0, signs: [] }];
  for (const [index, anchor] of anchors.entries()) {
    const others = anchors.filter((_, i) => i !== index);
    const candidates = candidatesFor(anchor, room).map((candidate) => {
      const hides = others.some(([x, y]) => meet(candidate.box, [x, y, x, y], CLEAR));
      return hides ? { ...candidate, cost: candidate.cost + DISTURBS } : candidate;
    });
    const next: Arrangement[] = [];
    for (const { cost, signs } of kept) {
      for (const candidate of candidates) {
        if (signs.some((other) => meet(candidate.box, other.box, GAP))) continue;
        const crossed = signs.filter(
          (other) => meet(candidate.stemBox, other.box, 3) || meet(other.stemBox, candidate.box, 3),
        );
        next.push({
          cost: cost + candidate.cost + DISTURBS * crossed.length,
          signs: [...signs, candidate],
        });
      }
    }
    if (next.length === 0) break;
    kept = next.sort((a, b) => a.cost - b.cost).slice(0, KEPT);
  }
  return (kept[0]?.signs ?? []).map(({ x, y, stem }) => ({ x, y, stem }));
}
