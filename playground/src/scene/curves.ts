/** Curves over the metres of the lap, all on one axis. */

import type { Section, Study } from "../analysis/study.ts";
import { fill, type Words } from "../words/format.ts";
import { clamp } from "./maths.ts";
import type { Painter } from "./painter.ts";
import { CAR, FONT, INK, MISSING, REFERENCE } from "./palette.ts";

export interface CurvesLayout {
  readonly width: number;
  readonly height: number;
  /** The lap goes from `left` to `right`. */
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly compact: boolean;
}

interface Row {
  readonly name: string;
  readonly unit: string;
  readonly own: readonly number[];
  readonly reference: readonly number[] | null;
  readonly low: number;
  readonly high: number;
  readonly ticks: readonly { readonly at: number; readonly label: string }[];
  readonly height: number;
  /** Free space below the curve, part of `height`. */
  readonly gap: number;
  readonly format: (value: number) => string;
  /** Fills the part where the reference is higher, or everything down to zero. */
  readonly filled: "missing" | "area" | null;
  readonly large?: boolean;
}

const RULE = "#cfd6d8";
const ZERO_RULE = "#9aa5aa";
const BEND = "#e6eaea";
const CHOSEN = "#ffeaa8";
const KMH = 3.6;
const AXIS = 24;
const FIGURE_STEP = 62;

/** The upper end of a speed axis, so that both laps fit. */
const speedTop = (fastest: number) => Math.max(60, Math.ceil(fastest / 20) * 20);

function speedRow(study: Study, { text, number }: Words, compact: boolean): Row {
  const own = study.own.speed.map((speed) => speed * KMH);
  const reference = study.reference?.speed.map((speed) => speed * KMH) ?? null;
  const high = speedTop(Math.max(...own, ...(reference ?? [])));
  return {
    name: compact ? `${text.chartSpeed}, ${text.speedUnit}` : text.chartSpeed,
    unit: text.speedUnit,
    own,
    reference,
    low: 0,
    high,
    ticks: [0, high / 2, high].map((at) => ({ at, label: number(at) })),
    height: compact ? (reference === null ? 100 : 66) : reference === null ? 132 : 108,
    gap: compact ? 20 : 14,
    format: (value) => number(value),
    filled: "missing",
    large: true,
  };
}

function gapRow(behind: readonly number[], { text, number, signed }: Words, compact: boolean): Row {
  const high = Math.max(0.5, Math.ceil(Math.max(...behind) * 2) / 2);
  const lowest = Math.min(...behind);
  const low = lowest < -0.1 ? Math.floor(lowest * 2) / 2 : 0;
  const ticks = low < 0 ? [low, 0, high] : [0, high];
  return {
    name: compact ? `${text.chartGap}, ${text.timeUnit}` : text.chartGap,
    unit: text.timeUnit,
    own: behind,
    reference: null,
    low,
    high,
    ticks: ticks.map((at) => ({ at, label: number(at, Number.isInteger(at) ? 0 : 1) })),
    height: compact ? 34 : 58,
    gap: compact ? 4 : 16,
    format: (value) => signed(value, 2),
    filled: "area",
  };
}

function shareRows(study: Study, { text, number }: Words): Row[] {
  const percent = (values: readonly number[]) => values.map((value) => value * 100);
  const alone = study.reference === null;
  return [
    {
      name: text.chartPedal,
      unit: "%",
      own: percent(study.own.pedal),
      reference: study.reference === null ? null : percent(study.reference.pedal),
      low: -100,
      high: 100,
      ticks: [
        { at: -100, label: text.brake },
        { at: 0, label: "" },
        { at: 100, label: text.throttle },
      ],
      height: alone ? 78 : 58,
      gap: 20,
      format: (value) => number(value),
      filled: null,
    },
    {
      name: text.chartGrip,
      unit: text.chartGripUnit,
      own: percent(study.own.grip),
      reference: study.reference === null ? null : percent(study.reference.grip),
      low: 0,
      high: 100,
      ticks: [0, 100].map((at) => ({ at, label: number(at) })),
      height: alone ? 60 : 46,
      gap: 6,
      format: (value) => number(value),
      filled: null,
    },
  ];
}

