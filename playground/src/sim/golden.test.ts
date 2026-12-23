// @vitest-environment node
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { findDifferences, type Golden } from "./parity.ts";

const read = () => JSON.parse(readFileSync("../golden/simulator.json", "utf8")) as Golden;

test("this simulator gives the values of the Python simulator", () => {
  const golden = read();
  expect(golden.steps.length).toBeGreaterThanOrEqual(400);
  expect(golden.strokes.length).toBeGreaterThanOrEqual(29);
  expect(findDifferences(golden)).toEqual([]);
});

test("a small difference is found", () => {
  const golden = read();
  const [step] = golden.steps;
  if (step === undefined) throw new Error("no steps");
  step.after[0] = (step.after[0] ?? 0) + 1e-8;
  expect(findDifferences(golden).map(({ what }) => what)).toEqual(["step 0: state"]);
});
