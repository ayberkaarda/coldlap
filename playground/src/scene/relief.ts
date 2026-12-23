/**
 * The whole lap from a raised place. The wall along the driven line is as high as the speed. Its
 * yellow part is speed that the reference had and the car did not.
 */

import type { LapByMetre } from "../analysis/by-metre.ts";
import type { Study } from "../analysis/study.ts";
import { Camera, polygon, shadowPolygon, type Spot } from "./camera.ts";
import { SHADOW_X, SHADOW_Y, SUN, type Frame } from "./frame.ts";
import { blend, clamp, css, type Colour } from "./maths.ts";
import type { Painter } from "./painter.ts";
import { CAR, HAZE, INK, REFERENCE } from "./palette.ts";
import { toScene } from "./placement.ts";
import type { SceneRoad } from "./road.ts";
import { drawCrackNet, drawGround, drawHaze } from "./salt.ts";
import type { PlacedSign } from "./signs.ts";
import { drawRoad } from "./surface.ts";

export interface ReliefLayout {
  readonly width: number;
  readonly height: number;
  /** The circuit with its wall is fitted into this box. */
  readonly box: { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number };
  readonly tall: boolean;
}

/** Eye of the viewer for a circuit of 144 m: metres in front of its middle and above the ground. */
const EYES = {
  wide: { back: 115, up: 79, pitch: 0.6, wall: 0.62 },
  tall: { back: 150, up: 142, pitch: 0.72, wall: 0.4 },
} as const;
const USUAL_SPAN = 144;
const CLOSENESS = 0.55;
/** Pixels around a metre of the lap in which the pointer selects it. */
const REACH = 60;
const MISSING_LIGHT: Colour = [255, 201, 51];
const MISSING_DARK: Colour = [240, 180, 24];

interface Line {
  readonly x: Float64Array;
  readonly y: Float64Array;
}

export class ReliefScene implements Painter {
  readonly sharpest = 2;
  readonly adapts = false;
  metre = 0;
  signs: readonly PlacedSign[] = [];
  /** Called before every frame. It moves the metre while the lap is playing. */
  onFrame: ((seconds: number) => void) | null = null;

  readonly #camera = new Camera();
  readonly #line: Line;
  readonly #wall: number;
  readonly #eye: { x: number; y: number; z: number; pitch: number };
  #density = 1;
  #still: HTMLCanvasElement | null = null;

