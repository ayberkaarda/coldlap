import { describe, expect, test } from "vitest";
import { centred } from "../scene/placement.ts";
import { SceneRoad } from "../scene/road.ts";
import { VEHICLE } from "../sim/vehicle.ts";
import { roundTrip } from "../testing.ts";
import { command, noControls, Racer } from "./racer.ts";

const track = roundTrip(() => 25);
const road = new SceneRoad(track, centred(track, true));

/** Drives a whole lap with the keys, with the throttle only below 9 m/s. */
function driveRound(frame: (count: number) => number): Racer {
  const racer = new Racer(road);
  for (let count = 0; !racer.isOver && count < 20_000; count++) {
    const { x, y, heading, speed } = racer.at();
    // The road is a circle around (0, 0), driven to the left. The driver looks 4 m ahead.
    const ahead = Math.hypot(x + 4 * Math.cos(heading), y + 4 * Math.sin(heading));
    racer.controls.left = ahead > 25;
    racer.controls.throttle = speed < 9;
    racer.advance(frame(count));
  }
  return racer;
}

describe("driving", () => {
  test("a held key never asks for more than the tyres can give", () => {
    for (const speed of [1, 5, 10, 20, 27]) {
      const [steering] = command({ ...noControls(), left: true }, speed);
      const across = (speed ** 2 * Math.tan(steering * VEHICLE.MAX_STEER)) / VEHICLE.WHEELBASE;
      expect(across).toBeLessThanOrEqual(VEHICLE.GRIP);
      expect(steering).toBeGreaterThan(0);
    }
    expect(command({ ...noControls(), left: true, right: true }, 5)[0]).toBe(0);
    expect(command({ ...noControls(), throttle: true, brake: true }, 5)[1]).toBe(-1);
  });

  test("does not depend on how often the screen is painted", () => {
    const after = (frames: number) => {
      const racer = new Racer(road);
      racer.controls.throttle = true;
      for (let i = 0; i < frames; i++) racer.advance(1 / frames);
      return racer;
    };
    expect(after(144).time).toBe(after(30).time);
    expect(after(144).at().speed).toBeCloseTo(after(30).at().speed, 9);
    expect(after(144).at().speed).toBeGreaterThan(3);
  });

  test("finishes a lap with a time between two steps", () => {
    const racer = driveRound((count) => (count % 2 === 0 ? 0.013 : 0.019));
    expect(racer.ending).toBe("finished");
    const recording = racer.recording();
    expect(recording.time).toBeGreaterThan(track.length / 11);
    expect(recording.time / VEHICLE.TIME_STEP).not.toBe(Math.round(recording.time / VEHICLE.TIME_STEP));
  });

  test("ends when the car leaves the road", () => {
    const racer = new Racer(road);
    racer.controls.throttle = true;
    for (let i = 0; i < 1000 && !racer.isOver; i++) racer.advance(0.02);
    expect(racer.ending).toBe("left_road");
    expect(racer.recording().moments).toBeGreaterThan(10);
  });
});
