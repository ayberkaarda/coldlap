import { useEffect, useId, useLayoutEffect, useMemo, useState } from "react";
import { useClock } from "../hooks/use-clock.ts";
import type { Recording } from "../replay/recording.ts";
import { Clock } from "../scene/clock.ts";
import { LanesPainter } from "../scene/lanes.ts";
import { RecordedLap, type Lap } from "../scene/lap.ts";
import { rideLayout } from "../scene/layout.ts";
import { prefersStill } from "../scene/maths.ts";
import { RED } from "../scene/palette.ts";
import type { Board } from "../scene/props.ts";
import { RideScene } from "../scene/ride.ts";
import type { SceneRoad } from "../scene/road.ts";
import { fill } from "../words/format.ts";
import { attemptHeadline, attemptResult, experience } from "../words/learn.ts";
import { reached } from "../words/ride.ts";
import { Figures, StepButtons, Tabs, TallTop, Title, WideTop } from "./Header.tsx";
import type { PageProps } from "./page-props.ts";
import { figuresRight, figuresTop, isRoomy, miniMapFor, titleWidth } from "./sizes.ts";
import { Stage } from "./Stage.tsx";
import { useWords } from "./words.ts";

const WIDE_PANEL = 170;
const TALL_PANEL = 226;
/** Seconds into the lap at which the view opens, so that the attempts have already spread out. */
const OPENS_AT = { moving: 7.2, still: 12.6 } as const;
/** On a phone the figures stand lower here than in the other views, below up to three lines. */
const LOW_FIGURES = 216;
const REST = 2.6;
/** An attempt that stands still is watched at least this long. */
const SHORTEST_WATCH = 12;

/** A board beside the car, on the outside of the road where it left. */
function boardFor(lap: Lap, road: SceneRoad, big: string, small: string): Board | null {
  const left = lap.poses[lap.driven - 1];
  const rest = lap.poses.at(-1);
  if (left === undefined || rest === undefined) return null;
  const node = road.node(left.progress);
  const [x, y] = road.beside(node, 0);
  const tangentX = road.tangent[2 * node] ?? 1;
  const tangentY = road.tangent[2 * node + 1] ?? 0;
  const side = (left.x - x) * -tangentY + (left.y - y) * tangentX > 0 ? 1 : -1;
  return {
    x: rest.x - tangentY * side * 1.7 + tangentX * 0.4,
    y: rest.y + tangentX * side * 1.7 + tangentY * 0.4,
    heading: Math.atan2(tangentY, tangentX),
    from: lap.end + 0.6,
    big,
    small,
  };
}

