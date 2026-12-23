import { describe, expect, test } from "vitest";
import { lapWith, oval, roundTrip } from "../testing.ts";
import { findBends } from "./bends.ts";
import { byMetre } from "./by-metre.ts";
import { placeOf, sectionAt, study } from "./study.ts";

const road = oval();

describe("bends", () => {
  test("a circle that is wide enough has none", () => {
    expect(findBends(roundTrip(() => 40))).toEqual([]);
  });

  test("an oval has two to the left, none cut in two by the start", () => {
    const bends = findBends(road);
    expect(bends.map(({ side }) => side)).toEqual([1, 1]);
    // The ends of an ellipse have a radius of b² / a.
    for (const { radius } of bends) expect(radius).toBeCloseTo(400 / 60, 0);
  });
});

describe("a lap by metre", () => {
  test("has the exact time at every metre", () => {
    const lap = byMetre(lapWith(road, () => 10), road.length);
    expect(lap.speed).toHaveLength(Math.floor(road.length) + 1);
    expect(lap.time[100]).toBeCloseTo(10, 2);
    expect(lap.time.at(-1)).toBeCloseTo(road.length / 10, 1);
  });

  test("ends where the car left the road", () => {
    const lap = byMetre(lapWith(road, () => 10, "left_road", 60), road.length);
    expect(lap.speed).toHaveLength(61);
  });
});

describe("study", () => {
  const reference = lapWith(road, () => 12);
  const [bend] = findBends(road).slice(-1);
  const middle = (bend?.middle ?? 0) * road.spacing;
  const slowInOneBend = lapWith(road, (metre) => (Math.abs(metre - middle) < 10 ? 6 : 12));

  test("finds the bend in which the time is lost", () => {
    const { worst, total, sections } = study(road, slowInOneBend, reference, 4);
    expect(worst).toHaveLength(1);
    expect(Math.abs((worst[0]?.middle ?? 0) - middle)).toBeLessThan(2);
    // 20 m at 6 m/s instead of 12 m/s.
    expect(worst[0]?.reference?.loss).toBeCloseTo(20 / 6 - 20 / 12, 0);
    expect(total).toBeCloseTo(slowInOneBend.time - reference.time, 5);
    const sum = sections.reduce((all, section) => all + (section.reference?.loss ?? 0), 0);
    expect(sum).toBeCloseTo(total ?? NaN, 0);
  });

  test("points at the place where the loss grows fastest", () => {
    const result = study(road, slowInOneBend, reference, 4);
    const [worst] = result.worst;
    expect(worst).toBeDefined();
    if (worst) expect(Math.abs(placeOf(result, worst) - middle)).toBeLessThan(11);
  });

  test("shows the slowest bends if there is no reference", () => {
    const { worst, behind, total } = study(road, slowInOneBend, null, 1);
    expect([behind, total]).toEqual([null, null]);
    expect(worst[0]?.own.slowest).toBeCloseTo(6 * 3.6, 0);
  });

  test("says nothing about bends that the car never reached", () => {
    const left = study(road, lapWith(road, () => 10, "left_road", 40), reference, 4);
    expect(left.end).toBe(40);
    expect(left.total).toBeNull();
    for (const section of left.sections) expect(section.from).toBeLessThan(40);
  });

  test("copes with a lap that never moved and with a road without bends", () => {
    const stuck = { ...lapWith(road, () => 10, "out_of_time", 0), time: 60 };
    expect(study(road, stuck, reference, 4)).toMatchObject({ end: 0, sections: [], worst: [] });
    const wide = roundTrip(() => 40);
    const result = study(wide, lapWith(wide, () => 10), null, 4);
    expect(sectionAt(result, 30)).toBeNull();
  });
});
