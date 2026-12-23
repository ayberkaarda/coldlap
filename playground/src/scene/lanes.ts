/** One lane for each attempt, all running at once. */

import type { Lap } from "./lap.ts";
import { clamp } from "./maths.ts";
import type { Clock } from "./clock.ts";
import type { Painter } from "./painter.ts";
import { CAR, FONT, INK } from "./palette.ts";

export interface Lane {
  readonly lap: Lap | null;
  /** Metres that the attempt reached. */
  readonly reached: number;
  readonly name: string;
  readonly result: string;
}

export interface LaneTexts {
  readonly start: string;
  readonly finish: string;
}

const TOP = 14;
const FOOT = 30;
const NAMES = 92;
const RESULTS = 76;
const LANE = "#ccd3d5";
const DRIVEN = "#6c7780";

export class LanesPainter implements Painter {
  readonly sharpest = 2;
  readonly adapts = false;
  #width = 1;
  #height = 1;
  #density = 1;

  constructor(
    readonly clock: Clock,
    readonly lanes: readonly Lane[],
    readonly chosen: number,
    readonly length: number,
    readonly texts: LaneTexts,
  ) {}

  resize(width: number, height: number, density: number): void {
    this.#width = width;
    this.#height = height;
    this.#density = density;
  }

  update(): void {
    // The clock belongs to the scene above.
  }

  signature(): string {
    return [this.clock.time.toFixed(2), this.#density, document.fonts.status].join();
  }

  paint(c: CanvasRenderingContext2D): void {
    c.clearRect(0, 0, this.#width, this.#height);
    const step = (this.#height - TOP - FOOT) / Math.max(1, this.lanes.length - 1);
    const right = this.#width - RESULTS;
    const x = (metre: number) => NAMES + clamp(metre / this.length) * (right - NAMES);
    c.textBaseline = "middle";
    this.lanes.forEach((lane, i) => {
      const y = TOP + i * Math.min(step, 24);
      const isChosen = i === this.chosen;
      const line = (from: number, to: number, colour: string, width: number) => {
        c.strokeStyle = colour;
        c.lineWidth = width;
        c.beginPath();
        c.moveTo(from, y);
        c.lineTo(to, y);
        c.stroke();
      };
      line(NAMES, right, LANE, 1);
      this.#paintProgress(lane, isChosen, y, step, x, line, c);
      const isEnd = i === 0 || i === this.lanes.length - 1;
      // The chosen lane always has its name. The first and the last one only with enough room.
      if (!isChosen && !(isEnd && Math.abs(this.chosen - i) * step > 14)) return;
      c.fillStyle = INK;
      c.font = `${isChosen ? "700" : "500"} 13px ${FONT}`;
      c.textAlign = "right";
      c.fillText(lane.name, NAMES - 10, y, NAMES - 12);
      c.textAlign = "left";
      c.fillText(lane.result, right + 10, y);
    });
    c.fillStyle = INK;
    c.font = `500 13px ${FONT}`;
    c.textAlign = "left";
    c.fillText(this.texts.start, NAMES, this.#height - 9);
    c.textAlign = "right";
    c.fillText(this.texts.finish, right, this.#height - 9);
  }

  #paintProgress(
    { lap, reached }: Lane,
    isChosen: boolean,
    y: number,
    step: number,
    x: (metre: number) => number,
    line: (from: number, to: number, colour: string, width: number) => void,
    c: CanvasRenderingContext2D,
  ): void {
    if (lap === null) return;
    const isOver = this.clock.time >= lap.end;
    const metre = isOver ? reached : Math.min(reached, lap.at(this.clock.time).progress);
    const thickness = Math.min(isChosen ? 5 : 2.5, Math.max(1, step * 0.55));
    line(x(0), x(metre), isChosen ? CAR : DRIVEN, thickness);
    if (!isOver || lap.ending !== "left_road") return;
    const size = Math.min(3.6, Math.max(2, step * 0.38));
    const at = x(reached) + 1;
    c.strokeStyle = INK;
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(at - size, y - size);
    c.lineTo(at + size, y + size);
    c.moveTo(at + size, y - size);
    c.lineTo(at - size, y + size);
    c.stroke();
  }
}
