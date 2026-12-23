/** What is drawn on the map: fresh asphalt under the pointer, and the road that came out of it. */

import type { Frame } from "./frame.ts";
import { css, easeOut, mix } from "./maths.ts";
import { CAR, INK, ROAD, SHOULDER } from "./palette.ts";

export interface Mark {
  readonly x: number;
  readonly y: number;
}

/** Points are x0, y0, x1, y1, … in scene metres. */
export type MapInk =
  | { readonly kind: "stroke"; readonly stroke: Float64Array }
  | { readonly kind: "refused"; readonly stroke: Float64Array; readonly marks: readonly Mark[] }
  | {
      readonly kind: "points";
      /** The curve through the movable points. */
      readonly stroke: Float64Array;
      readonly road: Float64Array | null;
      readonly marks: readonly Mark[];
    }
  | { readonly kind: "repaired"; readonly stroke: Float64Array; readonly road: Float64Array };

export const DRAWN_ROAD_WIDTH = 6.4;

/** `formed` is the part of the way from the stroke to the repaired road, 0 to 1. */
export function drawMapInk(frame: Frame, ink: MapInk, formed: number): void {
  const { stroke } = ink;
  if (stroke.length < 2) return;
  switch (ink.kind) {
    case "stroke":
      drawAsphalt(frame, stroke, false);
      drawLine(frame, stroke, false);
      drawRing(frame, { x: stroke[0]!, y: stroke[1]! }, 1.25, false);
      break;
    case "refused":
      drawAsphalt(frame, stroke, false);
      drawLine(frame, stroke, false);
      for (const mark of ink.marks) drawRing(frame, mark, 1.5, true);
      break;
    case "points":
      drawAsphalt(frame, ink.road ?? stroke, true);
      drawLine(frame, stroke, true);
      for (const mark of ink.marks) drawRing(frame, mark, 1.5, true);
      break;
    case "repaired":
      drawAsphalt(frame, bendTowards(ink.stroke, ink.road, easeOut(formed)), true);
      drawLine(frame, stroke, false);
      break;
  }
}

const nearestOf = new WeakMap<Float64Array, Float64Array>();

/** The road on its way from the drawn line to the repaired one. */
function bendTowards(stroke: Float64Array, road: Float64Array, part: number): Float64Array {
  let start = nearestOf.get(road);
  if (start === undefined) {
    start = new Float64Array(road.length);
    for (let i = 0; i < road.length; i += 2) {
      let nearest = Infinity;
      for (let j = 0; j < stroke.length; j += 2) {
        const distance = Math.hypot(stroke[j]! - road[i]!, stroke[j + 1]! - road[i + 1]!);
        if (distance >= nearest) continue;
        nearest = distance;
        start[i] = stroke[j]!;
        start[i + 1] = stroke[j + 1]!;
      }
    }
    nearestOf.set(road, start);
  }
  return road.map((value, i) => mix(start[i]!, value, part));
}

function trace({ c, camera }: Frame, points: Float64Array, closed: boolean): void {
  c.beginPath();
  for (let i = 0; i < points.length; i += 2) {
    const at = camera.project(points[i]!, points[i + 1]!, 0);
    c.lineTo(at[0], at[1]);
  }
  if (closed) c.closePath();
}

function drawAsphalt(frame: Frame, points: Float64Array, closed: boolean): void {
  const { c, camera } = frame;
  const scale = camera.focal / camera.z;
  c.lineCap = "round";
  c.lineJoin = "round";
  trace(frame, points, closed);
  c.strokeStyle = css(SHOULDER);
  c.lineWidth = (DRAWN_ROAD_WIDTH + 1.9) * scale;
  c.stroke();
  c.strokeStyle = css(ROAD);
  c.lineWidth = DRAWN_ROAD_WIDTH * scale;
  c.stroke();
}

function drawLine(frame: Frame, points: Float64Array, closed: boolean): void {
  trace(frame, points, closed);
  frame.c.strokeStyle = "rgba(255,255,255,.75)";
  frame.c.lineWidth = 1.5;
  frame.c.stroke();
}

function drawRing({ c, camera }: Frame, { x, y }: Mark, size: number, warning: boolean): void {
  const scale = camera.focal / camera.z;
  const at = camera.project(x, y, 0);
  c.beginPath();
  c.arc(at[0], at[1], Math.max(22, (DRAWN_ROAD_WIDTH / 2) * scale * size), 0, 2 * Math.PI);
  if (warning) {
    c.lineWidth = 6;
    c.strokeStyle = "#fff";
    c.stroke();
  }
  c.lineWidth = 3.5;
  c.strokeStyle = CAR;
  c.stroke();
}

/** The drawn line over the finished road, when the visitor comes back to the map. */
export function drawStrokeOverRoad(frame: Frame, stroke: Float64Array): void {
  trace(frame, stroke, false);
  frame.c.strokeStyle = INK;
  frame.c.lineWidth = 1.5;
  frame.c.stroke();
}
