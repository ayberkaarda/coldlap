/** Upright things beside the road, and marks that explain what happened. */

import type { Pose } from "../replay/pose.ts";
import { RAY_DEGREES } from "../sim/car.ts";
import { polygon, shadowPolygon, type Spot } from "./camera.ts";
import { hazeAt, SHADOW_X, SHADOW_Y, type Frame } from "./frame.ts";
import { blend, css, hash, mix, prefersStill, type Colour } from "./maths.ts";
import { CAR, FONT, HAZE, INK, PAPER, SENSOR } from "./palette.ts";
import { POST_HEIGHT, type Post, type SceneRoad } from "./road.ts";

const POST_RED: Colour = [190, 42, 34];
const POST_WHITE: Colour = [246, 246, 244];
const POST_STRIPES = 5;

export function addPostShadow({ c, camera }: Frame, { x, y }: Post): void {
  const w = 0.05;
  const endX = x + POST_HEIGHT * SHADOW_X;
  const endY = y + POST_HEIGHT * SHADOW_Y;
  polygon(c, camera, [
    [x - w, y + w, 0],
    [x + w, y - w, 0],
    [endX + w, endY - w, 0],
    [endX - w, endY + w, 0],
  ]);
}

export function drawPost({ c, camera, closeness }: Frame, { x, y }: Post, depth: number): void {
  const haze = hazeAt(depth) * closeness;
  c.lineWidth = Math.max(0.7, (0.085 * camera.focal) / depth);
  for (let i = 0; i < POST_STRIPES; i++) {
    const from = camera.project(x, y, (POST_HEIGHT * i) / POST_STRIPES);
    const to = camera.project(x, y, (POST_HEIGHT * (i + 1)) / POST_STRIPES);
    c.strokeStyle = css(blend(i % 2 === 0 ? POST_RED : POST_WHITE, HAZE, haze));
    c.beginPath();
    c.moveTo(from[0], from[1]);
    c.lineTo(to[0], to[1]);
    c.stroke();
  }
}

const GATE_NODE = 2;
const FLAG_LOW = 0.68;
/** Lower than the camera behind the car, so the flags stay below the horizon and the text. */
export const FLAG_HIGH = 1.36;
const FLAG_ROWS = 3;
const FLAG_COLUMNS = 5;
const FLAG_SQUARE = 0.21;

/** The two flags at the start line, left and right of the road. */
export function gatePlaces(road: SceneRoad): Spot[] {
  const aside = road.halfWidth[GATE_NODE]! + 1.2;
  return [road.beside(GATE_NODE, -aside), road.beside(GATE_NODE, aside)];
}

export function addGateShadow({ c, camera }: Frame, places: readonly Spot[]): void {
  const w = 0.05;
  for (const [x, y] of places) {
    const endX = x + SHADOW_X * FLAG_HIGH;
    const endY = y + SHADOW_Y * FLAG_HIGH;
    polygon(c, camera, [
      [x - w, y + w, 0],
      [x + w, y - w, 0],
      [endX + w, endY - w, 0],
      [endX - w, endY + w, 0],
    ]);
  }
}

export function drawGate({ c, camera }: Frame, road: SceneRoad, places: readonly Spot[], time: number) {
  const still = prefersStill();
  const tangentX = road.tangent[2 * GATE_NODE]!;
  const tangentY = road.tangent[2 * GATE_NODE + 1]!;
  places.forEach(([x, y], side) => {
    const foot = camera.project(x, y, 0);
    if (foot[2] < 0.8) return;
    const top = camera.project(x, y, FLAG_HIGH + 0.06);
    c.strokeStyle = "#3c444c";
    c.lineWidth = Math.max(1, (0.055 * camera.focal) / foot[2]);
    c.beginPath();
    c.moveTo(foot[0], foot[1]);
    c.lineTo(top[0], top[1]);
    c.stroke();
    const away = side === 0 ? -1 : 1;
    const at = (column: number, row: number): Spot => {
      const wave = still ? 0 : 0.05 * column * Math.sin(time * 6 - column * 1.3 + side);
      const out = away * column * FLAG_SQUARE;
      return [
        x - tangentY * out + tangentX * wave,
        y + tangentX * out + tangentY * wave,
        mix(FLAG_LOW, FLAG_HIGH, row / FLAG_ROWS),
      ];
    };
    for (let row = 0; row < FLAG_ROWS; row++) {
      for (let column = 0; column < FLAG_COLUMNS; column++) {
        c.beginPath();
        polygon(c, camera, [
          at(column, row),
          at(column + 1, row),
          at(column + 1, row + 1),
          at(column, row + 1),
        ]);
        c.fillStyle = (row + column) % 2 === 0 ? "#f4f5f3" : "#23282e";
        c.fill();
      }
    }
  });
}

