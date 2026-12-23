/** Which road is open, and the laps of the policies on it. The page only shows this state. */

import type { Recording } from "../replay/recording.ts";
import { decodeTrack, encodeTrack, rounded } from "../replay/share.ts";
import { marksOf, repairStroke } from "../draw/stroke.ts";
import type { Mark } from "../scene/map-ink.ts";
import type { Placement } from "../scene/placement.ts";
import type { Reason, Track } from "../sim/track.ts";
import type { Site } from "../site/site.ts";
import type { RoadKind } from "../words/ride.ts";

export interface Road {
  /** Grows with every road that is opened. */
  readonly id: number;
  readonly kind: RoadKind;
  /** Number of the example, from 0. */
  readonly example: number | null;
  readonly track: Track;
  readonly reference: Recording | null;
  /** The drawn line in scene metres. */
  readonly stroke: Float64Array | null;
  /** Where a drawn road lies on the map. The others are centred by the page. */
  readonly placement: Placement | null;
}

export interface PlaygroundState {
  readonly site: Site | null;
  readonly road: Road | null;
  /** The lap of the newest policy. */
  readonly lap: Recording | null;
  /** One lap for each stage of the training, as far as they have been driven. */
  readonly attempts: readonly (Recording | null)[];
  readonly failed: boolean;
  readonly badLink: boolean;
}

export interface Refusal {
  readonly reason: Reason;
  readonly marks: readonly Mark[];
}

/** Everything that the playground needs from outside. Tests pass their own. */
export interface Sources {
  site(): Promise<Site>;
  example(file: string): Promise<{ track: Track; recording: Recording }>;
  drive(policy: string, track: Track): Promise<Recording>;
  /** Shows the text after `#` in the address, or removes it. */
  setAddress(hash: string): void;
}

const CENTIMETRES = 100;

export class Playground {
  #state: PlaygroundState = {
    site: null,
    road: null,
    lap: null,
    attempts: [],
    failed: false,
    badLink: false,
  };
  #opened = 0;
  readonly #listeners = new Set<() => void>();

  constructor(private readonly sources: Sources) {}

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  readonly state = (): PlaygroundState => this.#state;

  #set(change: Partial<PlaygroundState>): void {
    this.#state = { ...this.#state, ...change };
    for (const listener of this.#listeners) listener();
  }

  /** Opens the road in the address, or the first example. */
  async start(hash: string): Promise<void> {
    try {
      const site = await this.sources.site();
      this.#set({ site, attempts: site.stages.map(() => null), failed: false });
    } catch {
      this.#set({ failed: true });
      return;
    }
    if (hash === "" || !this.openShared(hash)) await this.openExample(0);
  }

  /** Goes on after a download failed. */
  async retry(hash: string): Promise<void> {
    if (this.#state.road === null) {
      await this.start(hash);
      return;
    }
    this.#set({ failed: false });
    await this.#driveNewest();
  }

  async openExample(number: number): Promise<void> {
    const file = this.#state.site?.examples[number];
    if (file === undefined) return;
    const id = ++this.#opened;
    try {
      const { track, recording } = await this.sources.example(file);
      if (id !== this.#opened) return;
      this.sources.setAddress("");
      this.#open({
        id,
        kind: "example",
        example: number,
        track,
        reference: recording.ending === "finished" ? recording : null,
        stroke: null,
        placement: null,
      });
    } catch {
      this.#set({ failed: true });
    }
  }

  /** Opens the track of a link. False if the link holds none. */
  openShared(hash: string): boolean {
    const track = decodeTrack(hash);
    if (track === null) {
      this.#set({ badLink: true });
      return false;
    }
    this.#set({ badLink: false });
    this.#open({
      id: ++this.#opened,
      kind: "shared",
      example: null,
      track,
      reference: null,
      stroke: null,
      placement: null,
    });
    return true;
  }

  /** Makes a road out of a stroke in scene metres. The open road stays if that is impossible. */
  submit(stroke: Float64Array): Refusal | null {
    const result = repairStroke(stroke);
    if (result.track === null) {
      return { reason: result.problem.reason, marks: marksOf(stroke, result) };
    }
    // The car drives exactly what a link can hold, so the link gives the same lap.
    const track = rounded(result.track);
    const [x = 0, y = 0] = result.track.points;
    const toCentimetres = (value: number) => Math.round(value * CENTIMETRES) / CENTIMETRES;
    this.sources.setAddress(encodeTrack(track));
    this.#set({ badLink: false });
    this.#open({
      id: ++this.#opened,
      kind: "drawn",
      example: null,
      track,
      reference: null,
      stroke,
      placement: { turn: 0, x: toCentimetres(x), y: -toCentimetres(y) },
    });
    return null;
  }

  #open(road: Road): void {
    const attempts = this.#state.attempts.map(() => null);
    this.#set({ road, lap: null, attempts, failed: false });
    void this.#driveNewest();
  }

  async #driveNewest(): Promise<void> {
    const { site, road } = this.#state;
    const newest = site?.stages.at(-1);
    if (road === null || newest === undefined) return;
    try {
      const lap = await this.sources.drive(newest.file, road.track);
      if (road.id === this.#opened) this.#set({ lap });
    } catch {
      if (road.id === this.#opened) this.#set({ failed: true });
    }
  }

  /** Lets every stage of the training drive the open road, one after the other. */
  async driveAttempts(): Promise<void> {
    const { site, road } = this.#state;
    if (site === null || road === null) return;
    for (const [i, stage] of site.stages.entries()) {
      if (this.#state.attempts[i] !== null) continue;
      try {
        const lap = await this.sources.drive(stage.file, road.track);
        if (road.id !== this.#opened) return;
        this.#set({ attempts: this.#state.attempts.map((old, k) => (k === i ? lap : old)) });
      } catch {
        if (road.id === this.#opened) this.#set({ failed: true });
        return;
      }
    }
  }
}
