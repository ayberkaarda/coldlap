import type { ReactNode } from "react";
import type { Clock } from "../scene/clock.ts";
import type { Road } from "../state/playground.ts";
import { Figures, StepButtons, Tabs } from "./Header.tsx";
import type { PageProps } from "./page-props.ts";
import { ShareButton } from "./ShareButton.tsx";
import { figuresRight, figuresTop, isRoomy, miniMapFor, padSize, RIDE_PANEL } from "./sizes.ts";
import { useWords } from "./words.ts";

interface Props extends Pick<PageProps, "size" | "onView"> {
  readonly road: Road;
  readonly clock: Clock;
  /** The red car has driven the road, so its lap can be explained and raced. */
  readonly isReady: boolean;
  /** Something moves that can be paused. */
  readonly isMoving: boolean;
  readonly speed: number;
  readonly referenceLine: string;
  readonly sensors: boolean;
  /** What the car measures. On a phone it takes the place of the drawing area. */
  readonly sensorPanel: ReactNode;
  readonly pad: ReactNode;
  readonly roadChoice: ReactNode;
  readonly onSensors: () => void;
  readonly onMap: () => void;
  readonly onRace: () => void;
  readonly onExample: () => void;
}

/** Height of the line about the reference, with the space above it. */
const REFERENCE_LINE = 27;

/** Everything that stands over the picture while the car drives. */
export function RideControls(props: Props) {
  const { size, road, clock, referenceLine, speed, sensorPanel, pad, roadChoice, onView } = props;
  const { text } = useWords();
  const { tall } = size;
  const map = miniMapFor(size);
  const isOwnRoad = road.kind !== "example";
  const staysAtEnd = clock.isOver && clock.repeatAfter === null;

  const playLabel = () => {
    if (staysAtEnd) return tall ? text.again : text.driveAgain;
    return clock.paused ? text.resume : text.pause;
  };
  const play = (
    <Quiet
      disabled={!props.isMoving}
      onClick={() => {
        clock.toggle();
      }}
    >
      {playLabel()}
    </Quiet>
  );
  const steps = (
    <StepButtons
      onStep={(seconds) => {
        clock.step(seconds);
      }}
    />
  );
  const sensors = (
    <Quiet pressed={props.sensors} onClick={props.onSensors}>
      {text.sensors}
    </Quiet>
  );
  const race = (
    <Quiet disabled={!props.isReady} onClick={props.onRace}>
      {text.driveYourself}
    </Quiet>
  );
  const example = isOwnRoad && <Quiet onClick={props.onExample}>{text.exampleRoad}</Quiet>;
  const share = isOwnRoad && <ShareButton />;
  // The steps take the place of the example, so that the row does not get longer.
  const canStep = clock.paused && !clock.isOver;
  const why = (
    <button
      type="button"
      className="button"
      disabled={!props.isReady}
      onClick={() => {
        onView("why");
      }}
    >
      {text.screenWhy}
    </button>
  );

  if (tall) {
    return (
      <>
        <div
          className="absolute right-3"
          style={{ top: map.top + map.height + (map.height < 128 ? 14 : 2) }}
        >
          {roadChoice}
        </div>
        <div
          className="absolute inset-x-0 bottom-0 border-t-2 border-ink bg-salt px-4 pt-3.5 pb-2"
          style={{ height: padSize(size).height + RIDE_PANEL }}
        >
          {props.sensors ? (
            <div className="mb-2" style={{ height: padSize(size).height + REFERENCE_LINE }}>
              {sensorPanel}
            </div>
          ) : (
            <>
              {pad}
              <p className="my-2 truncate text-[14px]/[19px]">{referenceLine}</p>
            </>
          )}
          <div className="button-row flex gap-2">
            {why}
            {play}
            {canStep ? steps : example}
          </div>
          <div className="button-row mt-2 flex gap-2">
            {sensors}
            {race}
            {share}
          </div>
          <Tabs view="ride" low onView={onView} />
        </div>
      </>
    );
  }
  return (
    <>
      <div
        className="pointer-events-none absolute flex flex-col items-end text-right"
        style={{ right: figuresRight(size), top: figuresTop(size) }}
      >
        <Figures speed={speed} time={Math.min(clock.time, clock.end)} small={!isRoomy(size)} />
        <p className="mt-1.5 max-w-[340px] text-[16px]/[22px]">{referenceLine}</p>
      </div>
      <div className="absolute right-8" style={{ top: map.top + map.height + 8 }}>
        {roadChoice}
      </div>
      <div className="absolute right-10 bottom-9 left-10 grid grid-cols-[auto_1fr_auto] grid-rows-[1fr_auto] items-end gap-x-5">
        <div className="row-span-2">{pad}</div>
        {/* Above the buttons, so that it takes no width from them. */}
        <div className="col-span-2 mb-3.5 justify-self-end">{sensorPanel}</div>
        <div className="wide-row flex flex-wrap items-end">
          <Quiet first onClick={props.onMap}>
            {text.drawOnMap}
          </Quiet>
          {play}
          {canStep && steps}
          {sensors}
          {race}
          {share}
          {!canStep && example}
        </div>
        {why}
      </div>
    </>
  );
}

interface QuietProps {
  readonly children: string;
  readonly disabled?: boolean;
  readonly pressed?: boolean;
  /** Gets the focus when these controls appear. */
  readonly first?: boolean;
  readonly onClick: () => void;
}

/** A button beside the main one. */
export function Quiet({ children, disabled = false, pressed, first, onClick }: QuietProps) {
  return (
    <button
      type="button"
      className="button button-quiet"
      disabled={disabled}
      aria-pressed={pressed}
      data-first={first}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
