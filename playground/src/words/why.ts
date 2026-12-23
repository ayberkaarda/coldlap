/** What the page says about where a lap is slow. Every sentence follows from the measured laps. */

import type { Section, Study } from "../analysis/study.ts";
import type { Recording } from "../replay/recording.ts";
import { fill, type Words } from "./format.ts";
import { reached, stoppedText, type Headline } from "./ride.ts";

/** km/h that count as a difference: less can be seen neither on the wall nor in the curves. */
const SLOWER_IN_BEND = 2;
const SLOWER_ON_STRAIGHT = 3;

const counted = ({ text }: Words, count: number): string =>
  [text.one, text.two, text.three, text.four][count - 1] ?? String(count);

export const bendName = ({ text }: Words, section: Section): string =>
  fill(text.bend, { number: String(section.index + 1) });

function whyTitle(words: Words, { worst, total, finished }: Study, lap: Recording): string {
  const { text, number } = words;
  if (lap.ending === "left_road") {
    return fill(text.whyLeft, { metre: number(reached(lap)) });
  }
  if (!finished) return text.unfinishedTitle;
  const [first] = worst;
  if (total === null) {
    if (first === undefined) return text.whyNoBends;
    return fill(text.whySlowest, { number: String(first.index + 1) });
  }
  if (total < 0) return text.whyFaster;
  if (first === undefined) return text.whyEven;
  return fill(text.whyMost, { number: String(first.index + 1) });
}

/** Where the speed is missing: in the bends, between them, in both or nowhere. */
function patternText({ text }: Words, sections: readonly Section[]): string {
  const share = (isSlower: (own: Section["own"], reference: Section["own"]) => boolean) => {
    const slower = sections.filter(
      ({ own, reference }) => reference !== null && isSlower(own, reference),
    );
    return slower.length / Math.max(1, sections.length);
  };
  const bends = share((own, reference) => reference.slowest - own.slowest >= SLOWER_IN_BEND);
  const straights = share((own, reference) => reference.fastest - own.fastest >= SLOWER_ON_STRAIGHT);
  if (bends >= 0.5) return straights >= 0.5 ? text.whyBoth : text.whyBends;
  return straights >= 0.5 ? text.whyStraights : text.whySmall;
}

function signsText(words: Words, study: Study, count: number): string | null {
  const { total } = study;
  const worst = study.worst.slice(0, count);
  const { text, number } = words;
  if (worst.length === 0) return null;
  if (total === null) {
    if (worst.length === 1) return text.whySlowSign;
    return fill(text.whySlowSigns, { count: counted(words, worst.length) });
  }
  const lost = worst.reduce((sum, section) => sum + (section.reference?.loss ?? 0), 0);
  const share = total > 0 ? Math.round((lost / total) * 100) : Infinity;
  // Time won elsewhere can make the marked losses larger than the whole gap.
  if (share > 100) return fill(text.whySum, { time: number(lost, 2) });
  if (worst.length === 1) return fill(text.whyShareOne, { share: number(share) });
  return fill(text.whyShare, { count: counted(words, worst.length), share: number(share) });
}

/** `signCount` is the number of signs that the text explains. With 0 it says nothing about them. */
export function whyHeadline(
  words: Words,
  study: Study,
  lap: Recording,
  signCount = study.worst.length,
): Headline {
  const { text, number } = words;
  const signs = signsText(words, study, signCount);
  const sentences: (string | null)[] = [];
  if (lap.ending === "out_of_time") sentences.push(stoppedText(words, lap));
  if (study.reference === null) {
    sentences.push(text.whyNoReference, signs);
  } else if (study.total === null) {
    const gap = study.behind?.at(-1) ?? 0;
    const message = gap >= 0 ? text.whyBehind : text.whyAhead;
    sentences.push(fill(message, { time: number(Math.abs(gap), 2) }));
  } else {
    sentences.push(patternText(words, study.sections), signs);
  }
  return {
    title: whyTitle(words, study, lap),
    text: sentences.filter((sentence) => sentence !== null).join(" "),
  };
}

/** The large figure of the view and what it means. */
export function whyFigure({ text, number, signed }: Words, study: Study, lap: Recording) {
  if (study.total !== null) return { value: signed(study.total, 1), label: text.lapGap };
  const labels = {
    finished: text.lapTime,
    left_road: text.timeOnRoad,
    out_of_time: text.timeUsed,
  } as const;
  return { value: number(lap.time, 1), label: labels[lap.ending] };
}

/** At most two plain facts about a section, in the order in which they happen. */
export function sectionFacts({ text, number }: Words, section: Section): string[] {
  const { own, reference } = section;
  if (reference === null) {
    return [
      fill(text.factRadius, { radius: number(section.radius, 1), speed: number(own.slowest) }),
      fill(text.factGrip, { share: number(section.grip * 100) }),
    ];
  }
  const facts: { weight: number; sentence: string }[] = [];
  const add = (weight: number, message: string, values: Record<string, number>) => {
    const shown = Object.fromEntries(
      Object.entries(values).map(([name, value]) => [name, number(value)]),
    );
    facts.push({ weight, sentence: fill(message, shown) });
  };

  const faster = Math.round(reference.fastest) - Math.round(own.fastest);
  if (faster >= SLOWER_ON_STRAIGHT) {
    add(faster / 5, text.factTop, { own: own.fastest, reference: reference.fastest });
  }
  if (own.brakesAt !== null && reference.brakesAt === null) {
    add(0.9, text.factBrakesAlone, {});
  } else if (own.brakesAt !== null && reference.brakesAt !== null) {
    const earlier = reference.brakesAt - own.brakesAt;
    if (earlier >= 3) add(earlier / 6, text.factBrakesEarly, { metres: earlier });
    if (earlier <= -3) add(-earlier / 25, text.factBrakesLate, { metres: -earlier });
  }
  const inBend = Math.round(reference.slowest) - Math.round(own.slowest);
  if (inBend >= SLOWER_IN_BEND) {
    add(inBend / 4, text.factSlowBend, { own: own.slowest, reference: reference.slowest });
  } else if (inBend <= -SLOWER_IN_BEND) {
    add(-inBend / 20, text.factFastBend, { gap: -inBend });
  }
  const throttle = Math.round(reference.exitPedal * 100) - Math.round(own.exitPedal * 100);
  if (throttle >= 6 && own.exitPedal >= 0) {
    add(throttle / 9, text.factThrottle, {
      own: own.exitPedal * 100,
      reference: reference.exitPedal * 100,
    });
  }
  if (facts.length < 2) add(0.1, text.factMean, { own: own.mean, reference: reference.mean });

  const kept = facts.toSorted((a, b) => b.weight - a.weight).slice(0, 2);
  return facts.filter((fact) => kept.includes(fact)).map(({ sentence }) => sentence);
}
