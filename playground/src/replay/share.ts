/**
 * A drawn track as text for the part of the address after `#`. Browsers never send it to a server.
 *
 * The nodes are rounded to centimetres and stored as steps from one to the next. A step is about
 * one metre long, so each of its two coordinates fits into a signed byte.
 */

import { DRAWN_HALF_WIDTH } from "../sim/drawing.ts";
import { findProblem, MAX_LENGTH, trackFromNodes, type Track } from "../sim/track.ts";

const VERSION = "1";
const UNITS = 100;
const MAX_TEXT = 4 * MAX_LENGTH;

/** The track with its nodes on whole centimetres, starting at 0, exactly as a link stores it. */
export function rounded(track: Track): Track {
  const x0 = Math.round(track.points[0]! * UNITS);
  const y0 = Math.round(track.points[1]! * UNITS);
  const points = track.points.map((v, i) => (Math.round(v * UNITS) - (i % 2 === 0 ? x0 : y0)) / UNITS);
  return trackFromNodes(points, track.halfWidth);
}

/** Text for a track that came from `rounded`. */
export function encodeTrack(track: Track): string {
  const steps = new Int8Array(track.points.length - 2);
  for (let i = 0; i < steps.length; i++) {
    const step = Math.round((track.points[i + 2]! - track.points[i]!) * UNITS);
    if (Math.abs(step) > 127) throw new RangeError("The nodes of the track are too far apart");
    steps[i] = step;
  }
  const bytes = new Uint8Array(steps.buffer);
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return VERSION + btoa(text).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

/** The track in a link, or null if the text is not a valid track. The text is untrusted. */
export function decodeTrack(text: string): Track | null {
  if (text.length > MAX_TEXT || !/^1[\w-]+$/.test(text)) return null;
  let binary: string;
  try {
    binary = atob(text.slice(1).replaceAll("-", "+").replaceAll("_", "/"));
  } catch {
    return null;
  }
  if (binary.length % 2 !== 0 || binary.length < 8) return null;
  const steps = Int8Array.from(binary, (letter) => letter.charCodeAt(0));
  const points = new Float64Array(steps.length + 2);
  // Whole numbers are added up, so that no rounding error grows along the track.
  const at = [0, 0];
  steps.forEach((step, i) => {
    at[i % 2]! += step;
    points[i + 2] = at[i % 2]! / UNITS;
  });
  const track = trackFromNodes(points, new Float64Array(points.length / 2).fill(DRAWN_HALF_WIDTH));
  const uneven = Math.hypot(points.at(-2)!, points.at(-1)!) > 2 || track.spacing < 0.8;
  return uneven || findProblem(track) !== null ? null : track;
}
