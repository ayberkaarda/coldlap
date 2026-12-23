/** Strokes in scene metres (y down), and the same in the simulator's axes (y up). */

import { repair, type Repair } from "../sim/drawing.ts";
import type { Mark } from "../scene/map-ink.ts";

/** Turns y around. The same function works in both directions. */
export const flipped = (points: Float64Array): Float64Array =>
  points.map((value, i) => (i % 2 === 0 ? value : -value));

export const repairStroke = (stroke: Float64Array): Repair => repair(flipped(stroke));

/** Where a stroke went wrong. A gap is marked at both of its ends. */
export function marksOf(stroke: Float64Array, { problem }: Repair): Mark[] {
  if (problem === null) return [];
  const place = { x: problem.x, y: -problem.y };
  if (problem.reason !== "open") return [place];
  return [place, { x: stroke[0] ?? 0, y: stroke[1] ?? 0 }];
}

/** Collects the places of a pointer, without those that are too close to each other. */
export class StrokeBuilder {
  readonly #points: number[] = [];

  constructor(private readonly spacing: number) {}

  add(x: number, y: number): void {
    const last = this.#points.length - 2;
    const distance = Math.hypot(x - (this.#points[last] ?? Infinity), y - (this.#points[last + 1] ?? 0));
    if (distance > this.spacing) this.#points.push(x, y);
  }

  get length(): number {
    let total = 0;
    for (let i = 2; i < this.#points.length; i += 2) {
      total += Math.hypot(
        (this.#points[i] ?? 0) - (this.#points[i - 2] ?? 0),
        (this.#points[i + 1] ?? 0) - (this.#points[i - 1] ?? 0),
      );
    }
    return total;
  }

  get points(): Float64Array {
    return Float64Array.from(this.#points);
  }
}
