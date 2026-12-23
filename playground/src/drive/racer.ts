/**
 * The car that the visitor drives. It is the same car with the same limits as that of the policy,
 * and it moves in the same fixed time steps, however fast the screen is.
 */

import { COLUMNS, type Ending, type Recording } from "../replay/recording.ts";
import { blendPoses, type Pose } from "../replay/pose.ts";
import type { Lap } from "../scene/lap.ts";
import { wrapAngle } from "../scene/maths.ts";
import { placePose } from "../scene/placement.ts";
import type { SceneRoad } from "../scene/road.ts";
import { ACTION_REPEAT, Car, DECISION_TIME } from "../sim/car.ts";
import { VEHICLE } from "../sim/vehicle.ts";

export interface Controls {
  left: boolean;
  right: boolean;
  throttle: boolean;
  brake: boolean;
}

export const noControls = (): Controls => ({
  left: false,
  right: false,
  throttle: false,
  brake: false,
});

/** Part of the grip that a pressed key may ask for. */
const GRIP_SHARE = 0.94;
/** Seconds in which the camera follows a change of the heading. */
const CAMERA_LAG = 0.18;

/**
 * Steering and pedal for the pressed keys. A key is either up or down, so it asks for as much
 * steering as the tyres can hold at this speed. The car itself is not changed by that.
 */
export function command(controls: Controls, speed: number): [steering: number, pedal: number] {
  const pedal = controls.brake ? -1 : controls.throttle ? 1 : 0;
  const tyres =
    pedal > 0
      ? Math.min(VEHICLE.MAX_DRIVE, VEHICLE.MAX_POWER / Math.max(speed, 0.1))
      : -pedal * VEHICLE.MAX_BRAKE;
  const across = GRIP_SHARE * Math.sqrt(VEHICLE.GRIP ** 2 - tyres ** 2);
  const angle = Math.atan((across * VEHICLE.WHEELBASE) / Math.max(speed * speed, 1));
  const most = Math.min(1, angle / VEHICLE.MAX_STEER);
  const side = (controls.left ? 1 : 0) - (controls.right ? 1 : 0);
  return [side * most, pedal];
}

export class Racer implements Lap {
  readonly controls = noControls();
  readonly poses: Pose[] = [];
  readonly end = Infinity;
  readonly last = Infinity;
  ending: Ending | null = null;
  /** Seconds since the start, or the exact time of the finished lap. */
  time = 0;
  readonly #car: Car;
  readonly #rows: number[] = [];
  #steps = 0;
  #waiting = 0;
  #before: Pose;
  #now: Pose;
  #direction: number;

  constructor(private readonly road: SceneRoad) {
    this.#car = new Car(road.track);
    this.#before = this.#pose(0);
    this.#now = this.#before;
    this.#direction = this.#now.heading;
    this.poses.push(this.#now);
  }

  get isOver(): boolean {
    return this.ending !== null;
  }

  get driven(): number {
    return this.poses.length;
  }

  #pose(pedal: number): Pose {
    const { state, progress } = this.#car;
    return placePose(this.road.placement, { ...state, pedal, progress });
  }

  /**
   * Moves the car by all time steps that fit into the passed time. The rest is kept.
   * True if the drive has ended.
   */
  advance(seconds: number): boolean {
    this.#waiting += seconds;
    // The small number keeps 40 frames of 25 ms from becoming 39 steps.
    while (this.ending === null && this.#waiting > VEHICLE.TIME_STEP - 1e-9) {
      this.#waiting -= VEHICLE.TIME_STEP;
      this.#step();
    }
    const turned = wrapAngle(this.#now.heading - this.#direction);
    this.#direction += turned * (1 - Math.exp(-seconds / CAMERA_LAG));
    return this.isOver;
  }

  #step(): void {
    const car = this.#car;
    const [steering, pedal] = command(this.controls, car.state.speed);
    if (this.#steps % ACTION_REPEAT === 0) this.#record(pedal);
    const before = car.progress;
    car.step(steering, pedal);
    this.#steps++;
    this.time = this.#steps * VEHICLE.TIME_STEP;
    this.#before = this.#now;
    this.#now = this.#pose(pedal);
    const { length } = this.road.track;
    if (car.failed) this.ending = "left_road";
    if (!car.failed && car.progress >= length) {
      this.ending = "finished";
      const part = (length - before) / (car.progress - before);
      this.time = (this.#steps - 1 + part) * VEHICLE.TIME_STEP;
    }
    if (this.ending !== null) this.#record(pedal);
    if (this.#steps % ACTION_REPEAT === 0) this.poses.push(this.#now);
  }

  #record(pedal: number): void {
    const { state, progress } = this.#car;
    this.#rows.push(
      state.x,
      state.y,
      state.heading,
      state.speed,
      state.steer,
      pedal,
      state.slip,
      progress,
    );
  }

  /** The car between its last two time steps, so that it moves evenly on every screen. */
  at(): Pose {
    const part = Math.min(1, this.#waiting / VEHICLE.TIME_STEP);
    return blendPoses(this.#before, this.#now, this.ending === null ? part : 1);
  }

  direction(): number {
    return this.#direction;
  }

  /** The finished drive in the same form as a lap of the policy. */
  recording(): Recording {
    return {
      decisions: 0,
      ending: this.ending ?? "out_of_time",
      time: this.time,
      interval: DECISION_TIME,
      moments: this.#rows.length / COLUMNS.length,
      data: Float32Array.from(this.#rows),
    };
  }
}

