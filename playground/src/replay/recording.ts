/** A recorded lap, and its binary file. The file is written by `coldlap.export.replay`. */

import type { Points } from "../sim/geometry.ts";
import { findProblem, trackFromNodes, type Track } from "../sim/track.ts";

/** Numbers that are stored for every moment. */
export const COLUMNS = [
  "x",
  "y",
  "heading",
  "speed",
  "steer",
  "pedal",
  "slip",
  "progress",
] as const;
export type Column = (typeof COLUMNS)[number];
const WIDTH = COLUMNS.length;

export type Ending = "finished" | "left_road" | "out_of_time";
const ENDINGS: readonly Ending[] = ["finished", "left_road", "out_of_time"];

export interface Recording {
  /** Decisions of the training after which the policy was stored. 0 for the untrained one. */
  readonly decisions: number;
  readonly ending: Ending;
  /** Seconds until the finish line, or until the end of an unfinished lap. */
  readonly time: number;
  /** Seconds between two moments. */
  readonly interval: number;
  readonly moments: number;
  /** One row of `COLUMNS` per moment. */
  readonly data: Float32Array;
}

export function valueAt(recording: Recording, moment: number, column: Column): number {
  return recording.data[moment * WIDTH + COLUMNS.indexOf(column)] ?? NaN;
}

export class ReplayFileError extends Error {
  override name = "ReplayFileError";
}

const MAGIC = 0x50524c43; // "CLRP", little-endian
const VERSION = 1;
const HEADER = 32;
const MAX_BYTES = 4_000_000;

/** Reads a file with a track and one lap on it. The file is untrusted. */
export function readReplay(buffer: ArrayBuffer): { track: Track; recording: Recording } {
  if (buffer.byteLength < HEADER || buffer.byteLength > MAX_BYTES) {
    throw new ReplayFileError("The file has no valid size");
  }
  const view = new DataView(buffer);
  if (view.getUint32(0, true) !== MAGIC) throw new ReplayFileError("The file is not a replay");
  if (view.getUint16(4, true) !== VERSION) throw new ReplayFileError("The version is unknown");
  const ending = ENDINGS[view.getUint16(6, true)];
  const nodes = view.getUint32(8, true);
  const moments = view.getUint32(12, true);
  const decisions = view.getFloat64(16, true);
  const interval = view.getFloat32(24, true);
  const time = view.getFloat32(28, true);
  const values = 3 * nodes + WIDTH * moments;
  if (ending === undefined || nodes < 4 || moments < 2 || buffer.byteLength !== HEADER + 4 * values) {
    throw new ReplayFileError("The file is damaged");
  }
  const numbers = new Float32Array(values);
  for (let i = 0; i < values; i++) numbers[i] = view.getFloat32(HEADER + 4 * i, true);
  if (
    !numbers.every(Number.isFinite) ||
    !(interval > 0 && interval <= 1) ||
    !(time > 0 && time <= 3600) ||
    !Number.isSafeInteger(decisions) ||
    decisions < 0
  ) {
    throw new ReplayFileError("The file is damaged");
  }
  const points: Points = Float64Array.from(numbers.subarray(0, 2 * nodes));
  const track = trackFromNodes(points, Float64Array.from(numbers.subarray(2 * nodes, 3 * nodes)));
  if (findProblem(track) !== null) throw new ReplayFileError("The track cannot be driven");
  return {
    track,
    recording: { decisions, ending, time, interval, moments, data: numbers.slice(3 * nodes) },
  };
}