  constructor(
    readonly road: SceneRoad,
    readonly study: Study,
    readonly layout: ReliefLayout,
  ) {
    const { own } = study;
    this.#line = { x: new Float64Array(own.x.length), y: new Float64Array(own.x.length) };
    own.x.forEach((x, i) => {
      const [sceneX, sceneY] = toScene(road.placement, x, own.y[i]!);
      this.#line.x[i] = sceneX;
      this.#line.y[i] = sceneY;
    });
    const { left, right, top, bottom } = road.bounds;
    const eye = EYES[layout.tall ? "tall" : "wide"];
    const span = Math.max(right - left, bottom - top, 60) / USUAL_SPAN;
    this.#wall = eye.wall * span;
    this.#eye = {
      x: (left + right) / 2,
      y: (top + bottom) / 2 + eye.back * span,
      z: eye.up * span,
      pitch: eye.pitch,
    };
    this.#fit();
  }

  resize(_width: number, _height: number, density: number): void {
    this.#density = density;
    this.#still = null;
  }

  update(seconds: number): void {
    this.onFrame?.(seconds);
  }

  signature(): string {
    return [this.metre, this.signs.length, this.#still === null].join();
  }

  /** The camera stays where it is, and the lens is chosen so that the circuit fills its box. */
  #fit(): void {
    const { x, y, z, pitch } = this.#eye;
    const camera = this.#camera.place(x, y, z, -Math.PI / 2, pitch).lens(1, 0, 0);
    let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity];
    const include = ([px, py]: readonly [number, number, number]) => {
      left = Math.min(left, px);
      right = Math.max(right, px);
      top = Math.min(top, py);
      bottom = Math.max(bottom, py);
    };
    for (let i = 0; i < this.road.nodes; i += 2) {
      const aside = this.road.halfWidth[i]! + 1;
      include(camera.project(...this.road.beside(i, aside)));
      include(camera.project(...this.road.beside(i, -aside)));
    }
    for (let i = 0; i <= this.study.end; i += 2) include(this.#above(i, this.#highest(i)));
    const { box } = this.layout;
    const focal = Math.min(
      (box.right - box.left) / (right - left),
      (box.bottom - box.top) / (bottom - top),
    );
    camera.lens(
      focal,
      (box.left + box.right - (left + right) * focal) / 2,
      (box.top + box.bottom - (top + bottom) * focal) / 2,
    );
  }

  #above(metre: number, z: number) {
    return this.#camera.project(this.#line.x[metre]!, this.#line.y[metre]!, z);
  }

  #heightOf(lap: LapByMetre, metre: number): number {
    return lap.speed[Math.min(metre, lap.speed.length - 1)]! * this.#wall;
  }

  #highest(metre: number): number {
    const own = this.#heightOf(this.study.own, metre);
    const { reference } = this.study;
    return reference === null ? own : Math.max(own, this.#heightOf(reference, metre));
  }

  #nearestMetre(metre: number): number {
    return clamp(Math.round(metre), 0, this.study.end);
  }

  /** The upper edge of the wall on the screen. */
  placeOf(metre: number): readonly [x: number, y: number] {
    const at = this.#nearestMetre(metre);
    const [x, y] = this.#above(at, this.#highest(at));
    return [x, y];
  }

  /** The metre under the pointer, on the ground or on the wall. */
  metreAt(x: number, y: number): number | null {
    let nearest = REACH * REACH;
    let found: number | null = null;
    for (let metre = 0; metre <= this.study.end; metre++) {
      for (const part of [0, 0.5, 1]) {
        const at = this.#above(metre, this.#heightOf(this.study.own, metre) * part);
        const distance = (at[0] - x) ** 2 + (at[1] - y) ** 2 + part * 30;
        if (distance < nearest) {
          nearest = distance;
          found = metre;
        }
      }
    }
    return found;
  }

  paint(c: CanvasRenderingContext2D): void {
    const { width, height } = this.layout;
    if (this.#still === null) {
      const still = document.createElement("canvas");
      still.width = Math.round(width * this.#density);
      still.height = Math.round(height * this.#density);
      const pen = still.getContext("2d");
      if (pen !== null) {
        pen.scale(this.#density, this.#density);
        this.#paintStill(pen);
      }
      this.#still = still;
    }
    c.drawImage(this.#still, 0, 0, width, height);
    this.#paintCursor(c);
  }

  #paintStill(c: CanvasRenderingContext2D): void {
    const { width, height } = this.layout;
    const camera = this.#camera;
    const { horizon } = camera;
    const frame: Frame = { c, camera, width, height, detail: 0, closeness: CLOSENESS };
    const { left, right, top, bottom } = this.road.bounds;
    c.lineJoin = "round";
    c.fillStyle = css(HAZE);
    c.fillRect(0, 0, width, height);
    drawGround(frame, horizon, this.road.bounds);
    const around = Math.max(right - left, bottom - top);
    drawCrackNet(frame, {
      left: left - 3 * around,
      right: right + 3 * around,
      top: top - 1.2 * around,
      bottom: bottom + around,
    });
    drawRoad(frame, this.road, { opacity: 1, texture: 0, pose: null, marks: [] });
    // There is no sky in this view, so the far ground melts into the plain background.
    drawHaze(frame, Math.min(horizon, -21));
    this.#paintDistance(frame, Math.max(0, horizon));
    this.#paintWallShadow(frame);
    this.#paintWall(frame);
    if (this.study.finished) return;
    const end = this.#above(this.study.end, 0);
    for (const [line, colour] of [
      [9, "#fff"],
      [4.5, CAR],
    ] as const) {
      c.beginPath();
      c.moveTo(end[0] - 9, end[1] - 9);
      c.lineTo(end[0] + 9, end[1] + 9);
      c.moveTo(end[0] + 9, end[1] - 9);
      c.lineTo(end[0] - 9, end[1] + 9);
      c.lineWidth = line;
      c.strokeStyle = colour;
      c.stroke();
    }
  }

  #paintDistance({ c, width, height }: Frame, horizon: number): void {
    const veil = c.createLinearGradient(0, horizon, 0, horizon + height * 0.3);
    veil.addColorStop(0, css(HAZE));
    veil.addColorStop(1, css(HAZE, 0));
    c.fillStyle = veil;
    c.fillRect(0, horizon, width, height * 0.3);
  }

  #ground(metre: number, z = 0): Spot {
    return [this.#line.x[metre]!, this.#line.y[metre]!, z];
  }

  #paintWallShadow({ c, camera }: Frame): void {
    const fall = (metre: number): Spot => {
      const [x, y] = this.#ground(metre);
      const height = this.#highest(metre);
      return [x + SHADOW_X * height, y + SHADOW_Y * height, 0];
    };
    c.beginPath();
    for (let i = 0; i < this.study.end; i++) {
      shadowPolygon(c, camera, [this.#ground(i), this.#ground(i + 1), fall(i + 1), fall(i)]);
    }
    c.fillStyle = "rgba(44,56,70,.2)";
    c.fill("nonzero");
  }

  #paintWall(frame: Frame): void {
    const { c, camera } = frame;
    const { own, reference, end } = this.study;
    const thin = this.layout.tall;
    const order = Array.from({ length: end }, (_, i) => i).sort(
      (a, b) => camera.depth(...this.#ground(b)) - camera.depth(...this.#ground(a)),
    );
    const face = (i: number, low: [number, number], high: [number, number], colour: string) => {
      c.beginPath();
      polygon(c, camera, [
        this.#ground(i, low[0]),
        this.#ground(i + 1, low[1]),
        this.#ground(i + 1, high[1]),
        this.#ground(i, high[0]),
      ]);
      c.fillStyle = colour;
      c.fill();
      c.strokeStyle = colour;
      c.lineWidth = 0.7;
      c.stroke();
    };
    const rail = (i: number, [from, to]: [number, number], colour: string, line: number) => {
      const a = this.#above(i, from);
      const b = this.#above(i + 1, to);
      c.beginPath();
      c.moveTo(a[0], a[1]);
      c.lineTo(b[0], b[1]);
      c.strokeStyle = colour;
      c.lineWidth = line;
      c.stroke();
    };
    c.lineCap = "round";
    for (const i of order) {
      const light = this.#lightOn(i);
      const height: [number, number] = [this.#heightOf(own, i), this.#heightOf(own, i + 1)];
      const grey: Colour = [200 * light + 14, 209 * light + 14, 215 * light + 14];
      face(i, [0, 0], height, css(grey));
      if (reference !== null) {
        const other: [number, number] = [
          this.#heightOf(reference, i),
          this.#heightOf(reference, i + 1),
        ];
        if (other[0] > height[0] + 0.06 || other[1] > height[1] + 0.06) {
          const missing = blend(MISSING_LIGHT, MISSING_DARK, clamp((1.06 - light) / 0.2));
          const low: [number, number] = [Math.min(height[0], other[0]), Math.min(height[1], other[1])];
          const high: [number, number] = [Math.max(height[0], other[0]), Math.max(height[1], other[1])];
          face(i, low, high, css(missing));
        }
        rail(i, other, REFERENCE, thin ? 1.6 : 2.2);
      }
      rail(i, height, CAR, thin ? 2 : 2.8);
    }
  }

  /** Light on the side of the wall that faces the viewer. */
  #lightOn(i: number): number {
    const [ax, ay] = this.#ground(i);
    const [bx, by] = this.#ground(i + 1);
    const length = Math.hypot(bx - ax, by - ay) || 1;
    let nx = -(by - ay) / length;
    let ny = (bx - ax) / length;
    if ((this.#camera.x - ax) * nx + (this.#camera.y - ay) * ny < 0) {
      nx = -nx;
      ny = -ny;
    }
    return 0.86 + 0.22 * Math.max(0, nx * SUN[0] + ny * SUN[1]);
  }

  #paintCursor(c: CanvasRenderingContext2D): void {
    const metre = this.#nearestMetre(this.metre);
    const { own, reference } = this.study;
    const ground = this.#above(metre, 0);
    const car = this.#above(metre, this.#heightOf(own, metre));
    const other = reference === null ? null : this.#above(metre, this.#heightOf(reference, metre));
    c.lineCap = "round";
    c.lineWidth = 2;
    c.strokeStyle = INK;
    for (const { stem } of this.signs) {
      c.beginPath();
      c.moveTo(stem.fromX, stem.fromY);
      c.lineTo(stem.toX, stem.toY);
      c.stroke();
    }
    const top = Math.min(car[1], other?.[1] ?? Infinity) - 6;
    for (const [line, colour] of [
      [5.5, "#fff"],
      [2.4, INK],
    ] as const) {
      c.beginPath();
      c.moveTo(ground[0], ground[1]);
      c.lineTo(car[0], top);
      c.lineWidth = line;
      c.strokeStyle = colour;
      c.stroke();
    }
    const dot = (x: number, y: number, colour: string) => {
      c.beginPath();
      c.arc(x, y, this.layout.tall ? 5 : 6, 0, 2 * Math.PI);
      c.fillStyle = colour;
      c.fill();
      c.lineWidth = 2;
      c.strokeStyle = "#fff";
      c.stroke();
    };
    if (other !== null) dot(other[0], other[1], REFERENCE);
    dot(car[0], car[1], CAR);
  }
}