/** A board beside a car that left the road. */
export interface Board {
  readonly x: number;
  readonly y: number;
  readonly heading: number;
  /** Seconds after which it stands there. */
  readonly from: number;
  readonly big: string;
  readonly small: string;
}

const BOARD_HALF = 1.05;
const BOARD_LOW = 0.8;
const BOARD_HIGH = 1.85;

const boardSpot = ({ x, y, heading }: Board, aside: number, z: number): Spot => [
  x - Math.sin(heading) * aside,
  y + Math.cos(heading) * aside,
  z,
];

export function addBoardShadow({ c, camera }: Frame, board: Board): void {
  const fall = (aside: number, z: number): Spot => {
    const [x, y] = boardSpot(board, aside, 0);
    return [x + SHADOW_X * z, y + SHADOW_Y * z, 0];
  };
  shadowPolygon(c, camera, [
    fall(-0.95, 0.75),
    fall(0.95, 0.75),
    fall(0.95, 1.75),
    fall(-0.95, 1.75),
  ]);
}

export function drawBoard({ c, camera }: Frame, board: Board): void {
  const at = (aside: number, z: number) => camera.project(...boardSpot(board, aside, z));
  const topLeft = at(-BOARD_HALF, BOARD_HIGH);
  const topRight = at(BOARD_HALF, BOARD_HIGH);
  const lowLeft = at(-BOARD_HALF, BOARD_LOW);
  const lowRight = at(BOARD_HALF, BOARD_LOW);
  const depth = topLeft[2];
  if (Math.min(depth, topRight[2]) < 0.9) return;
  c.strokeStyle = "#59616a";
  c.lineWidth = Math.max(1, (0.06 * camera.focal) / depth);
  for (const aside of [-0.7 * BOARD_HALF, 0.7 * BOARD_HALF]) {
    const foot = at(aside, 0);
    const head = at(aside, BOARD_LOW);
    c.beginPath();
    c.moveTo(foot[0], foot[1]);
    c.lineTo(head[0], head[1]);
    c.stroke();
  }
  c.beginPath();
  for (const spot of [topLeft, topRight, lowRight, lowLeft]) c.lineTo(spot[0], spot[1]);
  c.closePath();
  c.fillStyle = PAPER;
  c.fill();
  c.strokeStyle = INK;
  c.lineWidth = Math.max(1, (0.045 * camera.focal) / depth);
  c.stroke();
  // From behind or from far away nobody can read it.
  if (topRight[0] < topLeft[0] || depth > 45) return;
  const [width, height] = [210, 105];
  c.save();
  c.transform(
    (topRight[0] - topLeft[0]) / width,
    (topRight[1] - topLeft[1]) / width,
    (lowLeft[0] - topLeft[0]) / height,
    (lowLeft[1] - topLeft[1]) / height,
    topLeft[0],
    topLeft[1],
  );
  c.textAlign = "center";
  c.textBaseline = "alphabetic";
  c.fillStyle = "#b3221b";
  c.font = `700 56px ${FONT}`;
  c.fillText(board.big, width / 2, 55, width - 16);
  c.fillStyle = INK;
  c.font = `600 26px ${FONT}`;
  c.fillText(board.small, width / 2, 90, width - 16);
  c.restore();
}

