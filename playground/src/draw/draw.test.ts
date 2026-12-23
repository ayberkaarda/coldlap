import { describe, expect, test } from "vitest";
import { keyMove, loopThrough, pickPoints } from "./control-points.ts";
import { flipped, marksOf, repairStroke, StrokeBuilder } from "./stroke.ts";

const ring = (count: number, part = 1) =>
  Float64Array.from({ length: 2 * count }, (_, i) => {
    const angle = ((2 * Math.PI * Math.floor(i / 2)) / count) * part;
    return 30 * (i % 2 === 0 ? Math.cos(angle) : Math.sin(angle));
  });

describe("control points", () => {
  test("the curve goes through every point and closes", () => {
    const points = pickPoints(ring(200), 14);
    expect(points).toHaveLength(14);
    const curve = loopThrough(points);
    points.forEach((point, i) => {
      expect(curve[24 * i]).toBeCloseTo(point.x);
      expect(curve[24 * i + 1]).toBeCloseTo(point.y);
    });
    expect(repairStroke(curve).problem).toBeNull();
  });

  test("arrow keys move by metres on the screen, with Shift further", () => {
    expect(keyMove("ArrowUp", false)).toEqual({ x: 0, y: -1 });
    expect(keyMove("ArrowRight", true)).toEqual({ x: 3, y: 0 });
    expect(keyMove("Tab", false)).toBeNull();
  });
});

describe("strokes", () => {
  test("ignore places that are too close to the last one", () => {
    const stroke = new StrokeBuilder(0.5);
    for (const x of [0, 0.2, 0.4, 1, 3]) stroke.add(x, 0);
    expect([...stroke.points]).toEqual([0, 0, 1, 0, 3, 0]);
    expect(stroke.length).toBe(3);
  });

  test("turn into the simulator's axes and back", () => {
    const stroke = ring(20);
    expect([...flipped(flipped(stroke))]).toEqual([...stroke]);
  });

  test("an open lap is marked at both of its ends", () => {
    const stroke = ring(100, 0.6);
    const result = repairStroke(stroke);
    expect(result.problem?.reason).toBe("open");
    const [end, start] = marksOf(stroke, result);
    expect(start).toEqual({ x: stroke[0], y: stroke[1] });
    expect(end?.x).toBeCloseTo(stroke.at(-2) ?? NaN);
    expect(end?.y).toBeCloseTo(stroke.at(-1) ?? NaN);
  });

  test("a crossing is marked where it is", () => {
    const eight = Float64Array.from({ length: 400 }, (_, i) => {
      const angle = (2 * Math.PI * Math.floor(i / 2)) / 200 + 1;
      return i % 2 === 0 ? 50 * Math.sin(angle) : 30 * Math.sin(2 * angle);
    });
    const result = repairStroke(eight);
    expect(result.problem?.reason).toBe("touches_itself");
    const [mark] = marksOf(eight, result);
    expect(Math.hypot(mark?.x ?? NaN, mark?.y ?? NaN)).toBeLessThan(8);
  });
});
