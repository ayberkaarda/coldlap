/** A pinhole camera above the ground plane. Scene axes: x right, y down as on a map, z up. */

import { mix } from "./maths.ts";

export type Spot = readonly [x: number, y: number, z: number];
/** Pixels on the canvas, and the distance along the view direction in metres. */
export type Projected = readonly [x: number, y: number, depth: number];

/** Nothing nearer than this is drawn. */
const NEAR = 0.35;
const STRAIGHT_DOWN = 1.5;

export class Camera {
  x = 0;
  y = 0;
  z = 1;
  yaw = 0;
  pitch = 0;
  focal = 1;
  centreX = 0;
  centreY = 0;
  #rightX = 0;
  #rightY = 0;
  #upX = 0;
  #upY = 0;
  #upZ = 1;
  #aheadX = 1;
  #aheadY = 0;
  #aheadZ = 0;

  place(x: number, y: number, z: number, yaw: number, pitch: number): this {
    this.x = x;
    this.y = y;
    this.z = z;
    this.yaw = yaw;
    this.pitch = pitch;
    const cosYaw = Math.cos(yaw);
    const sinYaw = Math.sin(yaw);
    const cosPitch = Math.cos(pitch);
    const sinPitch = Math.sin(pitch);
    this.#rightX = -sinYaw;
    this.#rightY = cosYaw;
    this.#upX = sinPitch * cosYaw;
    this.#upY = sinPitch * sinYaw;
    this.#upZ = cosPitch;
    this.#aheadX = cosPitch * cosYaw;
    this.#aheadY = cosPitch * sinYaw;
    this.#aheadZ = -sinPitch;
    return this;
  }

  lens(focal: number, centreX: number, centreY: number): this {
    this.focal = focal;
    this.centreX = centreX;
    this.centreY = centreY;
    return this;
  }

  get direction(): readonly [x: number, y: number] {
    return [this.#aheadX, this.#aheadY];
  }

  depth(x: number, y: number, z: number): number {
    return (
      (x - this.x) * this.#aheadX + (y - this.y) * this.#aheadY + (z - this.z) * this.#aheadZ
    );
  }

  /** Metres to the right of the line of sight. */
  aside(x: number, y: number): number {
    return (x - this.x) * this.#rightX + (y - this.y) * this.#rightY;
  }

  project(x: number, y: number, z: number): Projected {
    const dx = x - this.x;
    const dy = y - this.y;
    const dz = z - this.z;
    const depth = dx * this.#aheadX + dy * this.#aheadY + dz * this.#aheadZ;
    const scale = this.focal / depth;
    return [
      this.centreX + scale * (dx * this.#rightX + dy * this.#rightY),
      this.centreY - scale * (dx * this.#upX + dy * this.#upY + dz * this.#upZ),
      depth,
    ];
  }

  /** Screen height of the horizon. Far above the canvas while the camera looks down. */
  get horizon(): number {
    return this.pitch > STRAIGHT_DOWN ? -1e6 : this.centreY - this.focal * Math.tan(this.pitch);
  }

  /** Screen height of the ground at a distance straight ahead. */
  groundRow(distance: number): number {
    const depth = distance * Math.cos(this.pitch) + this.z * Math.sin(this.pitch);
    const up = distance * Math.sin(this.pitch) - this.z * Math.cos(this.pitch);
    return this.centreY - (this.focal * up) / depth;
  }
}

type Pen = Pick<CanvasPath, "moveTo" | "lineTo">;

/** Adds a polygon to a path and cuts it at the near plane. */
export function polygon(pen: Pen, camera: Camera, corners: readonly Spot[]): void {
  const depths = corners.map(([x, y, z]) => camera.depth(x, y, z));
  let visible: readonly Spot[] = corners;
  if (depths.some((depth) => depth < NEAR)) {
    const kept: Spot[] = [];
    corners.forEach((corner, i) => {
      const j = (i + 1) % corners.length;
      const next = corners[j]!;
      const here = depths[i]!;
      const there = depths[j]!;
      if (here >= NEAR) kept.push(corner);
      if (here >= NEAR !== there >= NEAR) {
        const part = (NEAR - here) / (there - here);
        kept.push([
          mix(corner[0], next[0], part),
          mix(corner[1], next[1], part),
          mix(corner[2], next[2], part),
        ]);
      }
    });
    if (kept.length < 3) return;
    visible = kept;
  }
  visible.forEach(([x, y, z], i) => {
    const at = camera.project(x, y, z);
    if (i === 0) pen.moveTo(at[0], at[1]);
    else pen.lineTo(at[0], at[1]);
  });
  // `closePath` becomes slow in paths with thousands of corners, as for the shadows of many cars.
  const start = camera.project(...visible[0]!);
  pen.lineTo(start[0], start[1]);
}

/** The same, for a polygon that has to add to others of the same fill instead of cutting them. */
export function shadowPolygon(pen: Pen, camera: Camera, corners: Spot[]): void {
  let area = 0;
  corners.forEach(([x, y], i) => {
    const next = corners[(i + 1) % corners.length]!;
    area += x * next[1] - next[0] * y;
  });
  if (Math.abs(area) < 1e-4) return;
  polygon(pen, camera, area < 0 ? corners.reverse() : corners);
}
