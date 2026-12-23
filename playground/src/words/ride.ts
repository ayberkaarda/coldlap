/** What the page says about a lap of the newest policy, and about a stroke. */

import type { Bend } from "../analysis/bends.ts";
import type { Messages } from "../messages/index.ts";
import type { Recording } from "../replay/recording.ts";
import { valueAt } from "../replay/recording.ts";
import type { Reason } from "../sim/track.ts";
import { fill, type Words } from "./format.ts";

export type RoadKind = "example" | "drawn" | "shared";

export interface Headline {
  readonly title: string;
  readonly text: string;
}

const REASONS: Readonly<Record<Reason, keyof Messages>> = {
  too_short: "reasonShort",
  too_long: "reasonLong",
  open: "reasonOpen",
  too_tight: "reasonTight",
  touches_itself: "reasonTouches",
  bad_width: "reasonWidth",
  not_finite: "reasonNumbers",
};

export const reasonText = ({ text }: Words, reason: Reason): string => text[REASONS[reason]];

const TITLES: Readonly<Record<RoadKind, keyof Messages>> = {
  example: "exampleTitle",
  drawn: "drawnTitle",
  shared: "sharedTitle",
};

/** Metres along the road where the recording ends. */
export const reached = (recording: Recording): number =>
  Math.max(0, valueAt(recording, recording.moments - 1, "progress"));

/** Less than this is standing still. */
const MOVED = 2;

/** Why a lap was not finished, as one sentence. */
export function stoppedText({ text, number }: Words, recording: Recording): string {
  const metre = reached(recording);
  if (recording.ending === "out_of_time") {
    return metre < MOVED ? text.stoodStill : fill(text.outOfTime, { metre: number(metre) });
  }
  return fill(text.attemptLeft, { metre: number(metre) });
}

/** The bend that a metre lies in or just behind. */
export function bendNear(bends: readonly Bend[], metre: number, spacing: number): Bend | null {
  const before = 8;
  const after = 12;
  const found = bends.find((bend) => {
    const from = bend.from * spacing;
    return metre >= from - before && metre <= from + bend.length * spacing + after;
  });
  return found ?? null;
}

export function rideHeadline(
  words: Words,
  kind: RoadKind,
  lap: Recording | null,
  isOver: boolean,
  bend: Bend | null,
): Headline {
  const { text, number } = words;
  const title = text[TITLES[kind]];
  if (lap === null || !isOver) {
    return { title, text: kind === "example" ? text.exampleText : text.firstSight };
  }
  if (lap.ending === "finished") {
    return { title, text: fill(text.finishedText, { time: number(lap.time, 1) }) };
  }
  if (lap.ending === "out_of_time") {
    return { title: text.unfinishedTitle, text: stoppedText(words, lap) };
  }
  const metre = number(reached(lap));
  return {
    title: text.leftTitle,
    text:
      bend === null
        ? fill(text.leftOnStraight, { metre })
        : fill(text.leftInBend, { metre, radius: number(bend.radius, 1) }),
  };
}

/** The line about the blue car. */
export function referenceLine(
  { text, number }: Words,
  lap: Recording | null,
  reference: Recording | null,
  isOver: boolean,
): string {
  if (reference === null) return text.noReference;
  const time = number(reference.time, 1);
  if (lap?.ending !== "finished" || !isOver) return fill(text.reference, { time });
  const share = Math.round((lap.time / reference.time - 1) * 100);
  if (share === 0) return fill(text.referenceEqual, { time });
  const message = share > 0 ? text.referenceSlower : text.referenceFaster;
  return fill(message, { time, share: number(Math.abs(share)) });
}