/** The same road, driven by every stage of the training at once. */
export function LearnView({ size, state, playground, road, sceneRoad, onView }: PageProps) {
  const words = useWords();
  const { text, number } = words;
  const { width, height, tall } = size;
  const { site, attempts } = state;
  const stages = useMemo(() => site?.stages ?? [], [site]);
  const slider = useId();
  // Past the middle, where the first stages that finish a lap usually are.
  const [chosen, setChosen] = useState(() => Math.round((stages.length - 1) * 0.6));
  const [scene] = useState(() => {
    const clock = new Clock();
    clock.time = prefersStill() ? OPENS_AT.still : OPENS_AT.moving;
    clock.paused = prefersStill();
    clock.repeatAfter = REST;
    const made = new RideScene(clock);
    made.marks = "fresh";
    return made;
  });
  const { clock } = scene;
  useClock(clock);

  useEffect(() => {
    void playground.driveAttempts();
  }, [playground, road]);

  const panel = tall ? TALL_PANEL : WIDE_PANEL;
  const stageHeight = tall ? height : height - panel;
  useLayoutEffect(() => {
    const setting = tall ? "tall" : "wide";
    scene.setLayout(
      rideLayout(setting, width, stageHeight, tall ? panel : 0, miniMapFor(size), LOW_FIGURES),
    );
  }, [scene, size, width, stageHeight, tall, panel]);

  // Laps arrive one after the other, and those that are already here are not built again.
  const built = useMemo(() => {
    const laps = new WeakMap<Recording, RecordedLap>();
    return (recording: Recording) => {
      const lap = laps.get(recording) ?? new RecordedLap(recording, sceneRoad);
      laps.set(recording, lap);
      return lap;
    };
  }, [sceneRoad]);
  const laps = useMemo(() => attempts.map((lap) => lap && built(lap)), [attempts, built]);
  const watch = Math.max(
    SHORTEST_WATCH,
    ...laps.map((lap) => (lap === null || lap.ending === "out_of_time" ? 0 : lap.last)),
  );

  useLayoutEffect(() => {
    const lap = laps[chosen] ?? null;
    scene.road = sceneRoad;
    scene.rider = lap && { lap, paint: RED };
    scene.attempts = laps.filter((_, i) => i !== chosen).filter((other) => other !== null);
    scene.traces = laps.slice(0, chosen).filter((other) => other !== null);
    scene.boards = laps.flatMap((other, i) => {
      const stage = stages[i];
      if (other?.ending !== "left_road" || i === chosen || stage === undefined) return [];
      const board = boardFor(
        other,
        sceneRoad,
        fill(text.metresDriven, { metre: number(reached(other.recording)) }),
        experience(words, stage.decisions),
      );
      return board ?? [];
    });
    if (lap !== null) {
      const stuck = lap.ending === "out_of_time";
      clock.follow({
        end: stuck ? Math.min(watch, lap.end) : lap.end,
        last: stuck ? Math.min(watch, lap.last) : lap.last,
      });
    }
    scene.refresh();
  }, [scene, clock, sceneRoad, laps, chosen, stages, words, text, number, watch]);

  const lanes = useMemo(
    () =>
      new LanesPainter(
        clock,
        stages.map((stage, i) => {
          const lap = laps[i] ?? null;
          return {
            lap,
            reached: lap === null ? 0 : reached(lap.recording),
            name: experience(words, stage.decisions),
            result: lap === null ? "" : attemptResult(words, lap.recording),
          };
        }),
        chosen,
        sceneRoad.length,
        { start: text.start, finish: fill(text.finish, { metres: number(sceneRoad.length) }) },
      ),
    [clock, stages, laps, chosen, sceneRoad, words, text, number],
  );

  const stage = stages[chosen];
  const lap = attempts[chosen] ?? null;
  if (site === null || stage === undefined) return null;
  const headline = attemptHeadline(words, stage, site.tracks, lap, attempts.slice(0, chosen));
  const pose = scene.rider?.lap.at(clock.time);
  const newest = stages.at(-1);

  const choose = (index: number) => {
    setChosen(index);
    const next = laps[index];
    // An attempt that is already over starts again shortly before its end.
    if (next && !clock.paused && clock.time >= next.end) clock.time = Math.max(0, next.end - 2.5);
  };
  const range = (
    <input
      id={slider}
      type="range"
      className="slider w-full"
      min={0}
      max={stages.length - 1}
      step={1}
      value={chosen}
      aria-valuetext={`${headline.title}. ${headline.text}`}
      onChange={(event) => {
        choose(Number(event.target.value));
      }}
    />
  );
  const ends = (
    <div className="flex justify-between text-[14px]/[18px]">
      <span>{experience(words, stages[0]?.decisions ?? 0)}</span>
      <span>{newest !== undefined && experience(words, newest.decisions)}</span>
    </div>
  );
  const buttons = (
    <>
      <button
        type="button"
        className="button"
        onClick={() => {
          onView("ride");
        }}
      >
        {text.backToRide}
      </button>
      <button
        type="button"
        className="button button-quiet"
        disabled={lap === null}
        onClick={() => {
          clock.toggle();
        }}
      >
        {clock.paused ? text.resume : text.pause}
      </button>
      {clock.paused && (
        <StepButtons
          onStep={(seconds) => {
            clock.step(seconds);
          }}
        />
      )}
      {!(tall && clock.paused) && (
        <button
          type="button"
          className="button button-quiet"
          disabled={lap === null}
          onClick={() => {
            clock.restart();
          }}
        >
          {text.fromStart}
        </button>
      )}
    </>
  );
  const figures = (
    <Figures
      speed={pose?.speed ?? 0}
      time={Math.min(clock.time, clock.end)}
      small={tall || !isRoomy(size)}
    />
  );
  const tabs = <Tabs view="learn" low={tall} onView={onView} />;

  return (
    <div className="absolute inset-0 overflow-hidden">
      <Stage
        painter={scene}
        width={width}
        height={stageHeight}
        label={text.learnView}
        className="top-0 left-0"
      />
      {tall ? <TallTop /> : <WideTop tabs={tabs} />}
      <Title headline={headline} tall={tall} width={titleWidth(size)} long>
        {tall && figures}
      </Title>
      {!tall && (
        <div
          className="pointer-events-none absolute"
          style={{ right: figuresRight(size), top: figuresTop(size) }}
        >
          {figures}
        </div>
      )}
      {tall ? (
        <div
          className="absolute inset-x-0 bottom-0 border-t-2 border-ink bg-salt px-4 pt-3.5 pb-2"
          style={{ height: panel }}
        >
          <label htmlFor={slider} className="block text-[15px]/[20px] font-semibold">
            {text.learnQuestion}
          </label>
          {range}
          {ends}
          <div className="button-row mt-2.5 flex gap-2">{buttons}</div>
          {tabs}
        </div>
      ) : (
        <div
          className="absolute inset-x-0 bottom-0 flex gap-20 border-t-2 border-ink bg-salt px-10"
          style={{ height: panel }}
        >
          <div className="w-[36%] max-w-[520px] min-w-[360px] pt-3">
            <label htmlFor={slider} className="block text-[16px]/[22px] font-semibold">
              {text.learnQuestion}
            </label>
            <div className="-my-1">{range}</div>
            {ends}
            <div className="mt-2.5 flex gap-2.5">{buttons}</div>
          </div>
          <Lanes painter={lanes} height={panel - 4} label={text.attemptList} />
        </div>
      )}
    </div>
  );
}

/** Takes the width that is left beside the slider. */
function Lanes({
  painter,
  height,
  label,
}: {
  readonly painter: LanesPainter;
  readonly height: number;
  readonly label: string;
}) {
  const [width, setWidth] = useState(0);
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    if (box === null) return;
    const observer = new ResizeObserver(() => {
      setWidth(Math.floor(box.clientWidth));
    });
    observer.observe(box);
    return () => {
      observer.disconnect();
    };
  }, [box]);
  return (
    <div ref={setBox} className="relative min-w-0 flex-1">
      {width > 0 && (
        <Stage painter={painter} width={width} height={height} label={label} className="top-0 left-0" />
      )}
    </div>
  );
}
