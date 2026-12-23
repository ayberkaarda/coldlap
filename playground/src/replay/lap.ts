/** Lets a policy drive one lap and records it. */

import { ACTION_REPEAT, Car, DECISION_TIME, INPUTS } from "../sim/car.ts";
import type { Track } from "../sim/track.ts";
import { VEHICLE } from "../sim/vehicle.ts";
import { COLUMNS, type Ending, type Recording } from "./recording.ts";

/** Mean speed in m/s below which a lap counts as not finished. The same as in the evaluation. */
const SLOWEST = 3;

export type Decide = (observations: Float32Array) => Promise<Float32Array>;

/** Drives from a standing start until the finish, a failure or the time limit. */
export async function driveLap(
  track: Track,
  decide: Decide,
  decisions: number,
): Promise<Recording> {
  const car = new Car(track);
  const seen = new Float32Array(INPUTS.length);
  const limit = track.length / SLOWEST + 10;
  const rows: number[] = [];
  let steps = 0;
  let ending: Ending | null = null;
  let time = 0;

  const record = (pedal: number) => {
    const { x, y, heading, speed, steer, slip } = car.state;
    rows.push(x, y, heading, speed, steer, pedal, slip, car.progress);
  };

  while (ending === null) {
    car.observe(seen);
    const [steering = 0, pedal = 0] = await decide(seen);
    record(pedal);
    for (let i = 0; i < ACTION_REPEAT && ending === null; i++) {
      const before = car.progress;
      car.step(steering, pedal);
      if (car.failed) {
        ending = "left_road";
      } else if (car.progress >= track.length) {
        ending = "finished";
        // The moment of crossing the line lies between two time steps.
        time = (steps + (track.length - before) / (car.progress - before)) * VEHICLE.TIME_STEP;
      }
      steps++;
      if (ending === null && steps * VEHICLE.TIME_STEP >= limit) ending = "out_of_time";
    }
    if (ending !== null) record(pedal);
  }
  return {
    decisions,
    ending,
    time: ending === "finished" ? time : steps * VEHICLE.TIME_STEP,
    interval: DECISION_TIME,
    moments: rows.length / COLUMNS.length,
    data: Float32Array.from(rows),
  };
}
