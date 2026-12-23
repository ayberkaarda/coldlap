/** Lens and places on the canvas for a given size of the page. */

import { clamp } from "./maths.ts";
import type { Bounds } from "./placement.ts";

export interface MiniMap {
  /** Distance from the right and the upper edge of the canvas, and the room for the track. */
  readonly right: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly line: number;
}

export interface RideLayout {
  readonly width: number;
  readonly height: number;
  readonly focal: number;
  readonly centreY: number;
  readonly pitch: number;
  /** Metres from the camera to the car. */
  readonly distance: number;
  readonly map: MiniMap | null;
}

export type Setting = "wide" | "tall" | "inset";

interface Lens {
  /** Height of the horizon as a share of the visible part. */
  readonly horizon: number;
  readonly pitch: number;
  readonly distance: number;
}

const LENSES: Readonly<Record<Setting, Lens>> = {
  wide: { horizon: 0.287, pitch: 0.315, distance: 4.9 },
  tall: { horizon: 0.43, pitch: 0.36, distance: 4.9 },
  inset: { horizon: 0.31, pitch: 0.315, distance: 5.2 },
};
/** On a small phone the figures end about here, and dark numbers need the bright sky behind them. */
const LOW_HORIZON = 188;
/** In a low window the title and its text end about here, and things on the ground start below. */
const LOW_HORIZON_WIDE = 172;
/** Metres of ground under the rear of the car for each metre of focal length and distance. */
const CAR_BELOW_CENTRE = 0.165;

export function rideLayout(
  setting: Setting,
  width: number,
  height: number,
  /** Height of the panel that covers the lower part of the canvas. */
  covered = 0,
  map: MiniMap | null = null,
  /** The horizon of a small phone lies at least this low. */
  lowHorizon = LOW_HORIZON,
): RideLayout {
  const lens = LENSES[setting];
  const visible = Math.max(120, height - covered);
  const texts = { wide: LOW_HORIZON_WIDE, tall: lowHorizon, inset: 0 }[setting];
  const lowest = Math.min(texts, 0.56 * visible);
  const horizon = Math.max(lens.horizon * visible, lowest);
  const drop = Math.tan(lens.pitch);
  // The whole car has to stay above the panel.
  const largest = (visible - 14 - horizon) / (drop + CAR_BELOW_CENTRE);
  const wanted =
    setting === "inset" ? 1.12 * visible : clamp(0.611 * width, 0.9 * visible, 1.2 * visible);
  const focal = Math.min(wanted, largest);
  return {
    width,
    height,
    focal,
    centreY: horizon + focal * drop,
    pitch: lens.pitch,
    distance: lens.distance,
    map,
  };
}

/** Ground that the drawing map shows, in square metres. A drawing then takes 20 to 60 s to drive. */
const MAP_AREA = 14_000;
const MAP_MARGIN = 36;

/** Pixels per metre of the drawing map. */
export const mapScale = (width: number, height: number): number =>
  Math.sqrt((width * height) / MAP_AREA);

/** The same, or smaller if that is needed to show a whole track. */
export function scaleFor(width: number, height: number, { left, top, right, bottom }: Bounds): number {
  const across = (width - 2 * MAP_MARGIN) / (2 * Math.max(-left, right) + 8);
  const down = (height - 2 * MAP_MARGIN) / (2 * Math.max(-top, bottom) + 8);
  return Math.min(mapScale(width, height), across, down);
}
