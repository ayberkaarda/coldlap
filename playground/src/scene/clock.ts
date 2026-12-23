/** Time within a lap. It moves with the frames and tells the page about it a few times a second. */

import { clamp } from "./maths.ts";

const TELL_EVERY = 110;

export class Clock {
  time = 0;
  paused = false;
  /** Seconds until the lap is over, and until the car stands still. */
  end = 0;
  last = 0;
  /** Seconds to wait at the end before the lap starts again. `null` lets it stay there. */
  repeatAfter: number | null = null;
  onRepeat: (() => void) | null = null;
  #waited = 0;
  #told = 0;
  #version = 0;
  readonly #listeners = new Set<() => void>();

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  readonly version = (): number => this.#version;

  tell(): void {
    this.#told = performance.now();
    this.#version++;
    for (const listener of this.#listeners) listener();
  }

  get isOver(): boolean {
    return this.time >= this.end;
  }

  /** Takes over the length of another lap. The time stays, as far as the lap reaches. */
  follow(lap: { readonly end: number; readonly last: number }): void {
    this.end = lap.end;
    this.last = lap.last;
    this.time = Math.min(this.time, this.last);
    this.#waited = 0;
    this.tell();
  }

  advance(seconds: number): void {
    if (this.paused || this.last === 0) return;
    const wasOver = this.isOver;
    this.time += seconds;
    if (this.time >= this.last) {
      this.time = this.last;
      this.#waited += seconds;
      if (this.repeatAfter !== null && this.#waited > this.repeatAfter) {
        this.time = 0;
        this.#waited = 0;
        this.onRepeat?.();
      }
    }
    if (wasOver !== this.isOver || performance.now() - this.#told > TELL_EVERY) this.tell();
  }

  restart(): void {
    this.time = 0;
    this.#waited = 0;
    this.paused = false;
    this.onRepeat?.();
    this.tell();
  }

  /** Pauses or goes on. At the end of a lap that does not repeat, it starts again. */
  toggle(): void {
    if (this.isOver && (this.repeatAfter === null || this.paused)) {
      this.restart();
      return;
    }
    this.paused = !this.paused;
    this.tell();
  }

  seek(time: number): void {
    this.paused = true;
    this.time = clamp(time, 0, this.last);
    this.#waited = 0;
    this.tell();
  }

  /** Steps within the lap itself, for the still picture. */
  step(seconds: number): void {
    this.seek(clamp(this.time + seconds, 0, this.end));
  }
}
