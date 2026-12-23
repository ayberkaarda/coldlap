/** The road: shoulder, asphalt, grit, tyre marks, white lines, kerbs and the start line. */

import type { Pose } from "../replay/pose.ts";
import { polygon, type Spot } from "./camera.ts";
import type { Frame } from "./frame.ts";
import type { Lap } from "./lap.ts";
import { clamp, css, hash, mix } from "./maths.ts";
import { ROAD, SHOULDER } from "./palette.ts";
import { hasKerb, type SceneRoad } from "./road.ts";

/** A distance from the centre line: a side of the road, and metres beyond its edge. */
interface Edge {
  readonly side: -1 | 0 | 1;
  readonly beyond: number;
}

const edge = (side: -1 | 1, beyond: number): Edge => ({ side, beyond: side * beyond });
const middle = (aside: number): Edge => ({ side: 0, beyond: aside });

const LINE_WIDTH = 0.13;
const KERB = [0.02, 0.62] as const;
const NEAR_LIMIT = [150, 90, 60] as const;

/** Bands along the road for one picture. Depths of the nodes are shared by all of them. */
class Bands {
  readonly depths: Float64Array;
  readonly #widest: number;

  constructor(
    private readonly frame: Frame,
    private readonly road: SceneRoad,
  ) {
    const { camera } = frame;
    this.depths = new Float64Array(road.nodes);
    for (let i = 0; i < road.nodes; i++) {
      this.depths[i] = camera.depth(road.points[2 * i]!, road.points[2 * i + 1]!, 0);
    }
    this.#widest = Math.max(...road.halfWidth) + 1.6;
  }

  #at(node: number, { side, beyond }: Edge): Spot {
    return this.road.beside(node, side * this.road.halfWidth[node]! + beyond);
  }

  /**
   * Adds a band to the current path. A stretch in front of the camera becomes one outline, so
   * that the canvas has few pieces to join.
   */
  add(right: Edge, left: Edge, from = 0, to = this.road.nodes, wanted?: (node: number) => boolean) {
    const { c, camera } = this.frame;
    const { nodes } = this.road;
    let run: number[] = [];
    const finish = () => {
      if (run.length > 1) {
        run.forEach((node, i) => {
          const [x, y] = this.#at(node, right);
          const at = camera.project(x, y, 0);
          if (i === 0) c.moveTo(at[0], at[1]);
          else c.lineTo(at[0], at[1]);
        });
        for (let i = run.length - 1; i >= 0; i--) {
          const [x, y] = this.#at(run[i]!, left);
          const at = camera.project(x, y, 0);
          c.lineTo(at[0], at[1]);
        }
        c.closePath();
      }
      run = [];
    };
    for (let k = from; k < to; k++) {
      const node = k % nodes;
      const next = (node + 1) % nodes;
      const nearer = Math.min(this.depths[node]!, this.depths[next]!);
      const farther = Math.max(this.depths[node]!, this.depths[next]!);
      if (wanted?.(node) === false || farther < -this.#widest) {
        finish();
      } else if (nearer < this.#widest + 0.4) {
        finish();
        polygon(c, camera, [
          this.#at(node, right),
          this.#at(next, right),
          this.#at(next, left),
          this.#at(node, left),
        ]);
      } else {
        if (run.length === 0) run.push(node);
        // In the distance every second node is enough.
        if (nearer < 45 || k + 1 === to || next % 2 === 0 || wanted !== undefined) run.push(next);
      }
    }
    finish();
  }
}

export interface RoadLook {
  /** 1 behind the car, less above the map. */
  readonly opacity: number;
  /** Strength of the grit and the patches near the car. */
  readonly texture: number;
  readonly pose: Pose | null;
  readonly marks: readonly TyreMarks[];
}

export interface TyreMarks {
  readonly lap: Lap;
  readonly from: number;
  readonly to: number;
  readonly strength: number;
}

