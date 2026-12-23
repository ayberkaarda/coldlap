/** The car at one moment, as an object instead of a row of numbers. */

import { valueAt, type Recording } from "./recording.ts";

export interface Pose {
  readonly x: number;
  readonly y: number;
  readonly heading: number;
  readonly speed: number;
  readonly steer: number;
  readonly pedal: number;
  readonly slip: number;
  readonly progress: number;
}

export function poseAt(recording: Recording, moment: number): Pose {
  return {
    x: valueAt(recording, moment, "x"),
    y: valueAt(recording, moment, "y"),
    heading: valueAt(recording, moment, "heading"),
    speed: valueAt(recording, moment, "speed"),
    steer: valueAt(recording, moment, "steer"),
    pedal: valueAt(recording, moment, "pedal"),
    slip: valueAt(recording, moment, "slip"),
    progress: valueAt(recording, moment, "progress"),
  };
}

const between = (a: number, b: number, part: number) => a + (b - a) * part;

export function blendPoses(a: Pose, b: Pose, part: number): Pose {
  const turned = Math.atan2(Math.sin(b.heading - a.heading), Math.cos(b.heading - a.heading));
  return {
    x: between(a.x, b.x, part),
    y: between(a.y, b.y, part),
    heading: a.heading + turned * part,
    speed: between(a.speed, b.speed, part),
    steer: between(a.steer, b.steer, part),
    pedal: between(a.pedal, b.pedal, part),
    slip: between(a.slip, b.slip, part),
    progress: between(a.progress, b.progress, part),
  };
}
