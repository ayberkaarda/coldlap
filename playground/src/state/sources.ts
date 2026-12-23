/** Downloads the files of the site and hands the driving to the worker. */

import type { Remote } from "comlink";
import { startPolicyWorker } from "../policy/client.ts";
import type { PolicyWorker } from "../policy/worker.ts";
import { readReplay } from "../replay/recording.ts";
import { readSite } from "../site/site.ts";
import type { Sources } from "./playground.ts";

const address = (file: string) => new URL(`drive/${file}`, document.baseURI).href;

async function download(file: string): Promise<Response> {
  const response = await fetch(address(file));
  if (!response.ok) throw new Error(`${file} is missing (${String(response.status)})`);
  return response;
}

export function siteSources(): Sources {
  let worker: Remote<PolicyWorker> | null = null;
  return {
    async site() {
      return readSite(await (await download("site.json")).json());
    },
    async example(file) {
      return readReplay(await (await download(file)).arrayBuffer());
    },
    async drive(policy, track) {
      worker ??= startPolicyWorker();
      return worker.drive(address(policy), track.points, track.halfWidth);
    },
    setAddress(hash) {
      const plain = location.pathname + location.search;
      history.replaceState(null, "", hash === "" ? plain : `${plain}#${hash}`);
    },
  };
}
