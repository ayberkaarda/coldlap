/** The salt flat. Drying salt breaks into polygons with raised rims; they carry the sense of speed. */

import { polygon, type Spot } from "./camera.ts";
import type { Frame } from "./frame.ts";
import { clamp, css, hash } from "./maths.ts";
import { HAZE, SALT } from "./palette.ts";
import type { Bounds } from "./placement.ts";

const CELL = 2.5;
const ROW = 0.87;

/** A corner of the net of cracks. */
function corner(i: number, j: number): [x: number, y: number] {
  return [
    (i + (j & 1) * 0.5 + (hash(i, j) - 0.5) * 0.62) * CELL,
    (j * ROW + (hash(i + 900, j) - 0.5) * 0.55) * CELL,
  ];
}

interface Crack {
  readonly from: readonly [number, number];
  readonly bend: readonly [number, number];
  readonly to: readonly [number, number];
}

const TILE = 64;
const tiles = new Map<string, readonly Crack[][]>();

/** The two cracks that start at a corner. Leaving out the others gives irregular cells. */
function cracksFrom(i: number, j: number): readonly Crack[] {
  const tileX = Math.floor(i / TILE);
  const tileY = Math.floor(j / TILE);
  const key = `${String(tileX)}/${String(tileY)}`;
  let tile = tiles.get(key);
  if (tile === undefined) {
    tile = Array.from({ length: TILE * TILE }, (_, k) =>
      makeCracks(tileX * TILE + (k % TILE), tileY * TILE + Math.floor(k / TILE)),
    );
    tiles.set(key, tile);
  }
  return tile[(j - tileY * TILE) * TILE + (i - tileX * TILE)]!;
}

function makeCracks(i: number, j: number): Crack[] {
  const from = corner(i, j);
  const odd = j & 1;
  const neighbours =
    hash(i, j + 77) > 0.34
      ? [[1, 0] as const, [odd, 1] as const]
      : [[odd - 1, 1] as const, [1, 0] as const];
  return neighbours.map(([di, dj]) => {
    const to = corner(i + di, j + dj);
    return {
      from,
      to,
      bend: [
        (from[0] + to[0]) / 2 + (hash(i * 3 + di, j * 3 + dj) - 0.5) * 0.7,
        (from[1] + to[1]) / 2 + (hash(i * 5 + di, j * 7 + dj) - 0.5) * 0.7,
      ],
    };
  });
}

function forEachCrack(area: Bounds, visit: (crack: Crack) => void): void {
  const lastRow = Math.ceil(area.bottom / CELL / ROW);
  for (let j = Math.floor(area.top / CELL / ROW); j <= lastRow; j++) {
    const last = Math.ceil(area.right / CELL);
    for (let i = Math.floor(area.left / CELL) - 1; i <= last; i++) cracksFrom(i, j).forEach(visit);
  }
}

const REACH = [52, 30, 21] as const;
const BANDS = [
  { until: 9, width: 2.6, strength: 0.62 },
  { until: 18, width: 1.7, strength: 0.55 },
  { until: 32, width: 1.1, strength: 0.42 },
  { until: Infinity, width: 0.8, strength: 0.26 },
] as const;
const NEAREST = 0.8;

/** Cracks around the car, thicker and with a bright rim close to the camera. */
export function drawCracks(frame: Frame, opacity: number): void {
  const { c, camera, detail, height } = frame;
  const reach = REACH[detail];
  const [aheadX, aheadY] = camera.direction;
  const x = camera.x + aheadX * reach * 0.8;
  const y = camera.y + aheadY * reach * 0.8;
  const paths = BANDS.map(() => new Path2D());
  forEachCrack({ left: x - reach, right: x + reach, top: y - reach, bottom: y + reach }, (crack) => {
    const { from, bend, to } = crack;
    if (camera.depth(from[0], from[1], 0) < NEAREST) return;
    const distance = Math.hypot(from[0] - camera.x, from[1] - camera.y, camera.z);
    if (distance > reach) return;
    const start = camera.project(from[0], from[1], 0);
    const middle = camera.project(bend[0], bend[1], 0);
    const end = camera.project(to[0], to[1], 0);
    if (middle[2] < NEAREST || end[2] < NEAREST) return;
    if (camera.isOutside([start, middle, end])) return;
    if (Math.min(start[1], middle[1], end[1]) > height + 4) return;
    const path = paths[BANDS.findIndex((band) => distance < band.until)]!;
    path.moveTo(start[0], start[1]);
    path.lineTo(middle[0], middle[1]);
    path.lineTo(end[0], end[1]);
  });
  for (let band = BANDS.length - 1; band >= 0; band--) {
    const { width: line, strength } = BANDS[band]!;
    c.strokeStyle = `rgba(150,164,170,${String(strength * opacity)})`;
    c.lineWidth = line;
    c.stroke(paths[band]!);
    if (band < 2 - detail) {
      c.save();
      c.translate(0, -line * 0.9);
      c.strokeStyle = `rgba(255,255,255,${String(0.95 * opacity)})`;
      c.lineWidth = line * 0.8;
      c.stroke(paths[band]!);
      c.restore();
    }
  }
}

