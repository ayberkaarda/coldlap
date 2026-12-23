/** What the visitor is doing in the ride view: watching the car, or making a road on the map. */

import { loopThrough, type Point } from "../draw/control-points.ts";
import { flipped, marksOf, repairStroke } from "../draw/stroke.ts";
import type { MapInk } from "../scene/map-ink.ts";
import type { SceneRoad } from "../scene/road.ts";
import type { Repair } from "../sim/drawing.ts";
import type { Refusal, Road } from "../state/playground.ts";
import type { Words } from "../words/format.ts";
import { reasonText, type Headline } from "../words/ride.ts";

export type Mode =
  | { readonly name: "drive" }
  | { readonly name: "map" }
  | { readonly name: "drawing"; readonly stroke: Float64Array }
  | { readonly name: "refused"; readonly stroke: Float64Array; readonly refusal: Refusal }
  | {
      readonly name: "points";
      readonly points: readonly Point[];
      /** The curve through the points, and the road that it would become. */
      readonly stroke: Float64Array;
      readonly repair: Repair;
    };

export function pointsMode(points: readonly Point[]): Mode {
  const stroke = loopThrough(points);
  return { name: "points", points, stroke, repair: repairStroke(stroke) };
}

export function mapHeadline(words: Words, mode: Exclude<Mode, { name: "drive" }>): Headline {
  const { text } = words;
  switch (mode.name) {
    case "map":
      return { title: text.mapTitle, text: text.mapText };
    case "drawing":
      return { title: text.drawingTitle, text: text.drawingText };
    case "refused":
      return { title: text.refusedTitle, text: reasonText(words, mode.refusal.reason) };
    case "points": {
      const { problem } = mode.repair;
      return {
        title: text.pointsTitle,
        text: problem === null ? text.pointsText : reasonText(words, problem.reason),
      };
    }
  }
}

/** A drawn road together with its line, or nothing for the other roads. */
export function inkOfRoad({ stroke }: Road, { points }: SceneRoad): MapInk | null {
  return stroke && { kind: "repaired", stroke, road: points };
}

export function inkOf(mode: Exclude<Mode, { name: "drive" } | { name: "map" }>): MapInk {
  switch (mode.name) {
    case "drawing":
      return { kind: "stroke", stroke: mode.stroke };
    case "refused":
      return { kind: "refused", stroke: mode.stroke, marks: mode.refusal.marks };
    case "points": {
      const { stroke, repair } = mode;
      const road = repair.track && flipped(repair.track.points);
      return { kind: "points", stroke, road, marks: marksOf(stroke, repair) };
    }
  }
}
