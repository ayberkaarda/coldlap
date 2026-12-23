/** Checks this browser against the golden vectors. Not part of the site. */

import { startPolicyWorker } from "../src/policy/client.ts";
import { readReplay, valueAt } from "../src/replay/recording.ts";
import { findDifferences, largestDifference, type Golden } from "../src/sim/parity.ts";

const file = (name: string) => new URL(name, location.href).href;
const json = async (name: string): Promise<unknown> => (await fetch(file(name))).json();

async function run() {
  const differences = findDifferences((await json("simulator.json")) as Golden);

  const vectors = (await json("policy.json")) as { observations: number[][]; actions: number[][] };
  const worker = startPolicyWorker();
  const policy = file("policy.onnx");
  const actions = await worker.decide(policy, Float32Array.from(vectors.observations.flat()));

  const { track, recording } = readReplay(await (await fetch(file("replay.bin"))).arrayBuffer());
  const lap = await worker.drive(policy, track.points, track.halfWidth);
  const started = performance.now();
  const laps = 5;
  let decisions = 0;
  for (let i = 0; i < laps; i++) {
    decisions += (await worker.drive(policy, track.points, track.halfWidth)).moments;
  }
  return {
    differences,
    actions: largestDifference(actions, vectors.actions.flat()),
    lap: {
      python: recording.time,
      browser: lap.time,
      endings: [recording.ending, lap.ending],
      startSpeed: valueAt(lap, 0, "speed"),
    },
    /** Simulator, sensors and messages included, so the policy alone is faster. */
    millisecondsPerDecision: (performance.now() - started) / decisions,
  };
}

export type ParityResult = Awaited<ReturnType<typeof run>>;

declare global {
  interface Window {
    parity: Promise<ParityResult>;
  }
}
window.parity = run();
