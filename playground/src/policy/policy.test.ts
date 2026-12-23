// @vitest-environment node
import { readFileSync } from "node:fs";
import * as ort from "onnxruntime-web/wasm";
import { describe, expect, test } from "vitest";
import { INPUTS } from "../sim/car.ts";
import { PolicyFileError, readMetadata } from "./metadata.ts";
import { checkPolicyFile, Policy } from "./policy.ts";

const file = new Uint8Array(readFileSync("../golden/policy.onnx"));
const vectors = JSON.parse(readFileSync("../golden/policy.json", "utf8")) as {
  observations: number[][];
  actions: number[][];
};
ort.env.wasm.numThreads = 1;

/** A copy of the file in which one text is replaced by another of the same length. */
function patched(from: string, to: string): Uint8Array {
  const text = Buffer.from(file).toString("latin1");
  expect(text).toContain(from);
  expect(to).toHaveLength(from.length);
  return new Uint8Array(Buffer.from(text.replace(from, to), "latin1"));
}

test("the file names its inputs", () => {
  const notes = checkPolicyFile(file);
  expect(notes.inputs).toEqual(INPUTS);
  expect(notes.decisions).toBeGreaterThan(0);
  expect(readMetadata(file).get("coldlap.format")).toBe("1");
});

describe("a file that does not fit is refused", () => {
  test.each([
    ["other inputs", patched('"curvature_0"', '"curvature_9"')],
    ["another format", patched("coldlap.format", "coldlap.formal")],
    ["nothing", new Uint8Array(0)],
    ["text", new TextEncoder().encode("<!doctype html><title>404</title>")],
    ["too much", new Uint8Array(2_000_000)],
  ])("%s", (_, broken) => {
    expect(() => checkPolicyFile(broken)).toThrow(PolicyFileError);
  });

  test("a file that is cut off anywhere", () => {
    for (let length = 1; length < file.length; length += 97) {
      try {
        checkPolicyFile(file.subarray(0, length));
      } catch (error) {
        expect(error).toBeInstanceOf(PolicyFileError);
      }
    }
  });

  test("random bytes", () => {
    let seed = 1;
    for (let round = 0; round < 300; round++) {
      const bytes = Uint8Array.from({ length: 200 }, () => {
        seed = (seed * 48271) % 2147483647;
        return seed & 255;
      });
      expect(() => checkPolicyFile(bytes)).toThrow(PolicyFileError);
    }
  });
});

test("the browser runtime decides like PyTorch on 1,000 observations", async () => {
  const policy = await Policy.load(ort, file);
  const found = await policy.decide(Float32Array.from(vectors.observations.flat()));
  const expected = vectors.actions.flat();
  expect(found).toHaveLength(2000);
  let worst = 0;
  expected.forEach((value, i) => {
    worst = Math.max(worst, Math.abs(value - (found[i] ?? NaN)));
  });
  expect(worst).toBeLessThan(1e-5);
});