export function drawRoad(frame: Frame, road: SceneRoad, look: RoadLook): void {
  const { c, detail } = frame;
  const bands = new Bands(frame, road);
  const limit = look.opacity === 1 ? NEAR_LIMIT[detail] : Infinity;
  const isNear = (node: number) => bands.depths[node]! < limit;
  const fill = (colour: string, add: () => void) => {
    c.beginPath();
    add();
    c.fillStyle = colour;
    c.fill();
  };
  c.save();
  c.globalAlpha = look.opacity;

  fill(css(SHOULDER), () => {
    bands.add(edge(1, 0.95), edge(1, 0.06));
    bands.add(edge(-1, 0.06), edge(-1, 0.95));
  });
  fill(css(ROAD), () => {
    bands.add(edge(1, 0.14), edge(-1, 0.14));
  });
  if (look.texture > 0 && look.pose !== null) {
    drawTexture(frame, road, bands, look.pose, look.texture);
  }
  for (const mark of look.marks) {
    fill(`rgba(24,25,28,${String(mark.strength)})`, () => {
      addTyreMarks(frame, mark);
    });
  }
  fill("rgb(232,234,232)", () => {
    bands.add(edge(1, 0), edge(1, -LINE_WIDTH), 0, road.nodes, isNear);
    bands.add(edge(-1, -LINE_WIDTH), edge(-1, 0), 0, road.nodes, isNear);
  });
  for (const odd of [0, 1]) {
    fill(odd === 1 ? "rgb(198,48,38)" : "rgb(243,243,240)", () => {
      for (const side of [1, -1] as const) {
        const [inner, outer] = KERB;
        bands.add(edge(side, outer), edge(side, inner), 0, road.nodes, (node) =>
          node % 2 === odd && isNear(node) && hasKerb(road, node, side),
        );
      }
    });
  }
  drawStartLine(frame, road);
  c.restore();
}

/** Mended patches, and grit that speed pulls into long streaks. */
function drawTexture(
  { c, camera, detail }: Frame,
  road: SceneRoad,
  bands: Bands,
  pose: Pose,
  strength: number,
): void {
  const { nodes } = road;
  const here = road.node(pose.progress);
  const opacity = c.globalAlpha;
  c.globalAlpha = opacity * strength;
  c.beginPath();
  for (let k = here - 6; k < here + 60; k++) {
    const node = (k + nodes) % nodes;
    if (hash(node, 21) <= 0.93) continue;
    const aside = (hash(node, 22) - 0.5) * 2 * (road.halfWidth[node]! - 1.2);
    const half = 0.5 + hash(node, 23) * 0.9;
    const length = 2 + Math.floor(hash(node, 24) * 5);
    bands.add(middle(aside + half), middle(aside - half), node, node + length);
  }
  c.fillStyle = "rgba(38,41,46,.42)";
  c.fill();

  const along = (node: number, part: number, aside: number): Spot => {
    const from = (node + Math.floor(part)) % nodes;
    const to = (from + 1) % nodes;
    const rest = part - Math.floor(part);
    const [ax, ay] = road.beside(from, aside);
    const [bx, by] = road.beside(to, aside);
    return [mix(ax, bx, rest), mix(ay, by, rest), 0];
  };
  const dark = new Path2D();
  const light = new Path2D();
  const reach = [26, 18, 13][detail]!;
  for (let k = -5; k < reach; k++) {
    const node = (here + k + nodes) % nodes;
    const grains = (k < 7 ? 34 : k < 15 ? 18 : 7) >> detail;
    for (let grain = 0; grain < grains; grain++) {
      const aside = (hash(node, 40 + grain) - 0.5) * 2 * (road.halfWidth[node]! - 0.12);
      const from = hash(node, 60 + grain);
      const to = from + 0.05 + 0.1 * hash(node, 180 + grain) + pose.speed * 0.03;
      const half = 0.003 + 0.009 * hash(node, 290 + grain) ** 2;
      polygon(grain % 3 === 0 ? light : dark, camera, [
        along(node, from, aside - half),
        along(node, to, aside - half),
        along(node, to, aside + half),
        along(node, from, aside + half),
      ]);
    }
  }
  c.fillStyle = "rgba(28,30,34,.55)";
  c.fill(dark);
  c.fillStyle = "rgba(190,196,202,.38)";
  c.fill(light);
  c.globalAlpha = opacity;
}

