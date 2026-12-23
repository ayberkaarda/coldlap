import { describe, expect, test } from "vitest";
import { placeOf, study as studyLap } from "../analysis/study.ts";
import { ReliefScene } from "../scene/relief.ts";
import { centred } from "../scene/placement.ts";
import { SceneRoad } from "../scene/road.ts";
import { placeSigns } from "../scene/signs.ts";
import { lapWith, roundTrip } from "../testing.ts";
import { sizeFor } from "./sizes.ts";
import { whyBoxes } from "./why-boxes.ts";

const WINDOWS = [
  [320, 568],
  [360, 640],
  [390, 844],
  [430, 932],
  [844, 390],
  [768, 1024],
  [1024, 768],
  [1200, 752],
  [1280, 720],
  [1280, 802],
  [1366, 768],
  [1440, 900],
  [1920, 1080],
  [2560, 1440],
] as const;

/** Uneven roads with bends close together, driven slowly where they turn. */
const ROADS = Array.from({ length: 40 }, (_, i) => {
  const wave = (turns: number, k: number) => (angle: number) =>
    Math.sin(turns * angle + 1.7 * i * k + k) * (0.6 + 0.4 * Math.cos(2.3 * i + k));
  const [a, b, c] = [wave(2, 1), wave(3, 2), wave(5, 3)];
  const track = roundTrip(
    (angle) => 36 * (1 + 0.24 * a(angle) + 0.18 * b(angle) + 0.08 * c(angle)),
    1 + (i % 4) * 0.3,
  );
  const { curvature, spacing, nodes } = track;
  const lap = lapWith(track, (metre) => {
    const bend = Math.abs(curvature[Math.round(metre / spacing) % nodes] ?? 0);
    return Math.min(22, Math.sqrt(11 / Math.max(bend, 0.01)));
  });
  return { track, lap };
});

describe("signs over the lap", () => {
  test.each(WINDOWS)("all find a place of their own at %i x %i", (width, height) => {
    const tall = width < 720 && height > width * 0.8;
    const { relief, signs: room, signCount, above } = whyBoxes(sizeFor({ width, height, tall }, "why"));
    for (const { track, lap } of ROADS) {
      const study = studyLap(track, lap, null, signCount);
      const scene = new ReliefScene(new SceneRoad(track, centred(track, !tall)), study, relief);
      const signs = placeSigns(
        study.worst.map((section) => scene.placeOf(placeOf(study, section))),
        room,
      );
      expect(signs).toHaveLength(study.worst.length);
      signs.forEach(({ x, y }, i) => {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(x + room.width).toBeLessThanOrEqual(width);
        expect(y + room.height).toBeLessThanOrEqual(above);
        for (const other of signs.slice(i + 1)) {
          const apart =
            Math.abs(x - other.x) >= room.width || Math.abs(y - other.y) >= room.height;
          expect(apart).toBe(true);
        }
      });
    }
  });
});
