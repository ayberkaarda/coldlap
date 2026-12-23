/** Draws the kart and its shadow. */

import type { Pose } from "../replay/pose.ts";
import { polygon, type Projected, type Spot } from "./camera.ts";
import { hazeAt, SHADOW_X, SHADOW_Y, SUN, type Frame } from "./frame.ts";
import { kartFaces, type Face } from "./kart-mesh.ts";
import { shadowOutlines } from "./kart-shadow.ts";
import { blend, clamp, css, type Colour } from "./maths.ts";
import { HAZE } from "./palette.ts";

export interface KartView {
  readonly pose: Pick<Pose, "x" | "y" | "heading" | "steer">;
  readonly paint: Colour;
  readonly opacity: number;
  /** Fewer faces, for every car except the one in front of the camera. */
  readonly simple: boolean;
  readonly depth: number;
}

const NEAREST = 1.1;
const FARTHEST = 110;
/** Metres from the middle of the car to its farthest corner. */
const LONGEST = 1.5;
/** Distance beyond which small faces are left out, and up to which the shadow has every part. */
const FULL_KART = [16, 11, 8] as const;
const FULL_SHADOW = [18, 7, 0] as const;
const SMALLEST_FAR_FACE = [1.7, 2.4, 3] as const;

const facesOf = ({ paint, pose, simple }: KartView) =>
  kartFaces(paint, clamp(pose.steer, -0.5, 0.5), simple);

function toWorld({ pose }: KartView): (spot: Spot) => Spot {
  const cos = Math.cos(pose.heading);
  const sin = Math.sin(pose.heading);
  return ([x, y, z]) => [pose.x + x * cos - y * sin, pose.y + x * sin + y * cos, z];
}

/** Boxes whose shadows look like the shadow of a kart that is far away: x, y, width and height. */
const ROUGH_SHADOW = [
  [-0.92, 1.2, -0.64, 0.64, 0.1],
  [-0.7, -0.4, -0.7, 0.7, 0.24],
  [0.56, 0.84, -0.64, 0.64, 0.22],
  [-0.58, -0.3, -0.21, 0.21, 0.6],
  [-0.4, 0.5, -0.68, 0.68, 0.22],
  [0.18, 0.42, -0.17, 0.17, 0.52],
] as const;

/** Adds the shadow to a path. The caller fills all shadows together, so that none is darker. */
export function addKartShadow(frame: Frame, kart: KartView): void {
  const { c, camera, detail } = frame;
  const place = toWorld(kart);
  const fall = (spot: Spot): Spot => {
    const [x, y, z] = place(spot);
    return [x + z * SHADOW_X, y + z * SHADOW_Y, 0];
  };
  if (kart.depth < FULL_SHADOW[detail]) {
    for (const outline of shadowOutlines(facesOf(kart), kart.pose.heading)) {
      polygon(c, camera, outline.map(fall));
    }
    return;
  }
  for (const [x0, x1, y0, y1, height] of ROUGH_SHADOW) {
    for (const z of [0, height]) {
      const corners: Spot[] = [
        [x0, y0, z],
        [x1, y0, z],
        [x1, y1, z],
        [x0, y1, z],
      ];
      polygon(c, camera, corners.map(fall));
    }
  }
}

/**
 * Adds a face, larger by `margin` pixels. That closes the thin gaps between neighbouring faces as
 * an outline does, but an outline for each face of many cars takes too long.
 */
function addFace(c: CanvasPath, places: readonly Projected[], margin: number): void {
  let middleX = 0;
  let middleY = 0;
  for (const [x, y] of places) {
    middleX += x / places.length;
    middleY += y / places.length;
  }
  for (const [x, y] of places) {
    const away = margin === 0 ? 0 : margin / Math.max(1, Math.hypot(x - middleX, y - middleY));
    c.lineTo(x + (x - middleX) * away, y + (y - middleY) * away);
  }
  c.closePath();
}

export function drawKart(frame: Frame, kart: KartView): void {
  const { c, camera, detail, closeness, width } = frame;
  const { pose, depth, simple } = kart;
  if (depth < NEAREST || depth > FARTHEST) return;
  const middle = camera.project(pose.x, pose.y, 0.2);
  const reach = (LONGEST * camera.focal) / Math.max(NEAREST, depth - LONGEST);
  if (middle[0] < -reach || middle[0] > width + reach) return;
  const cos = Math.cos(pose.heading);
  const sin = Math.sin(pose.heading);
  const toKart = (x: number, y: number): [number, number] => [x * cos + y * sin, y * cos - x * sin];
  const [sunX, sunY] = toKart(SUN[0], SUN[1]);
  const [eyeX, eyeY] = toKart(camera.x - pose.x, camera.y - pose.y);
  const pixelsPerMetre = camera.focal / depth;
  const far = depth > FULL_KART[detail];
  const smallest = far ? SMALLEST_FAR_FACE[detail] : 0.6;

  const visible: { face: Face; order: number }[] = [];
  for (const face of facesOf(kart)) {
    if (face.size * pixelsPerMetre < smallest) continue;
    const x = eyeX - face.middle[0];
    const y = eyeY - face.middle[1];
    const z = camera.z - face.middle[2];
    const towards = x * face.normal[0] + y * face.normal[1] + z * face.normal[2];
    if (towards <= 0 && !face.open) continue;
    visible.push({ face, order: x * x + y * y + z * z - face.bias });
  }
  visible.sort((a, b) => b.order - a.order);

  const project = camera.forBody(pose.x, pose.y, pose.heading);
  const haze = hazeAt(depth) * closeness;
  const line = Math.min(1, 0.01 * pixelsPerMetre);
  c.save();
  c.globalAlpha *= kart.opacity;
  c.lineWidth = line;
  for (const { face } of visible) {
    const { normal } = face;
    const lit = Math.max(0, normal[0] * sunX + normal[1] * sunY + normal[2] * SUN[2]);
    const light = 0.5 + 0.2 * normal[2] + 0.5 * lit;
    const [red, green, blue] = face.colour;
    const shaded: Colour = [
      Math.min(255, red * light),
      Math.min(255, green * light),
      Math.min(255, blue * light * 1.02),
    ];
    const colour = css(blend(shaded, HAZE, haze));
    const places = face.corners.map(project);
    c.beginPath();
    addFace(c, places, simple && !far ? line / 2 : 0);
    c.fillStyle = colour;
    c.fill();
    if (!simple && !far) {
      // Closes the thin gaps between neighbouring faces.
      c.strokeStyle = colour;
      c.stroke();
    }
  }
  c.restore();
}