const TYRE_WIDTH = 0.13;
const REAR_AXLE = 0.5;

function addTyreMarks({ c, camera }: Frame, { lap, from, to }: TyreMarks): void {
  const behind = (pose: Pose, aside: number): Spot => {
    const cos = Math.cos(pose.heading);
    const sin = Math.sin(pose.heading);
    return [
      pose.x - sin * aside - cos * REAR_AXLE,
      pose.y + cos * aside - sin * REAR_AXLE,
      0,
    ];
  };
  for (let i = from; i < to; i += 2) {
    const a = lap.poses[i];
    const b = lap.poses[Math.min(to, i + 2)];
    if (a === undefined || b === undefined) continue;
    if (Math.hypot(a.x - camera.x, a.y - camera.y) > 90) continue;
    if (camera.depth(a.x, a.y, 0) < 0.2 && camera.depth(b.x, b.y, 0) < 0.2) continue;
    for (const aside of [-0.6, 0.5]) {
      polygon(c, camera, [
        behind(a, aside),
        behind(b, aside),
        behind(b, aside + TYRE_WIDTH),
        behind(a, aside + TYRE_WIDTH),
      ]);
    }
  }
}

const CHEQUERS = 12;
const CHEQUER_DEPTH = 0.45;

function drawStartLine({ c, camera }: Frame, road: SceneRoad): void {
  const depth = camera.depth(road.points[0]!, road.points[1]!, 0);
  if (depth < -3 || depth > 150) return;
  const half = road.halfWidth[0]! - LINE_WIDTH;
  const width = (2 * half) / CHEQUERS;
  const at = (ahead: number, aside: number): Spot => {
    const [x, y] = road.beside(0, aside);
    return [x + road.tangent[0]! * ahead, y + road.tangent[1]! * ahead, 0];
  };
  for (const dark of [0, 1]) {
    c.beginPath();
    for (let row = 0; row < 2; row++) {
      for (let k = (row + dark) % 2; k < CHEQUERS; k += 2) {
        const left = -half + k * width;
        const near = row * CHEQUER_DEPTH;
        polygon(c, camera, [
          at(near, left),
          at(near + CHEQUER_DEPTH, left),
          at(near + CHEQUER_DEPTH, left + width),
          at(near, left + width),
        ]);
      }
    }
    c.fillStyle = dark === 1 ? "rgb(36,38,42)" : "rgb(240,240,238)";
    c.fill();
  }
}

const TRACE_REACH = 60;
/** Metres beside the picture up to which a line goes on, so that none ends within it. */
const TRACE_MARGIN = 4;

/** Where earlier attempts drove: one thin line each, all in one path. */
export function drawTraces({ c, camera, width }: Frame, laps: readonly Lap[]): void {
  const spread = width / 2 / camera.focal;
  c.beginPath();
  for (const lap of laps) {
    let down = false;
    for (let i = 0; i < lap.driven; i += 2) {
      const { x, y } = lap.poses[i]!;
      const depth = camera.depth(x, y, 0);
      const near =
        Math.abs(x - camera.x) < TRACE_REACH &&
        Math.abs(y - camera.y) < TRACE_REACH &&
        depth > 1 &&
        Math.abs(camera.aside(x, y)) < depth * spread + TRACE_MARGIN;
      if (near) {
        const at = camera.project(x, y, 0);
        if (down) c.lineTo(at[0], at[1]);
        else c.moveTo(at[0], at[1]);
      }
      down = near;
    }
  }
  c.strokeStyle = "rgba(214,221,226,.5)";
  c.lineWidth = 1.5;
  c.stroke();
}

export const textureStrength = (closeness: number): number => clamp((closeness - 0.4) / 0.4);
