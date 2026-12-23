/** What the page says while the visitor drives. */

import type { Recording } from "../replay/recording.ts";
import { fill, type Words } from "./format.ts";
import { reached, type Headline } from "./ride.ts";

export type RaceState =
  | { readonly phase: "ready" | "driving" }
  | { readonly phase: "left"; readonly metre: number }
  | { readonly phase: "finished"; readonly time: number };

export function raceHeadline(
  { text, number }: Words,
  state: RaceState,
  rival: Recording,
  touch: boolean,
): Headline {
  switch (state.phase) {
    case "ready":
      return { title: text.raceReadyTitle, text: text.raceReadyText };
    case "driving":
      return { title: text.raceTitle, text: touch ? text.raceTouch : text.raceKeys };
    case "left":
      return {
        title: text.raceLeftTitle,
        text: fill(text.raceLeftText, { metre: number(state.metre) }),
      };
    case "finished": {
      const own = number(state.time, 1);
      const result = (message: string) => ({
        title: text.raceFinishedTitle,
        text: fill(message, {
          own,
          rival: number(rival.time, 1),
          gap: number(Math.abs(state.time - rival.time), 1),
        }),
      });
      if (rival.ending !== "finished") return result(text.raceAlone);
      if (own === number(rival.time, 1)) return result(text.raceEven);
      return result(state.time < rival.time ? text.raceWon : text.raceLost);
    }
  }
}

export function rivalLine({ text, number }: Words, rival: Recording): string {
  if (rival.ending === "finished") {
    return fill(text.rivalTime, { time: number(rival.time, 1) });
  }
  if (rival.ending === "out_of_time") return text.rivalUnfinished;
  return fill(text.rivalLeaves, { metre: number(reached(rival)) });
}
