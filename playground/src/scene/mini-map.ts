import type { Frame } from "./frame.ts";
import type { MiniMap } from "./layout.ts";
import { css } from "./maths.ts";
import { ROAD } from "./palette.ts";
import type { SceneRoad } from "./road.ts";

export interface MapDot {
  readonly x: number;
  readonly y: number;
  readonly colour: string;
  readonly radius: number;
}

/** The whole track in the corner, with the cars on it. */
export function drawMiniMap(
  { c, width }: Frame,
  road: SceneRoad,
  map: MiniMap,
  dots: readonly MapDot[],
  opacity: number,
): void {
  const { left, right, top, bottom } = road.bounds;
  const scale = Math.min(
    (map.width - map.line) / (right - left),
    (map.height - map.line) / (bottom - top),
  );
  const shiftX = width - map.right - map.line / 2 - right * scale;
  const shiftY = map.top + (map.height - (bottom - top) * scale) / 2 - top * scale;
  c.save();
  c.globalAlpha = opacity;
  c.lineJoin = "round";
  c.beginPath();
  for (let i = 0; i < road.nodes; i++) {
    c.lineTo(shiftX + road.points[2 * i]! * scale, shiftY + road.points[2 * i + 1]! * scale);
  }
  c.closePath();
  c.strokeStyle = css(ROAD);
  c.lineWidth = map.line;
  c.stroke();
  for (const dot of dots) {
    c.beginPath();
    c.arc(shiftX + dot.x * scale, shiftY + dot.y * scale, dot.radius, 0, 2 * Math.PI);
    c.fillStyle = dot.colour;
    c.fill();
    if (dot.radius < 5) continue;
    c.lineWidth = 2;
    c.strokeStyle = "#fff";
    c.stroke();
  }
  c.restore();
}
