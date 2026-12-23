/** The small drawing area. An example line keeps drawing itself until somebody draws. */

import { clamp, css, easeInOut, prefersStill } from "./maths.ts";
import { DRAWN_ROAD_WIDTH } from "./map-ink.ts";
import type { Painter } from "./painter.ts";
import { CAR, ROAD, SHOULDER } from "./palette.ts";
import { saltSheet } from "./salt.ts";

const PERIOD = 5.4;
const DRAWING = 2.7;
const NODES = 130;

/** The line that shows what to do: a round trip that is not quite a circle. */
function exampleLine(halfWidth: number, halfHeight: number): Float64Array {
  return Float64Array.from({ length: 2 * NODES }, (_, i) => {
    const angle = (Math.floor(i / 2) / NODES) * 2 * Math.PI + 2.1;
    const size = 1 + 0.13 * Math.sin(3 * angle + 1.1) + 0.07 * Math.sin(2 * angle);
    return i % 2 === 0 ? halfWidth * size * Math.cos(angle) : halfHeight * size * Math.sin(angle);
  });
}

export class PadPainter implements Painter {
  readonly sharpest = 2;
  readonly adapts = false;
  /** The stroke that is being drawn, in metres. */
  stroke: Float64Array | null = null;
  readonly #example: Float64Array;
  /** The example line stands still together with the car. */
  paused = false;
  readonly #still = prefersStill();
  #time = 0;
  #width = 1;
  #height = 1;
  #density = 1;
  #changes = 0;
  #salt: HTMLCanvasElement | null = null;

  constructor(
    /** Pixels per metre. */
    readonly scale: number,
    width: number,
    height: number,
  ) {
    this.#example = exampleLine((width / 2 / scale) * 0.83, (height / 2 / scale) * 0.72);
  }

  resize(width: number, height: number, density: number): void {
    this.#width = width;
    this.#height = height;
    this.#density = density;
    this.#salt = null;
  }

  setStroke(stroke: Float64Array | null): void {
    this.stroke = stroke;
    this.#time = 0;
    this.#changes++;
  }

  toGround(x: number, y: number): [x: number, y: number] {
    return [(x - this.#width / 2) / this.scale, (y - this.#height / 2) / this.scale];
  }

  update(seconds: number): void {
    if (!this.paused) this.#time = (this.#time + seconds) % PERIOD;
  }

  signature(): string {
    // Twenty pictures a second are enough for the example line.
    const moment = this.#still || this.stroke !== null ? 0 : Math.floor(this.#time * 20);
    return [this.#changes, moment, this.#salt === null].join();
  }

  paint(c: CanvasRenderingContext2D): void {
    const right = this.#width / 2 / this.scale;
    const bottom = this.#height / 2 / this.scale;
    const area = { left: -right, right, top: -bottom, bottom };
    this.#salt ??= saltSheet(area, this.scale, this.#density);
    c.fillStyle = "#f1f1ed";
    c.fillRect(0, 0, this.#width, this.#height);
    // At this size the full net would compete with the line.
    c.globalAlpha = 0.45;
    c.drawImage(this.#salt, 0, 0, this.#width, this.#height);
    c.globalAlpha = 1;
    c.save();
    c.translate(this.#width / 2, this.#height / 2);
    c.lineCap = "round";
    c.lineJoin = "round";
    if (this.stroke === null) this.#paintExample(c);
    else this.#paintStroke(c, this.stroke);
    c.restore();
  }

  #trace(c: CanvasRenderingContext2D, line: Float64Array, nodes: number, closed: boolean): void {
    c.beginPath();
    for (let i = 0; i < nodes; i++) {
      c.lineTo(line[2 * i]! * this.scale, line[2 * i + 1]! * this.scale);
    }
    if (closed) c.closePath();
  }

  #paintStroke(c: CanvasRenderingContext2D, stroke: Float64Array): void {
    if (stroke.length < 2) return;
    this.#trace(c, stroke, stroke.length / 2, false);
    c.strokeStyle = css(SHOULDER);
    c.lineWidth = (DRAWN_ROAD_WIDTH + 1.9) * this.scale;
    c.stroke();
    c.strokeStyle = css(ROAD);
    c.lineWidth = DRAWN_ROAD_WIDTH * this.scale;
    c.stroke();
    c.beginPath();
    c.arc(stroke[0]! * this.scale, stroke[1]! * this.scale, 11, 0, 2 * Math.PI);
    c.lineWidth = 3;
    c.strokeStyle = CAR;
    c.stroke();
  }

  #paintExample(c: CanvasRenderingContext2D): void {
    const time = this.#still ? DRAWING : this.#time;
    const drawn = clamp(time / DRAWING);
    const closed = drawn >= 1;
    const nodes = Math.max(2, Math.round(easeInOut(drawn) * NODES));
    c.globalAlpha = this.#still ? 1 : clamp((PERIOD - time) / 0.6) * clamp(time / 0.15);
    this.#trace(c, this.#example, nodes, closed);
    c.strokeStyle = css(ROAD, 0.2);
    c.lineWidth = DRAWN_ROAD_WIDTH * this.scale;
    c.stroke();
    c.setLineDash([7, 8]);
    c.strokeStyle = CAR;
    c.lineWidth = 3;
    c.stroke();
    c.setLineDash([]);
    const tip = closed ? 0 : nodes - 1;
    c.beginPath();
    c.arc(
      this.#example[2 * tip]! * this.scale,
      this.#example[2 * tip + 1]! * this.scale,
      7,
      0,
      2 * Math.PI,
    );
    c.fillStyle = CAR;
    c.fill();
    c.lineWidth = 2.5;
    c.strokeStyle = "#fff";
    c.stroke();
  }
}
