/** Runs policies away from the page, so that drawing and animation never wait for them. */

import * as Comlink from "comlink";
import * as ort from "onnxruntime-web/wasm";
import runtimeUrl from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";
import { driveLap } from "../replay/lap.ts";
import type { Recording } from "../replay/recording.ts";
import type { Points } from "../sim/geometry.ts";
import { trackFromNodes } from "../sim/track.ts";
import { PolicyFileError } from "./metadata.ts";
import { Policy, type PolicyNotes } from "./policy.ts";

// One thread needs no special headers from the server, which GitHub Pages cannot send.
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = { wasm: new URL(runtimeUrl, self.location.href).href };

const loaded = new Map<string, Promise<Policy>>();

async function fetchPolicy(url: string): Promise<Policy> {
  const response = await fetch(url);
  if (!response.ok) throw new PolicyFileError(`The policy is missing (${String(response.status)})`);
  return Policy.load(ort, new Uint8Array(await response.arrayBuffer()));
}

function policyAt(url: string): Promise<Policy> {
  let policy = loaded.get(url);
  if (policy === undefined) {
    policy = fetchPolicy(url);
    loaded.set(url, policy);
    // A failed download may be tried again.
    policy.catch(() => loaded.delete(url));
  }
  return policy;
}

const api = {
  async load(url: string): Promise<PolicyNotes> {
    return (await policyAt(url)).notes;
  },

  /** Drives one lap on the track with these nodes. */
  async drive(url: string, points: Points, halfWidth: Float64Array): Promise<Recording> {
    const policy = await policyAt(url);
    const track = trackFromNodes(points, halfWidth);
    const lap = await driveLap(track, (seen) => policy.decide(seen), policy.notes.decisions);
    return Comlink.transfer(lap, [lap.data.buffer]);
  },

  /** Actions for many observations at once. */
  async decide(url: string, observations: Float32Array): Promise<Float32Array> {
    return (await policyAt(url)).decide(observations);
  },
};

export type PolicyWorker = typeof api;

Comlink.expose(api);
