/** Small helpers that every part of the picture uses. */

export const clamp = (value: number, low = 0, high = 1): number =>
  value < low ? low : value > high ? high : value;

export const mix = (from: number, to: number, part: number): number => from + (to - from) * part;

export const easeInOut = (t: number): number =>
  t < 0.5 ? 4 * t * t * t : 1 - (2 - 2 * t) ** 3 / 2;

export const easeOut = (t: number): number => 1 - (1 - t) ** 3;

/** The same angle between -π and π. */
export const wrapAngle = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle));

export const modulo = (value: number, size: number): number => ((value % size) + size) % size;

/** A fixed pseudo-random number between 0 and 1 for two whole numbers. Scenery is built on it. */
export function hash(a: number, b: number): number {
  let t = Math.imul(a + 374761393, 668265263) ^ Math.imul(b + 1274126177, 2147483647 ^ 0x5bd1e995);
  t = Math.imul(t ^ (t >>> 13), 1274126177);
  return ((t ^ (t >>> 16)) >>> 0) / 4294967296;
}

export type Colour = readonly [red: number, green: number, blue: number];

export const css = ([red, green, blue]: Colour, alpha = 1): string =>
  `rgba(${String(red | 0)},${String(green | 0)},${String(blue | 0)},${alpha.toFixed(3)})`;

export const blend = (from: Colour, to: Colour, part: number): Colour => [
  mix(from[0], to[0], part),
  mix(from[1], to[1], part),
  mix(from[2], to[2], part),
];

/** True while the visitor asks for less motion. */
export const prefersStill = (): boolean =>
  typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
