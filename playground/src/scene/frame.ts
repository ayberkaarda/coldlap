import type { Camera, Spot } from "./camera.ts";

/** How much is drawn. 0 is the full picture. Slow devices go up. */
export type Detail = 0 | 1 | 2;

/** One picture that is being drawn. */
export interface Frame {
  readonly c: CanvasRenderingContext2D;
  readonly camera: Camera;
  readonly width: number;
  readonly height: number;
  readonly detail: Detail;
  /** 0 above the map, 1 behind the car. Distance haze and shadows grow with it. */
  readonly closeness: number;
}

/** Direction to the sun. */
const RAW_SUN: Spot = [-0.62, -0.42, 0.55];
const SIZE = Math.hypot(...RAW_SUN);
export const SUN: Spot = [RAW_SUN[0] / SIZE, RAW_SUN[1] / SIZE, RAW_SUN[2] / SIZE];
/** Shift of a shadow for each metre of height. */
export const SHADOW_X = -SUN[0] / SUN[2];
export const SHADOW_Y = -SUN[1] / SUN[2];

/** Share of the haze in the colour of something at this distance. */
export const hazeAt = (distance: number): number => 1 - Math.exp(-distance / 150);
