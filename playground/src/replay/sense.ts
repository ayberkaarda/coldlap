/** What the car perceives in a pose. A recording holds only its movement. */

import { Car, INPUTS, RAY_DEGREES } from "../sim/car.ts";
import type { Track } from "../sim/track.ts";
import type { Pose } from "./pose.ts";

/** Distances to the edge of the road along the rays, from right to left. The pose is that of the track. */
export function sense(track: Track, pose: Pose): Float64Array {
  const node = Math.floor(pose.progress / track.spacing) % track.nodes;
  const car = new Car(track, node < 0 ? node + track.nodes : node);
  Object.assign(car.state, {
    x: pose.x,
    y: pose.y,
    heading: pose.heading,
    speed: pose.speed,
    steer: pose.steer,
    slip: pose.slip,
  });
  const seen = new Float64Array(INPUTS.length);
  car.observe(seen);
  return seen.slice(0, RAY_DEGREES.length);
}
