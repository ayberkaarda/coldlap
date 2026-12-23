/** A lap metre by metre, so that two laps can be compared at the same place. */

import { blendPoses, poseAt } from "../replay/pose.ts";
import type { Recording } from "../replay/recording.ts";
import { VEHICLE } from "../sim/vehicle.ts";

/** One value for every metre since the start. The index is the metre. */
export interface LapByMetre {
  readonly x: readonly number[];
  readonly y: readonly number[];
  /** m/s */
  readonly speed: readonly number[];
  /** -1 is full braking, 1 is full throttle. */
  readonly pedal: readonly number[];
  /** Part of the tyre grip that is used, 0 to 1. */
  readonly grip: readonly number[];
  /** Seconds since the start. */
  readonly time: readonly number[];
}

/** Seconds of each moment. The last one of a finished lap follows from its exact time. */
function momentTimes(recording: Recording, length: number): number[] {
  const { moments, interval, time, ending } = recording;
  const times = Array.from({ length: moments }, (_, i) => i * interval);
  if (moments < 2) return times;
  const before = poseAt(recording, moments - 2).progress;
  const after = poseAt(recording, moments - 1).progress;
  const start = (moments - 2) * interval;
  const crosses = ending === "finished" && before < length && after > before;
  times[moments - 1] = crosses
    ? start + ((time - start) * (after - before)) / (length - before)
    : Math.max(time, start);
  return times;
}

function gripUsed(recording: Recording, times: readonly number[]): number[] {
  return times.map((_, i) => {
    const first = Math.max(0, i - 1);
    const second = Math.min(times.length - 1, i + 1);
    const a = poseAt(recording, first);
    const b = poseAt(recording, second);
    const seconds = (times[second] ?? 0) - (times[first] ?? 0) || 1;
    const turned = Math.atan2(Math.sin(b.heading - a.heading), Math.cos(b.heading - a.heading));
    const along = (b.speed - a.speed) / seconds;
    const across = (turned / seconds) * poseAt(recording, i).speed;
    return Math.min(1, Math.hypot(along, across) / VEHICLE.GRIP);
  });
}

function smooth(values: readonly number[], reach = 1): number[] {
  return values.map((_, i) => {
    const near = values.slice(Math.max(0, i - reach), i + reach + 1);
    return near.reduce((sum, value) => sum + value, 0) / near.length;
  });
}

export function byMetre(recording: Recording, length: number): LapByMetre {
  const times = momentTimes(recording, length);
  const grips = gripUsed(recording, times);
  const poses = times.map((_, i) => poseAt(recording, i));
  const lap = {
    x: [] as number[],
    y: [] as number[],
    speed: [] as number[],
    pedal: [] as number[],
    grip: [] as number[],
    time: [] as number[],
  };
  const farthest = Math.min(length, Math.max(...poses.map((pose) => pose.progress)));
  let j = 0;
  for (let metre = 0; metre <= Math.floor(farthest); metre++) {
    while (j < poses.length - 2 && (poses[j + 1]?.progress ?? Infinity) < metre) j++;
    const a = poses[j];
    const b = poses[j + 1] ?? a;
    if (a === undefined || b === undefined) break;
    const step = b.progress - a.progress;
    const part = step > 0 ? Math.min(1, Math.max(0, (metre - a.progress) / step)) : 0;
    const pose = blendPoses(a, b, part);
    const between = (values: readonly number[]) => {
      const from = values[j] ?? 0;
      return from + ((values[j + 1] ?? from) - from) * part;
    };
    lap.x.push(pose.x);
    lap.y.push(pose.y);
    lap.speed.push(pose.speed);
    lap.pedal.push(pose.pedal);
    lap.grip.push(between(grips));
    lap.time.push(between(times));
  }
  return { ...lap, pedal: smooth(lap.pedal), grip: smooth(lap.grip) };
}
