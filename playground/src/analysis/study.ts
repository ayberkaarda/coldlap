/** A lap taken apart into bends: where it is slow, and where it loses time to the reference. */

import type { Recording } from "../replay/recording.ts";
import { findBends, type Bend } from "./bends.ts";
import type { Track } from "../sim/track.ts";
import { byMetre, type LapByMetre } from "./by-metre.ts";

const KMH = 3.6;

export interface Comparison {
  /** Seconds lost to the reference in this section. Negative if time was won. */
  readonly loss: number;
  readonly slowest: number;
  readonly fastest: number;
  readonly mean: number;
  /** Mean pedal between the middle of the bend and the end of the section. */
  readonly exitPedal: number;
  readonly brakesAt: number | null;
}

/** From halfway after the last bend to halfway before the next one. Speeds are in km/h. */
export interface Section {
  /** 0 for the first bend after the start. */
  readonly index: number;
  readonly from: number;
  readonly to: number;
  readonly middle: number;
  readonly bendFrom: number;
  readonly bendTo: number;
  readonly radius: number;
  /** Slowest metre of the section. */
  readonly slowestAt: number;
  readonly own: Omit<Comparison, "loss">;
  /** Highest part of the grip near the bend, 0 to 1. */
  readonly grip: number;
  readonly reference: Comparison | null;
}

export interface Study {
  readonly own: LapByMetre;
  readonly reference: LapByMetre | null;
  /** Seconds behind the reference at every metre that both laps reached. */
  readonly behind: readonly number[] | null;
  readonly sections: readonly Section[];
  /** The sections worth a sign: most time lost, or without a reference the slowest. */
  readonly worst: readonly Section[];
  readonly finished: boolean;
  /** Seconds between the two laps, if both were finished. */
  readonly total: number | null;
  /** Last metre of the lap. */
  readonly end: number;
  readonly length: number;
}

/** A smaller loss is not worth a sign. */
const SMALLEST_LOSS = 0.02;
const BRAKING = -0.12;

function sectionFacts(lap: LapByMetre, from: number, to: number, middle: number) {
  const last = lap.speed.length - 1;
  const end = Math.min(to, last);
  const near = lap.speed.slice(
    Math.min(Math.max(from, middle - 10), Math.max(0, last - 2)),
    Math.min(end, middle + 10) + 1,
  );
  const whole = lap.speed.slice(from, end + 1);
  const exit = lap.pedal.slice(middle, end + 1);
  const seconds = (lap.time[end] ?? 0) - (lap.time[from] ?? 0);
  const brakes = lap.pedal.findIndex(
    (pedal, metre) => metre >= from && metre <= Math.min(end, middle + 6) && pedal < BRAKING,
  );
  return {
    slowest: Math.min(...near) * KMH,
    fastest: Math.max(...whole) * KMH,
    mean: seconds > 0 ? ((end - from) / seconds) * KMH : 0,
    exitPedal: exit.length > 0 ? exit.reduce((sum, value) => sum + value, 0) / exit.length : 0,
    brakesAt: brakes < 0 ? null : brakes,
  };
}

/** Bends in the order in which the lap meets them. One that lies across the start comes first. */
function inOrder(bends: readonly Bend[], spacing: number, length: number) {
  return bends.map((bend) => {
    const middle = bend.middle * spacing;
    const from = bend.from * spacing;
    const stop = from + bend.length * spacing;
    const overStart = from > middle;
    return {
      bend,
      middle: Math.round(middle),
      start: overStart ? 0 : from,
      stop: overStart ? stop - length : stop,
    };
  });
}

export function study(
  track: Track,
  recording: Recording,
  referenceRecording: Recording | null,
  count: number,
): Study {
  const own = byMetre(recording, track.length);
  const reference = referenceRecording === null ? null : byMetre(referenceRecording, track.length);
  const end = own.speed.length - 1;
  const behind =
    reference === null
      ? null
      : own.time.slice(0, reference.time.length).map((time, i) => time - (reference.time[i] ?? time));

  const bends = inOrder(findBends(track), track.spacing, track.length);
  const sections: Section[] = [];
  bends.forEach(({ bend, middle, start, stop }, index) => {
    const previous = bends[index - 1];
    const next = bends[index + 1];
    const from = previous === undefined ? 0 : Math.round((previous.middle + middle) / 2);
    const to = Math.min(end, next === undefined ? Math.floor(track.length) : Math.round((middle + next.middle) / 2));
    // The lap ended before this bend.
    if (from >= end - 3) return;
    // The start from standstill says nothing about the first bend.
    const search = index === 0 ? Math.min(to, middle) : from;
    let slowestAt = search;
    for (let metre = search; metre <= to; metre++) {
      if ((own.speed[metre] ?? Infinity) < (own.speed[slowestAt] ?? Infinity)) slowestAt = metre;
    }
    const compared = index === 0 ? Math.min(25, middle) : from;
    const at = (metre: number) => behind?.[Math.min(metre, behind.length - 1)] ?? 0;
    sections.push({
      index,
      from,
      to,
      middle,
      bendFrom: start,
      bendTo: Math.min(track.length, stop),
      radius: bend.radius,
      slowestAt,
      own: sectionFacts(own, compared, to, middle),
      grip: Math.max(0, ...own.grip.slice(Math.max(compared, middle - 10), Math.min(to, middle + 10) + 1)),
      reference:
        reference === null
          ? null
          : { ...sectionFacts(reference, compared, to, middle), loss: at(to) - at(from) },
    });
  });

  const lossOf = (section: Section) => section.reference?.loss ?? 0;
  const worst =
    reference === null
      ? sections
          .filter((section) => section.index > 0 || section.middle > 30)
          .sort((a, b) => a.own.slowest - b.own.slowest)
      : sections.filter((section) => lossOf(section) >= SMALLEST_LOSS).sort((a, b) => lossOf(b) - lossOf(a));
  const finished = recording.ending === "finished";
  return {
    own,
    reference,
    behind,
    sections,
    worst: worst.slice(0, count),
    finished,
    total:
      finished && referenceRecording !== null ? recording.time - referenceRecording.time : null,
    end,
    length: track.length,
  };
}

/** The section that a metre lies in, or null on a track without bends. */
export function sectionAt({ sections }: Study, metre: number): Section | null {
  return (
    sections.find((section) => metre >= section.from && metre < section.to) ?? sections.at(-1) ?? null
  );
}

/** The metre of a section that a sign points at: where most time is lost, or the slowest one. */
export function placeOf({ behind }: Study, section: Section): number {
  if (behind === null) return section.slowestAt;
  let steepest = -Infinity;
  let place = section.middle;
  for (let metre = section.from; metre + 10 <= Math.min(section.to, behind.length - 1); metre++) {
    const lost = (behind[metre + 10] ?? 0) - (behind[metre] ?? 0);
    if (lost > steepest) {
      steepest = lost;
      place = metre + 5;
    }
  }
  return place;
}
