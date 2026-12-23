/** A lap as the scene shows it: the recorded moments, and how the car comes to rest afterwards. */

import { blendPoses, poseAt, type Pose } from "../replay/pose.ts";
import type { Ending, Recording } from "../replay/recording.ts";
import { VEHICLE } from "../sim/vehicle.ts";
import { clamp } from "./maths.ts";
import { placePose } from "./placement.ts";
import type { SceneRoad } from "./road.ts";

/** Moments per second of every recording. */
export const RATE = 20;

/** What the scene needs to know about a car that drives. */
export interface Lap {
  /** Seconds until the lap is over. */
  readonly end: number;
  /** Seconds until nothing moves any more. */
  readonly last: number;
  readonly ending: Ending | null;
  /** Moments on the road. The rest only shows how the car comes to rest. */
  readonly driven: number;
  readonly poses: readonly Pose[];
  at(time: number): Pose;
  /** Heading without the small corrections, for the camera. */
  direction(time: number): number;
}

const ROLL_SECONDS = 2;
const ROLL_BRAKE = 6;
const LOOSE_GROUND = 7;
const HARD_STOP = 24;

/** After the finish line the car rolls on along the road. */
function rollOut(road: SceneRoad, finish: Pose): Pose[] {
  const node = road.node(finish.progress);
  const middle = road.beside(node, 0);
  const [right] = [road.beside(node, 1)];
  let aside =
    (finish.x - middle[0]) * (right[0] - middle[0]) + (finish.y - middle[1]) * (right[1] - middle[1]);
  let { speed, progress } = finish;
  const poses: Pose[] = [];
  for (let i = 0; i < ROLL_SECONDS * RATE; i++) {
    speed = Math.max(0, speed - ROLL_BRAKE / RATE);
    progress += speed / RATE;
    aside *= 0.96;
    const exact = progress / road.spacing;
    const from = Math.floor(exact) % road.nodes;
    const to = (from + 1) % road.nodes;
    const part = exact - Math.floor(exact);
    const [ax, ay] = road.beside(from, aside);
    const [bx, by] = road.beside(to, aside);
    const before = poses.at(-1) ?? finish;
    const x = ax + (bx - ax) * part;
    const y = ay + (by - ay) * part;
    const far = Math.hypot(x - before.x, y - before.y) > 0.05;
    const heading = far ? Math.atan2(y - before.y, x - before.x) : before.heading;
    poses.push({ ...finish, x, y, heading, speed, progress, steer: 0, slip: 0 });
  }
  return poses;
}

/** After leaving the road the car brakes on loose ground. It never rolls back onto the road. */
function runWide(road: SceneRoad, left: Pose, brake = LOOSE_GROUND): Pose[] {
  const node = road.node(left.progress);
  const toRoad = (x: number, y: number) => {
    let nearest = Infinity;
    for (let k = -12; k < 40; k++) {
      const [px, py] = road.beside((node + k + road.nodes) % road.nodes, 0);
      nearest = Math.min(nearest, Math.hypot(px - x, py - y));
    }
    return nearest;
  };
  const start = toRoad(left.x, left.y);
  const poses: Pose[] = [];
  let { x, y, heading, speed } = left;
  while (speed > 0 && poses.length < 4 * RATE) {
    speed = Math.max(0, speed - brake / RATE);
    const most = 4 / (speed + 0.1);
    heading += clamp((speed * Math.tan(left.steer)) / VEHICLE.WHEELBASE, -most, most) / RATE;
    x += (Math.cos(heading) * speed) / RATE;
    y += (Math.sin(heading) * speed) / RATE;
    if (toRoad(x, y) < start - 0.25) {
      if (brake < HARD_STOP) return runWide(road, left, HARD_STOP);
      break;
    }
    poses.push({ ...left, x, y, heading, speed, pedal: -1 });
  }
  poses.push({ ...(poses.at(-1) ?? left), speed: 0 });
  return poses;
}

function averageDirection(poses: readonly Pose[], driven: number, time: number): number {
  let x = 0;
  let y = 0;
  for (let k = -4; k <= 9; k++) {
    const pose = poses[clamp(Math.round(time * RATE) + k, 0, driven - 1)];
    if (pose === undefined) continue;
    x += Math.cos(pose.heading);
    y += Math.sin(pose.heading);
  }
  return Math.atan2(y, x);
}

export class RecordedLap implements Lap {
  readonly poses: readonly Pose[];
  readonly driven: number;
  readonly end: number;
  readonly last: number;
  readonly ending: Ending;

  constructor(
    readonly recording: Recording,
    road: SceneRoad,
  ) {
    const poses = Array.from({ length: recording.moments }, (_, i) =>
      placePose(road.placement, poseAt(recording, i)),
    );
    const final = poses.at(-1);
    this.driven = poses.length;
    this.ending = recording.ending;
    this.end = recording.time;
    if (final !== undefined && recording.ending === "finished") poses.push(...rollOut(road, final));
    if (final !== undefined && recording.ending === "left_road") poses.push(...runWide(road, final));
    this.poses = poses;
    this.last = Math.max(this.end, (poses.length - 1) / RATE);
  }

  at(time: number): Pose {
    const exact = clamp(time * RATE, 0, this.poses.length - 1);
    const from = Math.floor(exact);
    const a = this.poses[from]!;
    const b = this.poses[Math.min(this.poses.length - 1, from + 1)]!;
    return blendPoses(a, b, exact - from);
  }

  direction(time: number): number {
    return averageDirection(this.poses, this.driven, time);
  }
}
