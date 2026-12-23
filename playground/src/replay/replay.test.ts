// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { INPUTS } from "../sim/car.ts";
import { DRAWN_HALF_WIDTH } from "../sim/drawing.ts";
import { trackFromLine } from "../sim/track.ts";
import { VEHICLE } from "../sim/vehicle.ts";
import { driveLap } from "./lap.ts";
import { readReplay, ReplayFileError, valueAt } from "./recording.ts";
import { decodeTrack, encodeTrack, rounded } from "./share.ts";

const bytes = readFileSync("../golden/replay.bin");
const file = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);

const circle = (radius: number) =>
  trackFromLine(
    Float64Array.from({ length: 800 }, (_, i) => {
      const angle = (2 * Math.PI * Math.floor(i / 2)) / 400;
      return radius * (i % 2 === 0 ? Math.cos(angle) : Math.sin(angle));
    }),
    DRAWN_HALF_WIDTH,
  );

/** Keeps to the middle at about 6 m/s. */
const steady = (seen: Float32Array) => {
  const at = (name: string) => seen[INPUTS.indexOf(name)] ?? NaN;
  const steer =
    Math.atan(at("curvature_0") * VEHICLE.WHEELBASE) + 0.05 * (at("distance_+90") - at("distance_-90"));
  return Promise.resolve(Float32Array.of(steer / VEHICLE.MAX_STEER, 6 - at("speed")));
};

describe("replay file", () => {
  test("holds a track and a whole lap", () => {
    const { track, recording } = readReplay(file);
    expect(recording.ending).toBe("finished");
    expect(recording.moments * recording.interval).toBeCloseTo(recording.time, 0);
    const last = recording.moments - 1;
    expect(valueAt(recording, 0, "speed")).toBe(0);
    expect(valueAt(recording, last, "progress")).toBeCloseTo(track.length, 1);
    expect(valueAt(recording, 0, "x")).toBeCloseTo(track.points[0] ?? NaN, 3);
  });

  test("is refused when it is damaged", () => {
    const damaged = (change: (view: DataView) => void) => {
      const copy = file.slice(0);
      change(new DataView(copy));
      return copy;
    };
    const cases = [
      new ArrayBuffer(0),
      file.slice(0, 100),
      file.slice(0, file.byteLength - 4),
      damaged((view) => { view.setUint8(0, 0); }),
      damaged((view) => { view.setUint16(4, 9, true); }),
      damaged((view) => { view.setUint16(6, 7, true); }),
      damaged((view) => { view.setUint32(8, 0xffffffff, true); }),
      damaged((view) => { view.setUint32(12, 0, true); }),
      damaged((view) => { view.setFloat32(24, NaN, true); }),
      damaged((view) => { view.setFloat32(40, Infinity, true); }),
      damaged((view) => { view.setFloat32(40, 500, true); }),
    ];
    for (const one of cases) expect(() => readReplay(one)).toThrow(ReplayFileError);
  });
});

describe("a driven lap", () => {
  test("ends at the finish line", async () => {
    const track = circle(20);
    const lap = await driveLap(track, steady, 5);
    expect(lap.ending).toBe("finished");
    expect(lap.decisions).toBe(5);
    expect(lap.time).toBeGreaterThan(track.length / 6);
    expect(valueAt(lap, lap.moments - 1, "progress")).toBeGreaterThanOrEqual(track.length);
  });

  test("ends where the car leaves the road", async () => {
    const lap = await driveLap(circle(20), () => Promise.resolve(Float32Array.of(0, 1)), 0);
    expect(lap.ending).toBe("left_road");
    const last = lap.moments - 1;
    const away = Math.hypot(valueAt(lap, last, "x"), valueAt(lap, last, "y")) - 20;
    expect(away + VEHICLE.HALF_WIDTH).toBeGreaterThan(DRAWN_HALF_WIDTH - 0.01);
  });

  test("ends when the car waits forever", async () => {
    const track = circle(20);
    const lap = await driveLap(track, () => Promise.resolve(new Float32Array(2)), 0);
    expect(lap.ending).toBe("out_of_time");
    expect(lap.time).toBeCloseTo(track.length / 3 + 10, 0);
  });
});

describe("a track in a link", () => {
  test("comes back exactly", () => {
    const track = rounded(circle(40));
    const text = encodeTrack(track);
    expect(text).toMatch(/^1[\w-]+$/);
    expect(text.length).toBeLessThan(track.length * 3);
    const back = decodeTrack(text);
    expect(back?.points).toEqual(track.points);
    expect(back?.curvature).toEqual(track.curvature);
  });

  test("is ignored when it is not one", () => {
    const good = encodeTrack(rounded(circle(40)));
    const bad = ["", "1", "2" + good.slice(1), good.slice(0, 80), good + "!", "1" + "A".repeat(400)];
    bad.push("1" + "f".repeat(7000), `1${"_".repeat(200)}`, "1<script>");
    for (const text of bad) expect(decodeTrack(text), text.slice(0, 20)).toBeNull();
  });
});