export class CurvesPainter implements Painter {
  readonly sharpest = 2;
  readonly adapts = false;
  metre = 0;
  section: Section | null = null;
  readonly #rows: readonly Row[];
  #size = "";

  constructor(
    readonly study: Study,
    readonly words: Words,
    readonly layout: CurvesLayout,
  ) {
    const { compact } = layout;
    const { behind } = study;
    this.#rows = [
      speedRow(study, words, compact),
      ...(behind === null ? [] : [gapRow(behind, words, compact)]),
      ...(compact ? [] : shareRows(study, words)),
    ];
  }

  resize(width: number, height: number, density: number): void {
    this.#size = [width, height, density].join();
  }

  update(): void {
    // Nothing moves by itself.
  }

  signature(): string {
    return [this.metre, this.section?.index, this.#size, document.fonts.status].join();
  }

  #x(metre: number): number {
    const { left, right } = this.layout;
    return left + (metre / this.study.length) * (right - left);
  }

  metreAt(x: number): number | null {
    const { left, right } = this.layout;
    if (x < left - 14 || x > right + 14) return null;
    return clamp(((x - left) / (right - left)) * this.study.length, 0, this.study.end);
  }

  paint(c: CanvasRenderingContext2D): void {
    const { width, height } = this.layout;
    c.clearRect(0, 0, width, height);
    c.lineJoin = "round";
    c.lineCap = "butt";
    this.#paintBends(c);
    const metre = clamp(Math.round(this.metre), 0, this.study.end);
    let top = this.layout.top;
    for (const row of this.#rows) {
      this.#paintRow(c, row, top);
      top += row.height;
    }
    const x = this.#x(metre);
    c.strokeStyle = INK;
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(x, this.layout.top - 4);
    c.lineTo(x, height - AXIS);
    c.stroke();
    top = this.layout.top;
    for (const row of this.#rows) {
      this.#paintValues(c, row, top, metre);
      top += row.height;
    }
    this.#paintAxis(c);
  }

  #text(
    c: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    font: string,
    align: CanvasTextAlign = "left",
    colour = INK,
  ): void {
    c.font = `${font} ${FONT}`;
    c.textAlign = align;
    c.textBaseline = "middle";
    c.fillStyle = colour;
    c.fillText(text, x, y);
  }

  /** Bends as grey bands, the chosen section in yellow, and as many names as fit. */
  #paintBends(c: CanvasRenderingContext2D): void {
    const { top, height, compact } = this.layout;
    const { sections, worst } = this.study;
    const chosen = this.section?.index;
    for (const section of sections) {
      const isChosen = section.index === chosen;
      const from = this.#x(isChosen ? section.from : section.bendFrom);
      const to = this.#x(isChosen ? section.to : section.bendTo);
      c.fillStyle = isChosen ? CHOSEN : BEND;
      c.fillRect(from, top - 4, Math.max(3, to - from), height - AXIS - top + 4);
    }
    const rank = (section: Section) =>
      section.index === chosen ? 0 : worst.includes(section) ? 1 : 2;
    const taken: number[] = [];
    for (const section of sections.toSorted((a, b) => rank(a) - rank(b) || a.index - b.index)) {
      const x = this.#x(section.middle);
      if (taken.some((other) => Math.abs(other - x) < (compact ? 24 : 30))) continue;
      taken.push(x);
      const font = `${section.index === chosen ? "700" : "500"} ${compact ? "13px" : "14px"}`;
      const name = fill(this.words.text.bendShort, { number: String(section.index + 1) });
      this.#text(c, name, x, compact ? 7 : top - 14, font, "center");
    }
  }

  #paintRow(c: CanvasRenderingContext2D, row: Row, top: number): void {
    const { left, right, compact } = this.layout;
    const height = row.height - row.gap;
    const y = (value: number) =>
      top + height - ((value - row.low) / (row.high - row.low)) * height;
    c.lineWidth = 1;
    for (const { at, label } of row.ticks) {
      const line = Math.round(y(at)) + 0.5;
      c.strokeStyle = at === 0 && row.low < 0 ? ZERO_RULE : RULE;
      c.beginPath();
      c.moveTo(left, line);
      c.lineTo(right, line);
      c.stroke();
      const isCrowded = at < 0 && at === row.low && y(at) - y(0) < 15;
      if (!compact && !isCrowded) this.#text(c, label, left - 10, line, "500 13px", "right");
    }
    if (compact) {
      this.#text(c, row.name, left, top - 10, "600 14px");
    } else {
      this.#text(c, row.name, 40, top + height / 2 - 9, "700 16px");
      this.#text(c, row.unit, 40, top + height / 2 + 11, "500 14px");
    }
    if (row.filled !== null) this.#fillRow(c, row, y);
    if (row.reference !== null) this.#line(c, row.reference, y, REFERENCE, 2);
    this.#line(c, row.own, y, row.filled === "area" ? INK : CAR, 2.2);
    if (!this.study.finished) {
      const last = row.own.length - 1;
      const x = this.#x(last);
      const end = y(row.own[last] ?? 0);
      c.strokeStyle = CAR;
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(x - 5, end - 5);
      c.lineTo(x + 5, end + 5);
      c.moveTo(x + 5, end - 5);
      c.lineTo(x - 5, end + 5);
      c.stroke();
    }
  }

  #fillRow(c: CanvasRenderingContext2D, row: Row, y: (value: number) => number): void {
    const { own, reference } = row;
    const upper = row.filled === "area" ? own : (reference ?? []);
    const count = Math.min(own.length, upper.length);
    if (count === 0) return;
    const lowerAt = (i: number) => (row.filled === "area" ? 0 : (own[i] ?? 0));
    c.beginPath();
    for (let i = 0; i < count; i++) {
      const value = row.filled === "area" ? (upper[i] ?? 0) : Math.max(own[i] ?? 0, upper[i] ?? 0);
      c.lineTo(this.#x(i), y(value));
    }
    for (let i = count - 1; i >= 0; i--) c.lineTo(this.#x(i), y(lowerAt(i)));
    c.closePath();
    c.fillStyle = MISSING;
    c.fill();
  }

  #line(
    c: CanvasRenderingContext2D,
    values: readonly number[],
    y: (value: number) => number,
    colour: string,
    width: number,
  ): void {
    c.beginPath();
    values.forEach((value, i) => {
      c.lineTo(this.#x(i), y(value));
    });
    c.strokeStyle = colour;
    c.lineWidth = width;
    c.stroke();
  }

  #paintValues(c: CanvasRenderingContext2D, row: Row, top: number, metre: number): void {
    const { right, compact } = this.layout;
    const height = row.height - row.gap;
    const valueOf = (values: readonly number[]) => values[Math.min(metre, values.length - 1)] ?? 0;
    const entries = [
      { value: valueOf(row.own), colour: row.filled === "area" ? INK : CAR },
      ...(row.reference === null ? [] : [{ value: valueOf(row.reference), colour: REFERENCE }]),
    ];
    for (const { value, colour } of entries.toReversed()) {
      const y = top + height - ((value - row.low) / (row.high - row.low)) * height;
      c.beginPath();
      c.arc(this.#x(metre), y, compact ? 4.5 : 5, 0, 2 * Math.PI);
      c.fillStyle = colour;
      c.fill();
      c.lineWidth = 2;
      c.strokeStyle = "#fff";
      c.stroke();
    }
    if (compact) {
      entries.toReversed().forEach(({ value, colour }, i) => {
        this.#text(c, row.format(value), right - i * 40, top - 10, "700 15px", "right", colour);
      });
      return;
    }
    const font = `700 ${row.large === true ? "26px" : "20px"}`;
    entries.forEach(({ value, colour }, i) => {
      const x = right + FIGURE_STEP * (i + 1);
      this.#text(c, row.format(value), x, top + height / 2, font, "right", colour);
    });
  }

  #paintAxis(c: CanvasRenderingContext2D): void {
    const { height, compact, right } = this.layout;
    const { length } = this.study;
    const step = compact ? (length > 250 ? 100 : 50) : length > 700 ? 100 : length > 250 ? 50 : 25;
    const font = compact ? "500 13px" : "500 14px";
    for (let metre = 0; metre <= length; metre += step) {
      const text = metre === 0 ? `0 ${this.words.text.lengthUnit}` : this.words.number(metre);
      const x = this.#x(metre);
      if (x > right - 8 && compact) continue;
      this.#text(c, text, x, height - 10, font, metre === 0 ? "left" : "center");
    }
  }
}