/** What the distance sensors measured, laid on the ground. `distances` go from right to left. */
export function drawSensors({ c, camera }: Frame, pose: Pose, distances: ArrayLike<number>): void {
  const ends = RAY_DEGREES.map((degrees, i): Spot => {
    // A positive angle is to the left, and y points down in the scene.
    const angle = pose.heading - (degrees * Math.PI) / 180;
    const distance = distances[i] ?? 0;
    return [pose.x + Math.cos(angle) * distance, pose.y + Math.sin(angle) * distance, 0];
  });
  c.beginPath();
  polygon(c, camera, [...ends, [pose.x, pose.y, 0]]);
  c.fillStyle = "rgba(255,214,92,.30)";
  c.fill();
  for (const end of ends) {
    const angle = Math.atan2(end[1] - pose.y, end[0] - pose.x);
    const wx = -Math.sin(angle) * 0.035;
    const wy = Math.cos(angle) * 0.035;
    c.beginPath();
    polygon(c, camera, [
      [pose.x + wx, pose.y + wy, 0],
      [end[0] + wx, end[1] + wy, 0],
      [end[0] - wx, end[1] - wy, 0],
      [pose.x - wx, pose.y - wy, 0],
    ]);
    c.fillStyle = "rgba(255,222,120,.95)";
    c.fill();
    const depth = camera.depth(end[0], end[1], 0.12);
    if (depth <= 0.8) continue;
    const at = camera.project(end[0], end[1], 0.12);
    const radius = Math.max(2.4, (0.11 * camera.focal) / depth);
    c.beginPath();
    c.arc(at[0], at[1], radius, 0, 2 * Math.PI);
    c.fillStyle = SENSOR;
    c.fill();
    c.lineWidth = Math.max(1, radius * 0.28);
    c.strokeStyle = INK;
    c.stroke();
  }
}

/** A cross on the ground where the car left the road. */
export function drawCross({ c, camera }: Frame, pose: Pose): void {
  for (const [half, length, colour] of [
    [0.15, 0.72, "#fff"],
    [0.08, 0.65, CAR],
  ] as const) {
    c.beginPath();
    for (const turn of [Math.PI / 4, (3 * Math.PI) / 4]) {
      const cos = Math.cos(pose.heading + turn);
      const sin = Math.sin(pose.heading + turn);
      const at = (along: number, aside: number): Spot => [
        pose.x + cos * along - sin * aside,
        pose.y + sin * along + cos * aside,
        0,
      ];
      polygon(c, camera, [
        at(-length, -half),
        at(length, -half),
        at(length, half),
        at(-length, half),
      ]);
    }
    c.fillStyle = colour;
    c.fill();
  }
}

const DUST_SECONDS = 0.9;

/** Salt dust behind a car on loose ground. `ages` are the seconds since it passed each place. */
export function drawDust({ c, camera }: Frame, places: readonly { pose: Pose; age: number }[]) {
  places.forEach(({ pose, age }, i) => {
    if (age > DUST_SECONDS) return;
    for (let k = 0; k < 3; k++) {
      const x = pose.x + (hash(i, k) - 0.5) * 1.6;
      const y = pose.y + (hash(i, k + 5) - 0.5) * 1.6;
      const at = camera.project(x, y, 0.15 + age * 0.5);
      if (at[2] < 1) continue;
      const radius = ((0.16 + age * 0.75) * camera.focal) / at[2];
      const strength = (at[2] < 6 ? 0.15 : 0.24) * (1 - age / DUST_SECONDS);
      const cloud = c.createRadialGradient(at[0], at[1], 0, at[0], at[1], radius);
      cloud.addColorStop(0, `rgba(255,255,255,${strength.toFixed(3)})`);
      cloud.addColorStop(1, "rgba(255,255,255,0)");
      c.fillStyle = cloud;
      c.beginPath();
      c.arc(at[0], at[1], radius, 0, 2 * Math.PI);
      c.fill();
    }
  });
}
