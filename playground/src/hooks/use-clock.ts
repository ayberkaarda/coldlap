import { useSyncExternalStore } from "react";
import type { Clock } from "../scene/clock.ts";

/** Draws the component again when the clock tells its time, a few times a second. */
export function useClock(clock: Clock): void {
  useSyncExternalStore(clock.subscribe, clock.version);
}
