/** What the page says about the stages of the training. */

import type { Recording } from "../replay/recording.ts";
import { DECISION_TIME } from "../sim/car.ts";
import type { Stage } from "../site/site.ts";
import { fill, type Words } from "./format.ts";
import { reached, stoppedText, type Headline } from "./ride.ts";

/** How long a policy had been driving when it was stored. All cars of the training together. */
export function experience({ text, number }: Words, decisions: number): string {
  if (decisions === 0) return text.untrained;
  const minutes = (decisions * DECISION_TIME) / 60;
  if (minutes < 90) return fill(text.minutes, { time: number(Math.max(1, minutes)) });
  const hours = minutes / 60;
  return fill(text.hours, { time: number(hours, hours < 10 ? 1 : 0) });
}

export function attemptTitle(words: Words, decisions: number): string {
  if (decisions === 0) return words.text.untrainedTitle;
  return fill(words.text.trainedTitle, { time: experience(words, decisions) });
}

/** The end of the lane of an attempt: its time, or the metre that it reached. */
export function attemptResult({ text, number }: Words, lap: Recording): string {
  return lap.ending === "finished"
    ? fill(text.seconds, { time: number(lap.time, 1) })
    : fill(text.metresDriven, { metre: number(reached(lap)) });
}

function unseenText({ text, number }: Words, { finished }: Stage, tracks: number): string {
  const values = { tracks: number(tracks), finished: number(finished) };
  if (finished === 0) return fill(text.unseenNone, values);
  return fill(finished >= tracks ? text.unseenAll : text.unseenSome, values);
}

/** `earlier` are the laps of the stages before this one. */
export function attemptHeadline(
  words: Words,
  stage: Stage,
  tracks: number,
  lap: Recording | null,
  earlier: readonly (Recording | null)[],
): Headline {
  const { text, number } = words;
  const title = attemptTitle(words, stage.decisions);
  if (lap === null) return { title, text: text.attemptWaiting };
  const sentences: string[] = [];
  if (lap.ending === "finished") {
    sentences.push(fill(text.attemptFinished, { time: number(lap.time, 1) }));
  } else {
    sentences.push(stoppedText(words, lap));
    if (earlier.some((other) => other?.ending === "finished")) sentences.push(text.couldBefore);
  }
  sentences.push(unseenText(words, stage, tracks));
  return { title, text: sentences.join(" ") };
}
