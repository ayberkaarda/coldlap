/** One car on one track, with its sensors. Port of `sim/road.py` and `sim/batch.py`. */

import type { Track } from "./track.ts";
import { stepVehicle, VEHICLE, type VehicleState } from "./vehicle.ts";

export const ACTION_REPEAT = 2;
export const DECISION_TIME = ACTION_REPEAT * VEHICLE.TIME_STEP;

const SEARCH_BACK = 3;
const SEARCH_AHEAD = 5;
/** A node belongs to two segments. This margin always chooses the first one. */
const TIE = 1e-12;
export const RAY_DEGREES = [-90, -60, -35, -15, 0, 15, 35, 60, 90] as const;
const RAY_COS = RAY_DEGREES.map((angle) => Math.cos((angle * Math.PI) / 180));
const RAY_SIN = RAY_DEGREES.map((angle) => Math.sin((angle * Math.PI) / 180));
export const RAY_RANGE = 40;
const RAY_BACK = 5;
const RAY_AHEAD = 42;
const CURVE_WINDOWS = [0, 3, 7, 12, 18, 25, 33, 42, 52] as const;
const WIDTH_AHEAD = [5, 15, 30] as const;
const RAYS = RAY_DEGREES.length;

/** Order of the inputs of the policy. A policy file with other names is refused. */
export const INPUTS: readonly string[] = [
  ...RAY_DEGREES.map((angle) => `distance_${angle < 0 ? "" : "+"}${String(angle)}`),
  ...CURVE_WINDOWS.slice(0, -1).map((metres) => `curvature_${String(metres)}`),
  ...WIDTH_AHEAD.map((metres) => `half_width_${String(metres)}`),
  "speed",
  "steer",
  "slip",
];

const modulo = (value: number, size: number) => ((value % size) + size) % size;

export class Car {
  readonly state: VehicleState = { x: 0, y: 0, heading: 0, speed: 0, steer: 0, slip: 0 };
  /** Segment of the centre line next to the car, and the part of it that is passed. */
  segment = 0;
  passed = 0;
  /** Metres along the centre line since the start. */
  progress = 0;
  /** Distance from the centre line, positive to the left. */
  offset = 0;
  failed = false;

  constructor(
    readonly track: Track,
    node = 0,
  ) {
    this.segment = node;
    this.state.x = track.points[2 * node]!;
    this.state.y = track.points[2 * node + 1]!;
    this.state.heading = Math.atan2(track.tangent[2 * node + 1]!, track.tangent[2 * node]!);
  }

  /** Advances by one time step. A failed car stays where it left the road. */
  step(steering: number, pedal: number): void {
    if (this.failed) return;
    stepVehicle(this.state, steering, pedal);
    const { nodes, spacing, halfWidth } = this.track;
    const segmentBefore = this.segment;
    const passedBefore = this.passed;
    this.#locate();
    let moved = this.segment - segmentBefore;
    const half = Math.floor(nodes / 2);
    if (moved > half) moved -= nodes;
    else if (moved < -half) moved += nodes;
    this.progress += (moved + this.passed - passedBefore) * spacing;
    const a = halfWidth[this.segment]!;
    const edge = a + (halfWidth[(this.segment + 1) % nodes]! - a) * this.passed;
    this.failed = Math.abs(this.offset) + VEHICLE.HALF_WIDTH > edge;
  }

  #locate(): void {
    const { points, nodes } = this.track;
    const { x, y } = this.state;
    const from = this.segment;
    let nearest = Infinity;
    for (let k = -SEARCH_BACK; k <= SEARCH_AHEAD; k++) {
      const a = modulo(from + k, nodes);
      const b = (a + 1) % nodes;
      const ex = points[2 * b]! - points[2 * a]!;
      const ey = points[2 * b + 1]! - points[2 * a + 1]!;
      const px = x - points[2 * a]!;
      const py = y - points[2 * a + 1]!;
      const part = Math.min(1, Math.max(0, (px * ex + py * ey) / (ex * ex + ey * ey)));
      const dx = px - part * ex;
      const dy = py - part * ey;
      const distance2 = dx * dx + dy * dy;
      if (distance2 < nearest - TIE) {
        nearest = distance2;
        this.segment = a;
        this.passed = part;
        this.offset = Math.sqrt(distance2) * (ex * py - ey * px < 0 ? -1 : 1);
      }
    }
  }

  /** Writes what the policy receives, in the order of `INPUTS`. */
  observe(out: Float32Array | Float64Array): void {
    const { points, tangent, halfWidth, curvature, nodes } = this.track;
    const { x, y, heading } = this.state;
    const aheadX = Math.cos(heading);
    const aheadY = Math.sin(heading);
    out.fill(RAY_RANGE, 0, RAYS);

    for (const side of [1, -1]) {
      let u0 = 0;
      let v0 = 0;
      for (let k = -RAY_BACK; k <= RAY_AHEAD; k++) {
        const node = modulo(this.segment + k, nodes);
        const width = side * halfWidth[node]!;
        const px = points[2 * node]! - tangent[2 * node + 1]! * width - x;
        const py = points[2 * node + 1]! + tangent[2 * node]! * width - y;
        const u1 = px * aheadX + py * aheadY;
        const v1 = py * aheadX - px * aheadY;
        for (let r = 0; k > -RAY_BACK && r < RAYS; r++) {
          const cos = RAY_COS[r]!;
          const sin = RAY_SIN[r]!;
          const d0 = v0 * cos - u0 * sin;
          const d1 = v1 * cos - u1 * sin;
          if (d0 < 0 === d1 < 0) continue;
          const part = d0 / (d0 - d1);
          const distance = (u0 + (u1 - u0) * part) * cos + (v0 + (v1 - v0) * part) * sin;
          if (distance >= 0 && distance < out[r]!) out[r] = distance;
        }
        u0 = u1;
        v0 = v1;
      }
    }

    let at = RAYS;
    for (let c = 0; c + 1 < CURVE_WINDOWS.length; c++) {
      let sharpest = 0;
      for (let k = CURVE_WINDOWS[c]!; k < CURVE_WINDOWS[c + 1]!; k++) {
        const value = curvature[(this.segment + 1 + k) % nodes]!;
        if (Math.abs(value) > Math.abs(sharpest)) sharpest = value;
      }
      out[at++] = sharpest;
    }
    for (const metres of WIDTH_AHEAD) out[at++] = halfWidth[(this.segment + metres) % nodes]!;
    out[at++] = this.state.speed;
    out[at++] = this.state.steer;
    out[at] = this.state.slip;
  }
}
