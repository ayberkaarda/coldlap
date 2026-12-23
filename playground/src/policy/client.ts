import * as Comlink from "comlink";
import type { PolicyWorker } from "./worker.ts";

/** Starts the worker. Addresses of policies have to be absolute, because it has its own base. */
export function startPolicyWorker(): Comlink.Remote<PolicyWorker> {
  return Comlink.wrap<PolicyWorker>(
    new Worker(new URL("./worker.ts", import.meta.url), { type: "module" }),
  );
}
