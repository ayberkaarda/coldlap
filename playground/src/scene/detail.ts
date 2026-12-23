/** Lowers the detail of the picture on devices that cannot keep up. */

import type { Detail } from "./frame.ts";

const FRAMES = 46;
/** The first frames after a change are slow for other reasons. */
const IGNORED = 12;
/** Milliseconds per frame above which one step less is drawn. */
const TOO_SLOW = 20.2;
const DENSITIES = [2, 1, 0.8] as const;

class DetailControl {
  level: Detail = 0;
  #times: number[] = [];
  #first = 0;
  #settled = false;

  /** Canvas pixels per CSS pixel. */
  density(limit: number): number {
    const screen = Math.max(1, globalThis.devicePixelRatio || 1);
    return this.level === 0 ? Math.min(screen, limit) : DENSITIES[this.level];
  }

  /** Forgets the measured frames, for example after a pause. */
  pause(): void {
    this.#times = [];
  }

  /** Takes the time of a frame. True if the detail changed. */
  measure(now: number): boolean {
    if (this.#settled) return false;
    this.#times.push(now);
    if (this.#times.length < FRAMES) return false;
    const gaps = this.#times.slice(IGNORED).map((time, i) => time - this.#times[IGNORED + i - 1]!);
    const mean = gaps.reduce((sum, gap) => sum + Math.min(gap, 120), 0) / gaps.length;
    this.#times = [];
    if (this.level === 0) this.#first = mean;
    if (mean < TOO_SLOW) return false;
    if (this.level < 2) {
      this.level = this.level === 0 ? 1 : 2;
      return true;
    }
    this.#settled = true;
    // If less detail did not help, something else is slow, and the full picture comes back.
    if (mean <= this.#first * 0.88) return false;
    this.level = 0;
    return true;
  }
}

export const detailControl = new DetailControl();
