/**
 * Where a track lies in the scene.
 *
 * The simulator has y up, the scene has y down like the screen, so headings and steering change
 * their sign. A long track may also be turned by a right angle to use the screen better. Neither
 * changes how the car drives.
 */

import type { Pose } from "../replay/pose.ts";
import type { Track } from "../sim/track.ts";

export interface Placement {
  /** Anticlockwise turn in the simulator's axes. */
  readonly turn: number;
  readonly x: number;
  readonly y: number;
}

/** A stroke is drawn in scene metres, so its track stays exactly where it was drawn. */
export const asDrawn: Placement = { turn: 0, x: 0, y: 0 };

export function toScene(place: Placement, x: number, y: number): [x: number, y: number] {
  const cos = Math.cos(place.turn);
  const sin = Math.sin(place.turn);
  return [cos * x - sin * y + place.x, -(sin * x + cos * y) + place.y];
}

export function toTrack(place: Placement, x: number, y: number): [x: number, y: number] {
  const cos = Math.cos(place.turn);
  const sin = Math.sin(place.turn);
  const right = x - place.x;
  const up = place.y - y;
  return [cos * right + sin * up, cos * up - sin * right];
}

export function placePose(place: Placement, pose: Pose): Pose {
  const [x, y] = toScene(place, pose.x, pose.y);
  return { ...pose, x, y, heading: -(pose.heading + place.turn), steer: -pose.steer };
}

export function liftPose(place: Placement, pose: Pose): Pose {
  const [x, y] = toTrack(place, pose.x, pose.y);
  return { ...pose, x, y, heading: -pose.heading - place.turn, steer: -pose.steer };
}

export interface Bounds {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export function boundsOf(points: ArrayLike<number>): Bounds {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i + 1 < points.length; i += 2) {
    left = Math.min(left, points[i]!);
    right = Math.max(right, points[i]!);
    top = Math.min(top, points[i + 1]!);
    bottom = Math.max(bottom, points[i + 1]!);
  }
  return { left, top, right, bottom };
}

/** Centres a track and turns it so that its long side follows the long side of the screen. */
export function centred(track: Track, wide: boolean): Placement {
  const flat = boundsOf(track.points);
  const isWide = flat.right - flat.left >= flat.bottom - flat.top;
  const turn = isWide === wide ? 0 : Math.PI / 2;
  const middle = toScene(
    { turn, x: 0, y: 0 },
    (flat.left + flat.right) / 2,
    (flat.top + flat.bottom) / 2,
  );
  return { turn, x: -middle[0], y: -middle[1] };
}
