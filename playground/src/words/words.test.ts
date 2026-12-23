import { describe, expect, test } from "vitest";
import { study } from "../analysis/study.ts";
import { lapWith, oval, roundTrip } from "../testing.ts";
import { words } from "./format.ts";
import { attemptHeadline, experience } from "./learn.ts";
import { raceHeadline, rivalLine } from "./race.ts";
import { reasonText, referenceLine, rideHeadline } from "./ride.ts";
import { sectionFacts, whyFigure, whyHeadline } from "./why.ts";

const { tr, en } = words;
const road = oval();
const fast = lapWith(road, () => 12);
const slow = lapWith(road, () => 10);
const left = lapWith(road, () => 10, "left_road", 40);
const stuck = { ...lapWith(road, () => 10, "out_of_time", 0), time: 60 };
const plain = (text: string) => text.replaceAll("\u00a0", " ");

describe("numbers", () => {
  test("have the decimal sign of the language and a real minus", () => {
    expect(tr.number(12.34, 1)).toBe("12,3");
    expect(en.number(12.34, 1)).toBe("12.3");
    expect(tr.signed(-0.5, 1)).toBe("−0,5");
    expect(tr.signed(0.004, 2)).toBe("+0,00");
    expect(en.number(-0.004, 1)).toBe("0.0");
  });
});

describe("the ride", () => {
  test("tells the end of a lap only when it is over", () => {
    expect(rideHeadline(tr, "drawn", slow, false, null).text).toBe("Bunu da ilk kez görüyor.");
    expect(rideHeadline(tr, "drawn", slow, true, null).text).toContain("saniyede bitirdi");
    expect(rideHeadline(tr, "drawn", left, true, null)).toEqual({
      title: "Yoldan çıktı",
      text: "40.\u00a0metrede, virajsız bir yerde.",
    });
    expect(rideHeadline(en, "example", stuck, true, null).text).toBe("It did not move at all.");
  });

  test("compares with the reference in both directions", () => {
    expect(plain(referenceLine(tr, slow, fast, true))).toContain("%20 yavaş");
    expect(plain(referenceLine(tr, fast, slow, true))).toContain("%17 hızlı");
    expect(plain(referenceLine(en, fast, fast, true))).toContain("just as fast");
    expect(referenceLine(tr, left, null, true)).toBe(tr.text.noReference);
    // The lap was not finished, so nothing can be compared.
    expect(plain(referenceLine(tr, left, fast, true))).not.toContain("%");
  });

  test("has a text for every reason to refuse a line", () => {
    const reasons = [
      "too_short",
      "too_long",
      "open",
      "too_tight",
      "touches_itself",
      "bad_width",
      "not_finite",
    ] as const;
    for (const { text } of [tr, en]) {
      const texts = reasons.map((reason) => reasonText({ ...tr, text }, reason));
      expect(new Set(texts).size).toBe(reasons.length);
    }
  });
});

describe("learning", () => {
  const stage = { file: "a.onnx", decisions: 72_000 * 25, finished: 93 };

  test("counts the driven time of the training", () => {
    expect(experience(tr, 0)).toBe("eğitimsiz");
    expect(experience(tr, 1200 * 45)).toBe("45 dakika");
    expect(experience(tr, 72_000 * 25)).toBe("25 saat");
    expect(experience(en, 72_000 * 2.5)).toBe("2.5 hours");
  });

  test("stays true for all, some and no finished roads", () => {
    const textFor = (finished: number) =>
      attemptHeadline(en, { ...stage, finished }, 200, slow, []).text;
    expect(textFor(200)).toContain("finishes all 200");
    expect(textFor(93)).toContain("93 of 200");
    expect(textFor(0)).toContain("none of 200");
  });

  test("says when a later stage forgot what an earlier one could", () => {
    expect(attemptHeadline(tr, stage, 200, left, [stuck, slow]).text).toContain("Daha önce");
    expect(attemptHeadline(tr, stage, 200, left, [stuck]).text).not.toContain("Daha önce");
    expect(attemptHeadline(tr, stage, 200, null, []).text).toBe(tr.text.attemptWaiting);
  });
});

describe("why it is slow", () => {
  const title = (own: typeof slow, reference: typeof slow | null) => {
    const result = study(road, own, reference, 4);
    return plain(whyHeadline(tr, result, own).title);
  };

  test("the title follows from the lap", () => {
    expect(title(slow, fast)).toMatch(/^En çok [12]\. virajda kaybediyor$/);
    expect(title(fast, slow)).toBe("Referanstan hızlı");
    expect(title(fast, fast)).toBe("Hiçbir virajda kaybetmiyor");
    expect(title(slow, null)).toMatch(/^En yavaş yeri/);
    expect(title(left, fast)).toBe("40. metrede yoldan çıktı");
    expect(title(stuck, fast)).toBe("Turu bitiremedi");
    const wide = roundTrip(() => 40);
    const lap = lapWith(wide, () => 10);
    expect(whyHeadline(tr, study(wide, lap, null, 4), lap).title).toBe(tr.text.whyNoBends);
  });

  test("never claims that the signs hold more than the whole gap", () => {
    for (const own of [slow, fast, left, stuck]) {
      const share = /%(\d+)/.exec(whyHeadline(tr, study(road, own, fast, 4), own).text);
      if (share) expect(Number(share[1])).toBeLessThanOrEqual(100);
    }
  });

  test("the large figure is the gap, or the time if there is none", () => {
    expect(whyFigure(tr, study(road, slow, fast, 4), slow).label).toBe("tur farkı");
    expect(whyFigure(tr, study(road, slow, null, 4), slow).label).toBe("tur süresi");
    expect(whyFigure(tr, study(road, left, fast, 4), left).label).toBe("yolda kaldığı süre");
  });

  test("gives at most two facts about a bend", () => {
    for (const reference of [fast, null]) {
      for (const section of study(road, slow, reference, 4).sections) {
        const facts = sectionFacts(tr, section);
        expect(facts.length).toBeGreaterThan(0);
        expect(facts.length).toBeLessThanOrEqual(2);
        // On a narrow phone a fact has one line.
        for (const fact of [...facts, ...sectionFacts(en, section)]) {
          expect(fact.length).toBeLessThanOrEqual(52);
        }
        expect(facts.join()).not.toMatch(/NaN|Infinity|[{}]/);
      }
    }
  });
});

describe("the race", () => {
  test("tells who was faster", () => {
    const text = (time: number, rival = slow) =>
      raceHeadline(en, { phase: "finished", time }, rival, false).text;
    expect(text(slow.time - 2)).toContain("You are 2.0");
    expect(text(slow.time + 2)).toContain("The car is 2.0");
    expect(text(slow.time)).toContain("both");
    expect(text(30, left)).toContain("does not finish");
  });

  test("tells what the rival will do", () => {
    expect(rivalLine(tr, slow)).toContain("saniyede bitiriyor");
    expect(plain(rivalLine(tr, left))).toContain("40. metrede yoldan çıkıyor");
    expect(rivalLine(tr, stuck)).toBe(tr.text.rivalUnfinished);
  });
});
