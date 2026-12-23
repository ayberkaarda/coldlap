/** The view from behind the car, the drawing map, and the flight between them. */

import type { Pose } from "../replay/pose.ts";
import { Camera } from "./camera.ts";
import type { Clock } from "./clock.ts";
import { detailControl } from "./detail.ts";
import type { Frame } from "./frame.ts";
import { addKartShadow, drawKart, type KartView } from "./kart.ts";
import { RATE, type Lap } from "./lap.ts";
import { mapScale, rideLayout, scaleFor, type RideLayout } from "./layout.ts";
import { clamp, css, easeInOut, easeOut, mix, prefersStill, wrapAngle, type Colour } from "./maths.ts";
import { drawMapInk, drawStrokeOverRoad, type MapInk } from "./map-ink.ts";
import { drawMiniMap } from "./mini-map.ts";
import type { Painter } from "./painter.ts";
import { CAR, GREY, RED, WRECK } from "./palette.ts";
import type { Bounds } from "./placement.ts";
import {
  addBoardShadow,
  addGateShadow,
  addPostShadow,
  drawBoard,
  drawCross,
  drawDust,
  drawGate,
  drawPost,
  drawSensors,
  gatePlaces,
  type Board,
} from "./props.ts";
import type { SceneRoad } from "./road.ts";
import { drawCracks, drawGround, drawHaze, saltSheet } from "./salt.ts";
import { drawSky } from "./sky.ts";
import { drawRoad, drawTraces, textureStrength, type TyreMarks } from "./surface.ts";

export interface Rider {
  readonly lap: Lap;
  readonly paint: Colour;
}

/** Seconds of the flight down to the car, and back up to the map. */
const DESCEND = 2.1;
const CLIMB = 1.25;
/** The new road is shown from above for this time before the flight starts. */
const SHOW_ROAD = 0.6;
const GROW = 0.42;
const FADE = 0.45;
const DOWN = Math.PI / 2;
const NORTH = -Math.PI / 2;
const DOT = 6;

export class RideScene implements Painter {
  readonly sharpest = 1.6;
  readonly adapts = true;

  road: SceneRoad | null = null;
  rider: Rider | null = null;
  /** The computed reference, or the policy when the visitor drives. */
  rival: Rider | null = null;
  /** Other attempts on the same road, driven at the same time. */
  attempts: readonly Lap[] = [];
  /** Attempts whose whole way is drawn on the ground. */
  traces: readonly Lap[] = [];
  boards: readonly Board[] = [];
  /** Tyre marks of the whole lap, or only of the part that has been driven. */
  marks: "worn" | "fresh" = "worn";
  sensors = false;
  /** Distances that the sensors measure for a pose. */
  measure: ((pose: Pose) => ArrayLike<number>) | null = null;
  ink: MapInk | null = null;
  onArrival: (() => void) | null = null;
  /** Called before every frame, for a car that is driven right now. */
  onFrame: ((seconds: number) => void) | null = null;

  readonly #camera = new Camera();
  #layout: RideLayout = rideLayout("wide", 1, 1);
  #density = 1;
  #canvasSize: readonly [width: number, height: number] = [1, 1];
  #scale = 1;
  /** 0 above the map, 1 behind the car. */
  #height = 1;
  #goal = 1;
  #wait = 0;
  #fade = 0;
  #grow = 0;
  #growFrom = { x: 0, y: 0, width: 1, height: 1 };
  #lastPicture: HTMLCanvasElement | null = null;
  #sheet: { canvas: HTMLCanvasElement; area: Bounds; key: string } | null = null;
  #changes = 0;

  constructor(readonly clock: Clock) {
    clock.onRepeat = () => {
      this.#fade = prefersStill() ? 0 : 1;
    };
  }

  resize(width: number, height: number, density: number): void {
    this.#canvasSize = [width, height];
    this.#density = density;
    this.refresh();
  }

