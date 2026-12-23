import type { Mode } from "./ride-mode.ts";
import { Quiet } from "./RideControls.tsx";
import { useWords } from "./words.ts";

interface Props {
  readonly mode: Exclude<Mode, { name: "drive" }>;
  readonly tall: boolean;
  readonly isExample: boolean;
  readonly onPoints: () => void;
  readonly onGo: () => void;
  readonly onClose: () => void;
}

/** The buttons under the drawing map. */
export function MapControls({ mode, tall, isExample, onPoints, onGo, onClose }: Props) {
  const { text } = useWords();
  return (
    <div
      className={
        tall
          ? "button-row absolute inset-x-4 bottom-[18px] flex gap-2"
          : "absolute bottom-9 left-10 flex gap-2.5"
      }
    >
      {mode.name === "points" ? (
        // The key makes it a new element, so that it does not take over the focus.
        <button
          key="go"
          type="button"
          className="button"
          disabled={mode.repair.track === null}
          onClick={onGo}
        >
          {text.go}
        </button>
      ) : (
        <Quiet key="points" first onClick={onPoints}>
          {mode.name === "refused" ? text.repairWithPoints : text.drawWithPoints}
        </Quiet>
      )}
      <Quiet onClick={onClose}>{isExample ? text.backToExample : text.cancel}</Quiet>
    </div>
  );
}
