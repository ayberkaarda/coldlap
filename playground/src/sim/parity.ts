/**
 * Compares this simulator with the vectors that `coldlap golden` wrote.
 *
 * Unit tests run it in Node.js, and a page that is not part of the site runs it in real browsers,
 * because each of them has its own sine and tangent.
 */

import { Car, INPUTS, RAY_RANGE } from "./car.ts";
import { repair } from "./drawing.ts";
import { findProblem, trackFromNodes, type Reason } from "./track.ts";
import { VEHICLE } from "./vehicle.ts";

/** Metres, radians or metres per second, for one step or one repaired line. */
export const TOLERANCE = 1e-9;

export interface Golden {
  format: number;
  constants: { vehicle: Record<string, number>; inputs: string[]; rayRange: number };
  tracks: { points: number[]; halfWidth: number[]; curvature: number[]; tangent: number[] }[];
  steps: {
    track: number;
    node: number;
    state: [number, number, number, number, number, number];
    action: [number, number];
    after: number[];
    segment: number;
    passed: number;
    progress: number;
    offset: number;
    failed: boolean;
    observation: number[];
  }[];
  strokes: {
    stroke: number[];
    points: number[] | null;
    problem: { reason: Reason; x: number; y: number } | null;
  }[];
}

/** The largest difference of two rows of numbers. Infinite if their lengths differ. */
export function largestDifference(found: ArrayLike<number>, expected: readonly number[]): number {
  if (found.length !== expected.length) return Infinity;
  return expected.reduce((worst, value, i) => {
    const difference = Math.abs(found[i]! - value);
    return Number.isNaN(difference) ? Infinity : Math.max(worst, difference);
  }, 0);
}

export interface Difference {
  readonly what: string;
  readonly size: number;
}

/** Everything that differs by more than the tolerance. Empty if both simulators are equal. */
export function findDifferences(golden: Golden): Difference[] {
  const result: Difference[] = [];
  const compare = (what: string, found: ArrayLike<number>, expected: readonly number[]) => {
    const size = largestDifference(found, expected);
    if (!(size < TOLERANCE)) result.push({ what, size });
  };
  const same = (what: string, found: unknown, expected: unknown) => {
    if (JSON.stringify(found) !== JSON.stringify(expected)) result.push({ what, size: Infinity });
  };

  same("format", golden.format, 1);
  same("vehicle", Object.entries(VEHICLE).sort(), Object.entries(golden.constants.vehicle).sort());
  same("inputs", INPUTS, golden.constants.inputs);
  same("ray range", RAY_RANGE, golden.constants.rayRange);

  const tracks = golden.tracks.map((expected, i) => {
    const track = trackFromNodes(
      Float64Array.from(expected.points),
      Float64Array.from(expected.halfWidth),
    );
    compare(`track ${String(i)}: curvature`, track.curvature, expected.curvature);
    compare(`track ${String(i)}: tangent`, track.tangent, expected.tangent);
    same(`track ${String(i)}: problem`, findProblem(track), null);
    return track;
  });

  golden.steps.forEach((step, i) => {
    const name = `step ${String(i)}`;
    const car = new Car(tracks[step.track]!, step.node);
    const [x, y, heading, speed, steer, slip] = step.state;
    Object.assign(car.state, { x, y, heading, speed, steer, slip });
    car.step(...step.action);
    const { state } = car;
    const after = [state.x, state.y, state.heading, state.speed, state.steer, state.slip];
    compare(`${name}: state`, after, step.after);
    const place = [car.passed, car.progress, car.offset];
    compare(`${name}: place`, place, [step.passed, step.progress, step.offset]);
    same(`${name}: segment`, [car.segment, car.failed], [step.segment, step.failed]);
    const seen = new Float64Array(INPUTS.length);
    car.observe(seen);
    compare(`${name}: observation`, seen, step.observation);
  });

  golden.strokes.forEach((expected, i) => {
    const name = `stroke ${String(i)}`;
    const { track, problem } = repair(Float64Array.from(expected.stroke));
    same(`${name}: reason`, problem?.reason ?? null, expected.problem?.reason ?? null);
    if (track !== null && expected.points !== null) {
      compare(`${name}: points`, track.points, expected.points);
    }
    if (problem !== null && expected.problem !== null) {
      compare(`${name}: place`, [problem.x, problem.y], [expected.problem.x, expected.problem.y]);
    }
  });
  return result;
}