  setLayout(layout: RideLayout): void {
    this.#layout = layout;
    this.refresh();
  }

  /** Paints the next frame even if nothing that the scene knows of has changed. */
  refresh(): void {
    this.#changes++;
  }

  get isOnMap(): boolean {
    return this.#goal === 0;
  }

  get isFlying(): boolean {
    return this.#goal === 1 ? this.#height < 0.86 : this.#height > 0.04;
  }

  /** Metres on the ground for a place on the map. */
  toGround(x: number, y: number): [x: number, y: number] {
    return [(x - this.#layout.width / 2) / this.#scale, (y - this.#layout.height / 2) / this.#scale];
  }

  toMapPixels(x: number, y: number): [x: number, y: number] {
    return [this.#layout.width / 2 + x * this.#scale, this.#layout.height / 2 + y * this.#scale];
  }

  /** Goes up to the map. `track` has to fit on it. */
  showMap(track: Bounds | null): void {
    const { width, height } = this.#layout;
    this.#scale = track === null ? mapScale(width, height) : scaleFor(width, height, track);
    this.#goal = 0;
    if (prefersStill()) this.#height = 0;
    this.refresh();
  }

  /** Starts on the map without a flight, for a stroke from the small drawing area. */
  startOnMap(): void {
    this.showMap(null);
    this.#height = 0;
  }

  /** Ends the flight up to the map at once, because the visitor is already drawing. */
  landOnMap(): void {
    if (this.#goal === 0) this.#height = 0;
  }

  showRoad(options: { readonly afterDrawing: boolean }): void {
    this.#goal = 1;
    if (prefersStill()) this.#height = 1;
    else if (options.afterDrawing) this.#wait = this.#grow > 0 ? SHOW_ROAD + GROW : SHOW_ROAD;
    this.refresh();
  }

  jumpToRoad(): void {
    this.#goal = 1;
    this.#height = 1;
    this.#wait = 0;
    this.#grow = 0;
    this.refresh();
  }

  /** Opens the map out of a rectangle on the screen, over the last picture. */
  growFrom(rectangle: { x: number; y: number; width: number; height: number }, canvas: HTMLCanvasElement) {
    if (prefersStill()) return;
    const copy = document.createElement("canvas");
    copy.width = canvas.width;
    copy.height = canvas.height;
    copy.getContext("2d")?.drawImage(canvas, 0, 0);
    this.#lastPicture = copy;
    this.#growFrom = rectangle;
    this.#grow = 1;
  }

  update(seconds: number): void {
    this.onFrame?.(seconds);
    this.#fade = Math.max(0, this.#fade - seconds / FADE);
    this.#grow = Math.max(0, this.#grow - seconds / GROW);
    const wasFlying = this.isFlying;
    if (this.#goal === 1 && this.#wait > 0) {
      // The flight starts when the lap is there.
      this.#wait = Math.max(this.rider === null ? 0.01 : 0, this.#wait - seconds);
    } else if (this.#height !== this.#goal) {
      const step = seconds / (this.#goal > this.#height ? DESCEND : CLIMB);
      this.#height = clamp(this.#height + (this.#goal > this.#height ? step : -step));
    }
    if (wasFlying !== this.isFlying) this.onArrival?.();
    const riding = this.#goal === 0 || this.#height >= 0.9;
    if (riding && this.rider !== null) this.clock.advance(seconds);
  }

  signature(): string | null {
    const moving =
      this.#fade > 0 ||
      this.#grow > 0 ||
      this.#wait > 0 ||
      (!this.clock.paused && this.clock.time < this.clock.last);
    if (moving) return null;
    return [this.#changes, this.clock.time, this.#height, detailControl.level].join();
  }

  paint(c: CanvasRenderingContext2D): void {
    const [width, height] = this.#canvasSize;
    if (this.#grow === 0 || this.#lastPicture === null) {
      this.#lastPicture = null;
      this.#paintScene(c);
      return;
    }
    const part = 1 - easeInOut(this.#grow);
    const from = this.#growFrom;
    const w = mix(from.width, width, part);
    const h = mix(from.height, height, part);
    const zoom = w / width;
    c.drawImage(this.#lastPicture, 0, 0, width, height);
    c.save();
    c.beginPath();
    c.rect(from.x * (1 - part), from.y * (1 - part), w, h);
    c.clip();
    c.translate(from.x * (1 - part), from.y * (1 - part) + (h - height * zoom) / 2);
    c.scale(zoom, zoom);
    this.#paintScene(c);
    c.restore();
  }

  /** The camera stays at the place where a car left the road, and the car slides away from it. */
  #watched(): Pose | null {
    const { rider, clock } = this;
    if (rider === null) return null;
    const { lap } = rider;
    if (lap.ending === "left_road" && clock.time >= lap.end) return lap.poses[lap.driven - 1] ?? null;
    return lap.at(clock.time);
  }

  #aim(pose: Pose | null): Camera {
    const { width, height, focal, centreY, pitch, distance } = this.#layout;
    const camera = this.#camera;
    const above = focal / this.#scale;
    const part = this.#height;
    if (part <= 0 || pose === null || this.rider === null) {
      return camera.place(0, 0, above, NORTH, DOWN).lens(focal, width / 2, height / 2, width);
    }
    const fast = clamp(pose.speed / 20);
    const eased = easeInOut(part);
    const turned = easeInOut(clamp((part - 0.28) / 0.72));
    const moved = easeOut(clamp(part * 1.25));
    const direction = this.rider.lap.direction(Math.min(this.clock.time, this.clock.end));
    const yaw = NORTH + wrapAngle(direction - NORTH) * turned;
    const tilt = mix(DOWN, pitch, turned);
    const away = Math.exp(mix(Math.log(above), Math.log(distance * (1 + 0.1 * fast)), eased));
    const x = mix(0, pose.x + Math.cos(direction) * 0.25, moved);
    const y = mix(0, pose.y + Math.sin(direction) * 0.25, moved);
    const shaking = !this.clock.paused && !prefersStill() && !this.clock.isOver;
    const shake = shaking ? Math.min(1, pose.speed / 16) * 0.012 * Math.sin(this.clock.time * 41) : 0;
    return camera
      .place(
        x - Math.cos(yaw) * Math.cos(tilt) * away,
        y - Math.sin(yaw) * Math.cos(tilt) * away,
        mix(0, 0.42, turned) + Math.sin(tilt) * away + shake,
        yaw,
        tilt,
      )
      .lens(focal * (1 - 0.09 * fast * eased), width / 2, mix(height / 2, centreY, turned), width);
  }

  #paintScene(c: CanvasRenderingContext2D): void {
    const { width, height } = this.#layout;
    const pose = this.rider?.lap.at(this.clock.time) ?? null;
    const camera = this.#aim(this.#watched());
    const closeness = clamp((this.#height - 0.15) / 0.6);
    const detail = detailControl.level;
    const frame: Frame = { c, camera, width, height, detail, closeness };
    const { horizon } = camera;
    const area = this.road?.bounds ?? { left: -72, right: 72, top: -45, bottom: 45 };
    c.lineJoin = "round";
    c.lineCap = "butt";
    if (horizon > -40) drawSky(frame, horizon);
    drawGround(frame, horizon, area);
    if (this.#height < 0.3) this.#paintSheet(c, 1 - this.#height / 0.3);
    if (this.#height > 0.08) drawCracks(frame, clamp((this.#height - 0.1) / 0.5));
    if (this.ink !== null && this.#height < 0.3) {
      // The new road appears while the scene waits above it.
      const formed = this.#goal === 1 ? clamp(1 - (this.#wait - 0.15) / 0.45) : null;
      if (this.ink.kind !== "repaired" || this.#wait > 0) {
        drawMapInk(frame, this.ink, formed ?? 0);
        return;
      }
    }
    if (this.road === null) return;
    const faint = this.isOnMap ? mix(0.32, 1, clamp(this.#height * 1.6)) : 1;
    drawRoad(frame, this.road, {
      opacity: faint,
      texture: textureStrength(this.#height),
      pose,
      marks: this.#height > 0.3 ? this.#tyreMarks() : [],
    });
    if (this.traces.length > 0) drawTraces(frame, this.traces);
    drawHaze(frame, horizon);
    if (this.ink !== null && this.isOnMap) drawStrokeOverRoad(frame, this.ink.stroke);
    if (pose !== null) this.#paintThings(frame, this.road, pose);
    if (this.#fade > 0) {
      c.fillStyle = `rgba(240,243,243,${this.#fade.toFixed(3)})`;
      c.fillRect(0, 0, width, height);
    }
    if (this.#height > 0.75) this.#paintMiniMap(frame, this.road, pose, (this.#height - 0.75) * 4);
  }

  #tyreMarks(): TyreMarks[] {
    const { rider, clock } = this;
    if (rider === null) return [];
    const { lap } = rider;
    const now = Math.floor(Math.min(clock.time, clock.last) * RATE);
    if (this.marks === "fresh") return [{ lap, from: 0, to: now, strength: 0.5 }];
    return [
      { lap, from: Math.max(0, now - 70), to: now, strength: 0.5 },
      { lap, from: 0, to: lap.driven - 1, strength: 0.26 },
    ];
  }

  /** The cracked salt from straight above, scaled along with the camera. */
  #paintSheet(c: CanvasRenderingContext2D, opacity: number): void {
    const { width, height } = this.#layout;
    const key = [width, height, this.#scale, this.#density].join();
    if (this.#sheet?.key !== key) {
      const margin = 16;
      const area = {
        left: -width / 2 / this.#scale - margin,
        right: width / 2 / this.#scale + margin,
        top: -height / 2 / this.#scale - margin,
        bottom: height / 2 / this.#scale + margin,
      };
      this.#sheet = { canvas: saltSheet(area, this.#scale, this.#density), area, key };
    }
    const { canvas, area } = this.#sheet;
    const from = this.#camera.project(area.left, area.top, 0);
    const to = this.#camera.project(area.right, area.bottom, 0);
    c.save();
    c.globalAlpha = opacity;
    c.drawImage(canvas, from[0], from[1], to[0] - from[0], to[1] - from[1]);
    c.restore();
  }

  /** Cars, posts, flags and boards: their shadows first, then everything from far to near. */
  #paintThings(frame: Frame, road: SceneRoad, pose: Pose): void {
    const { c, camera, detail, closeness } = frame;
    const { time } = this.clock;
    const karts = this.#karts(pose);
    const things: { depth: number; draw: () => void }[] = [];
    c.beginPath();
    for (const kart of karts) {
      things.push({ depth: kart.depth, draw: () => { drawKart(frame, kart); } });
      if (kart.opacity > 0.5 && kart.depth > 0.3 && kart.depth < 90) addKartShadow(frame, kart);
    }
    road.posts.forEach((post, i) => {
      if (i % (detail + 1) !== 0) return;
      const depth = camera.depth(post.x, post.y, 0);
      if (depth <= 0.7 || depth >= 130) return;
      things.push({ depth, draw: () => { drawPost(frame, post, depth); } });
      if (depth < 60) addPostShadow(frame, post);
    });
    for (const board of this.boards) {
      const depth = camera.depth(board.x, board.y, 0);
      if (board.from > time || depth <= 1 || depth >= 90) continue;
      things.push({ depth, draw: () => { drawBoard(frame, board); } });
      addBoardShadow(frame, board);
    }
    const gate = gatePlaces(road);
    const gateDepth = camera.depth(road.points[0]!, road.points[1]!, 0);
    if (gateDepth > 1.4 && gateDepth < 200 && closeness > 0.3) {
      things.push({ depth: gateDepth, draw: () => { drawGate(frame, road, gate, time); } });
      addGateShadow(frame, gate);
    }
    c.fillStyle = `rgba(44,56,70,${(0.46 * mix(0.6, 1, closeness)).toFixed(3)})`;
    c.fill("nonzero");

    this.#paintMeasurements(frame, pose);
    things.sort((a, b) => b.depth - a.depth);
    for (const thing of things) thing.draw();
    this.#paintDust(frame);
  }

  #karts(pose: Pose): KartView[] {
    const camera = this.#camera;
    const { time } = this.clock;
    const karts: KartView[] = [];
    const add = (at: Pose, paint: Colour, opacity: number, simple: boolean) => {
      karts.push({ pose: at, paint, opacity, simple, depth: camera.depth(at.x, at.y, 0.2) });
    };
    const ownDepth = camera.depth(pose.x, pose.y, 0.2);
    /** Cars that would hide the chosen one fade out. */
    const opacityOf = (other: Pose) => {
      const gap = Math.hypot(other.x - pose.x, other.y - pose.y);
      const opacity = clamp((gap - 1.9) / 0.9);
      if (camera.depth(other.x, other.y, 0.2) > ownDepth - 0.4) return opacity;
      const aside = Math.abs(camera.aside(other.x, other.y) - camera.aside(pose.x, pose.y));
      return Math.min(opacity, clamp((aside - 1.5) / 0.6));
    };
    for (const lap of this.attempts) {
      const other = lap.at(time);
      const opacity = opacityOf(other);
      const wrecked = lap.ending === "left_road" && time >= lap.end;
      if (opacity > 0.02) add(other, wrecked ? WRECK : GREY, opacity, true);
    }
    if (this.rival !== null) add(this.rival.lap.at(time), this.rival.paint, 1, true);
    add(pose, this.rider?.paint ?? RED, 1, false);
    return karts;
  }

  #paintMeasurements(frame: Frame, pose: Pose): void {
    const lap = this.rider?.lap;
    if (lap === undefined) return;
    const hasLeft = lap.ending === "left_road" && this.clock.time >= lap.end;
    const place = hasLeft ? (lap.poses[lap.driven - 1] ?? pose) : pose;
    if ((this.sensors || hasLeft) && this.measure !== null) {
      drawSensors(frame, place, this.measure(place));
    }
    if (hasLeft) drawCross(frame, place);
  }

  #paintDust(frame: Frame): void {
    const lap = this.rider?.lap;
    if (lap?.ending !== "left_road" || this.clock.time < lap.end) return;
    const now = this.clock.time * RATE;
    const places = lap.poses
      .slice(lap.driven - 1, Math.max(lap.driven, Math.floor(now)))
      .map((pose, i) => ({ pose, age: (now - (lap.driven - 1 + i)) / RATE }));
    drawDust(frame, places);
  }

  #paintMiniMap(frame: Frame, road: SceneRoad, pose: Pose | null, opacity: number): void {
    const { map } = this.#layout;
    if (map === null) return;
    const { time, end } = this.clock;
    const dots = this.boards
      .filter((board) => board.from <= time)
      .map(({ x, y }) => ({ x, y, colour: CAR, radius: DOT / 2 }));
    if (this.rival !== null) {
      const { lap, paint } = this.rival;
      dots.push({ ...lap.at(Math.min(time, lap.end)), colour: css(paint), radius: DOT });
    }
    if (pose !== null && this.rider !== null) {
      const at = this.rider.lap.at(Math.min(time, end));
      dots.push({ x: at.x, y: at.y, colour: css(this.rider.paint), radius: DOT });
    }
    drawMiniMap(frame, road, map, dots, clamp(opacity));
  }
}
