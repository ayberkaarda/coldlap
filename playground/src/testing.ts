/** Roads and laps for the tests. */

import { COLUMNS, type Ending, type Recording } from "./replay/recording.ts";
import { DRAWN_HALF_WIDTH } from "./sim/drawing.ts";
import { trackFromLine, type Track } from "./sim/track.ts";

/** A road through the given shape. `radiusAt` gets an angle and returns metres from the middle. */
export function roundTrip(radiusAt: (angle: number) => number, stretch = 1): Track {
  const nodes = 600;
  const line = Float64Array.from({ length: 2 * nodes }, (_, i) => {
    const angle = (2 * Math.PI * Math.floor(i / 2)) / nodes;
    const radius = radiusAt(angle);
    return i % 2 === 0 ? stretch * radius * Math.cos(angle) : radius * Math.sin(angle);
  });
  return trackFromLine(line, DRAWN_HALF_WIDTH);
}

/** Two long sides and two bends. */
export const oval = (): Track => roundTrip(() => 20, 3);

/** A lap along the middle of the road. `speedAt` gets the metre and returns m/s. */
export function lapWith(
  track: Track,
  speedAt: (metre: number) => number,
  ending: Ending = "finished",
  until = track.length,
): Recording {
  const interval = 0.05;
  const rows: number[] = [];
  let progress = 0;
  let time = 0;
  for (;;) {
    const speed = speedAt(progress);
    const exact = progress / track.spacing;
    const node = Math.floor(exact) % track.nodes;
    const next = (node + 1) % track.nodes;
    const part = exact - Math.floor(exact);
    const at = (i: number, axis: number) => track.points[2 * i + axis] ?? 0;
    const x = at(node, 0) + (at(next, 0) - at(node, 0)) * part;
    const y = at(node, 1) + (at(next, 1) - at(node, 1)) * part;
    const heading = Math.atan2(at(next, 1) - at(node, 1), at(next, 0) - at(node, 0));
    const values = { x, y, heading, speed, steer: 0, pedal: 0, slip: 0, progress };
    rows.push(...COLUMNS.map((column) => values[column]));
    if (progress >= until) {
      time -= (progress - until) / speed;
      break;
    }
    progress += speed * interval;
    time += interval;
  }
  return {
    decisions: 1,
    ending,
    time,
    interval,
    moments: rows.length / COLUMNS.length,
    data: Float32Array.from(rows),
  };
}
