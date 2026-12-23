/** A track laid into the scene, with everything that stands beside it. */

import type { Track } from "../sim/track.ts";
import { findBends, type Bend } from "../analysis/bends.ts";
import { boundsOf, toScene, type Bounds, type Placement } from "./placement.ts";
import type { Spot } from "./camera.ts";

export interface Post {
  readonly x: number;
  readonly y: number;
}

/** Kerb on the right (1), on the left (2) or on both sides (3) of a node. */
const RIGHT = 1;
const LEFT = 2;
const POST_EVERY = 7;
const POST_ASIDE = 1.15;
export const POST_HEIGHT = 1.25;
const POST_ROOM = 0.9;

export class SceneRoad {
  readonly nodes: number;
  readonly spacing: number;
  readonly length: number;
  /** Nodes as x0, y0, x1, y1, … in scene metres. */
  readonly points: Float64Array;
  /** Unit direction of travel at each node. */
  readonly tangent: Float64Array;
  readonly halfWidth: Float64Array;
  readonly bends: readonly Bend[];
  readonly kerbs: Uint8Array;
  readonly posts: readonly Post[];
  readonly bounds: Bounds;

  constructor(
    readonly track: Track,
    readonly placement: Placement,
  ) {
    const { nodes } = track;
    this.nodes = nodes;
    this.spacing = track.spacing;
    this.length = track.length;
    this.halfWidth = track.halfWidth;
    this.points = new Float64Array(2 * nodes);
    this.tangent = new Float64Array(2 * nodes);
    const turnOnly: Placement = { turn: placement.turn, x: 0, y: 0 };
    for (let i = 0; i < nodes; i++) {
      this.points.set(toScene(placement, track.points[2 * i]!, track.points[2 * i + 1]!), 2 * i);
      this.tangent.set(toScene(turnOnly, track.tangent[2 * i]!, track.tangent[2 * i + 1]!), 2 * i);
    }
    this.bounds = boundsOf(this.points);
    this.bends = findBends(track);
    this.kerbs = this.#layKerbs();
    this.posts = this.#placePosts();
  }

  /** A place on the ground, `aside` metres to the right of a node. */
  beside(node: number, aside: number): Spot {
    const i = 2 * node;
    return [
      this.points[i]! - this.tangent[i + 1]! * aside,
      this.points[i + 1]! + this.tangent[i]! * aside,
      0,
    ];
  }

  node(progress: number): number {
    const node = Math.floor(progress / this.spacing) % this.nodes;
    return node < 0 ? node + this.nodes : node;
  }

  /** Inside of a bend, and the outside of its exit, where a car runs wide. */
  #layKerbs(): Uint8Array {
    const kerbs = new Uint8Array(this.nodes);
    for (const { from, length, side } of this.bends) {
      const inside = side > 0 ? LEFT : RIGHT;
      for (let i = -2; i < length + 2; i++) {
        kerbs[(from + i + this.nodes) % this.nodes]! |= inside;
      }
      for (let i = 0; i < 9; i++) {
        kerbs[(from + length + i) % this.nodes]! |= inside === LEFT ? RIGHT : LEFT;
      }
    }
    return kerbs;
  }

  #placePosts(): Post[] {
    const posts: Post[] = [];
    for (let node = 0; node < this.nodes - 3; node += POST_EVERY) {
      for (const side of [-1, 1]) {
        const [x, y] = this.beside(node, side * (this.halfWidth[node]! + POST_ASIDE));
        if (this.#isFree(x, y)) posts.push({ x, y });
      }
    }
    return posts;
  }

  /** Far enough from every part of the road, so that no post stands on another stretch. */
  #isFree(x: number, y: number): boolean {
    for (let i = 0; i < this.nodes; i += 2) {
      const distance = Math.hypot(this.points[2 * i]! - x, this.points[2 * i + 1]! - y);
      if (distance < this.halfWidth[i]! + POST_ROOM) return false;
    }
    return true;
  }
}

export const hasKerb = (road: SceneRoad, node: number, side: 1 | -1): boolean =>
  (road.kerbs[node]! & (side > 0 ? RIGHT : LEFT)) !== 0;