/** The same net over a whole circuit that is seen from a raised place. */
export function drawCrackNet({ c, camera, width, height }: Frame, area: Bounds): void {
  c.beginPath();
  forEachCrack(area, ({ from, bend, to }) => {
    if (camera.depth(from[0], from[1], 0) < 6 || camera.depth(to[0], to[1], 0) < 6) return;
    const start = camera.project(from[0], from[1], 0);
    if (start[0] < -40 || start[0] > width + 40 || start[1] < -20 || start[1] > height + 40) return;
    const middle = camera.project(bend[0], bend[1], 0);
    const end = camera.project(to[0], to[1], 0);
    c.moveTo(start[0], start[1]);
    c.lineTo(middle[0], middle[1]);
    c.lineTo(end[0], end[1]);
  });
  // The net has to fade out before it ends.
  const [, farthest] = camera.project((area.left + area.right) / 2, area.top, 0);
  const fade = c.createLinearGradient(0, clamp(farthest, 0, height - 1), 0, height);
  fade.addColorStop(0, "rgba(150,164,170,0)");
  fade.addColorStop(0.3, "rgba(150,164,170,.05)");
  fade.addColorStop(1, "rgba(150,164,170,.42)");
  c.strokeStyle = fade;
  c.lineWidth = 1;
  c.stroke();
}

/** The net seen from straight above, painted once and reused as a picture. */
export function saltSheet(area: Bounds, pixelsPerMetre: number, density: number): HTMLCanvasElement {
  const sheet = document.createElement("canvas");
  sheet.width = Math.ceil((area.right - area.left) * pixelsPerMetre * density);
  sheet.height = Math.ceil((area.bottom - area.top) * pixelsPerMetre * density);
  const c = sheet.getContext("2d");
  if (c === null) return sheet;
  const scale = pixelsPerMetre * density;
  c.setTransform(scale, 0, 0, scale, -area.left * scale, -area.top * scale);
  c.beginPath();
  forEachCrack(area, ({ from, bend, to }) => {
    c.moveTo(from[0], from[1]);
    c.lineTo(bend[0], bend[1]);
    c.lineTo(to[0], to[1]);
  });
  c.strokeStyle = "rgba(166,178,184,.42)";
  c.lineWidth = 1 / pixelsPerMetre;
  c.stroke();
  return sheet;
}

const PATCHES = [90, 36, 0] as const;

/** Bare salt with damp and dry patches. */
export function drawGround(frame: Frame, horizon: number, area: Bounds): void {
  const { c, camera, width, height, detail, closeness } = frame;
  const top = Math.max(horizon, 0);
  c.fillStyle = css(SALT);
  c.fillRect(0, top, width, height - top);
  if (camera.pitch > 1.45) return;
  const farthest = 150 + 200 * (1 - closeness);
  for (let i = 0; i < PATCHES[detail]; i++) {
    const x = area.left - 60 + hash(i, 11) * (area.right - area.left + 120);
    const y = area.top - 60 + hash(i, 12) * (area.bottom - area.top + 120);
    const radius = 4 + 15 * hash(i, 13) ** 2;
    if (camera.depth(x, y, 0) < -radius) continue;
    if (Math.hypot(x - camera.x, y - camera.y) > farthest) continue;
    const outline = Array.from({ length: 14 }, (_, k): Spot => {
      const angle = (k / 14) * 2 * Math.PI;
      const size = radius * (0.72 + 0.28 * hash(i * 31 + k, 14));
      return [x + Math.cos(angle) * size * 1.4, y + Math.sin(angle) * size, 0];
    });
    c.beginPath();
    polygon(c, camera, outline);
    c.fillStyle = i % 3 === 0 ? "rgba(224,206,196,.22)" : "rgba(196,208,212,.2)";
    c.fill();
  }
}

/**
 * Haze over everything on the ground. The ground itself is painted plain, so one gradient is
 * enough, and far ground takes the colour of the sky as in a mirage.
 */
export function drawHaze({ c, camera, width, height, closeness }: Frame, horizon: number): void {
  if (camera.pitch > 1.45) return;
  const top = Math.max(horizon, 0);
  const bottom = Math.min(height, camera.groundRow(7));
  if (bottom <= top) return;
  const haze = c.createLinearGradient(0, top, 0, bottom);
  if (horizon >= 0) haze.addColorStop(0, css(HAZE, closeness));
  for (const distance of [7, 12, 20, 34, 60, 120, 400]) {
    const stop = (camera.groundRow(distance) - top) / (bottom - top);
    const amount = 1 - Math.exp(-(Math.hypot(distance, camera.z) - 7) / 150);
    if (stop >= 0 && stop <= 1) haze.addColorStop(stop, css(HAZE, clamp(amount * closeness)));
  }
  c.fillStyle = haze;
  c.fillRect(0, top, width, bottom - top);

  if (horizon <= -20) return;
  const depth = Math.min(26, height * 0.03);
  const mirage = c.createLinearGradient(0, horizon, 0, horizon + depth);
  mirage.addColorStop(0, "rgba(176,196,206,.9)");
  mirage.addColorStop(0.35, "rgba(198,213,220,.7)");
  mirage.addColorStop(1, "rgba(226,233,236,0)");
  c.save();
  c.globalAlpha = closeness;
  c.fillStyle = mirage;
  c.fillRect(0, horizon, width, depth);
  c.restore();
}
