import type { PageSize } from "../hooks/use-page-size.ts";
import type { SceneRoad } from "../scene/road.ts";
import type { Playground, PlaygroundState, Road } from "../state/playground.ts";
import type { View } from "./Header.tsx";

/** What every view gets from the page. */
export interface PageProps {
  readonly size: PageSize;
  readonly playground: Playground;
  readonly state: PlaygroundState;
  readonly road: Road;
  /** The open road, laid into the scene. */
  readonly sceneRoad: SceneRoad;
  readonly onView: (view: View) => void;
}
