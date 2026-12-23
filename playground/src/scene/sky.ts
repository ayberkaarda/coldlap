/** Sky, thin cloud and the volcanoes behind the salt flat. Everything is fixed to the compass. */

import type { Frame } from "./frame.ts";
import { css, hash, wrapAngle } from "./maths.ts";
import { HAZE } from "./palette.ts";

const CLOUDS = [26, 12, 7] as const;
const STEP = 6;
const MARGIN = 8;

/** Height of a cone above the horizon, as the tangent of its angle. */
function cone(angle: number, at: number, width: number, height: number): number {
  const distance = Math.abs(wrapAngle(angle - at)) / width;
  return distance > 1 ? 0 : height * (1.04 - Math.sqrt(distance * distance + 0.0016)) ** 1.7;
}

const waves = (angle: number, often: number, shift: number) =>
  0.5 +
  0.27 * Math.sin(angle * often + shift) +
  0.15 * Math.sin(angle * often * 2.3 + shift * 1.7) +
  0.08 * Math.sin(angle * often * 5.1 + shift);

interface Ridge {
  readonly colour: string;
  readonly snow: boolean;
  readonly height: (angle: number) => number;
}

const RIDGES: readonly Ridge[] = [
  {
    colour: "#c3d0d6",
    snow: true,
    height: (a) =>
      0.012 +
      0.02 * waves(a, 7, 1) +
      Math.max(cone(a, -0.98, 0.46, 0.135), cone(a, -0.7, 0.3, 0.078), cone(a, 2.3, 0.4, 0.06)),
  },
  {
    colour: "#b0c0c8",
    snow: false,
    height: (a) => 0.006 + 0.017 * waves(a, 11, 4) + cone(a, 1.1, 0.3, 0.03),
  },
  { colour: "#a3b3b9", snow: false, height: (a) => 0.003 + 0.008 * waves(a, 19, 2) },
];

const snowLine = (a: number) =>
  0.074 + 0.011 * Math.sin(a * 47) + 0.008 * Math.sin(a * 83 + 1) + 0.005 * Math.sin(a * 171 + 2);

export function drawSky(frame: Frame, horizon: number): void {
  const { c, width, height } = frame;
  const air = c.createLinearGradient(0, horizon - height * 0.62, 0, horizon);
  air.addColorStop(0, "#8fb0c6");
  air.addColorStop(0.5, "#bccfd8");
  air.addColorStop(0.86, "#dde5e7");
  air.addColorStop(1, css(HAZE));
  c.fillStyle = air;
  c.fillRect(0, 0, width, horizon + 2);
  drawClouds(frame, horizon);
  for (const ridge of RIDGES) drawRidge(frame, horizon, ridge);
}

function drawClouds({ c, camera, detail }: Frame, horizon: number): void {
  for (let i = 0; i < CLOUDS[detail]; i++) {
    const angle = wrapAngle(hash(i, 3) * 2 * Math.PI - camera.yaw);
    if (Math.abs(angle) > 1.1) continue;
    const x = camera.centreX + camera.focal * Math.tan(angle);
    const y = horizon - camera.focal * (0.09 + 0.34 * hash(i, 4));
    const length = camera.focal * (0.18 + 0.3 * hash(i, 5));
    const thickness = 3 + 9 * hash(i, 6);
    const white = c.createRadialGradient(0, 0, 0, 0, 0, length);
    white.addColorStop(0, "rgba(255,255,255,.42)");
    white.addColorStop(1, "rgba(255,255,255,0)");
    c.save();
    c.translate(x, y);
    c.transform(1, -0.05, 0, thickness / length, 0, 0);
    c.fillStyle = white;
    c.fillRect(-length, -length, 2 * length, 2 * length);
    c.restore();
  }
}

function drawRidge({ c, camera, width }: Frame, horizon: number, ridge: Ridge): void {
  const outline: { x: number; angle: number; height: number }[] = [];
  for (let x = -MARGIN; x <= width + MARGIN; x += STEP) {
    const aside = Math.atan((x - camera.centreX) / camera.focal);
    const angle = camera.yaw + aside;
    outline.push({ x, angle, height: (camera.focal * ridge.height(angle)) / Math.cos(aside) });
  }
  c.beginPath();
  c.moveTo(-MARGIN, horizon + 1);
  for (const { x, height } of outline) c.lineTo(x, horizon - height);
  c.lineTo(width + MARGIN, horizon + 1);
  c.closePath();
  c.fillStyle = ridge.colour;
  c.fill();
  if (!ridge.snow) return;
  c.save();
  c.clip();
  c.beginPath();
  for (const { x, angle, height } of outline) {
    c.lineTo(x, horizon - Math.min(height + 2, camera.focal * snowLine(angle)));
  }
  for (const { x, height } of outline.toReversed()) c.lineTo(x, horizon - height - 2);
  c.closePath();
  c.fillStyle = "#eef3f4";
  c.fill();
  c.restore();
}
