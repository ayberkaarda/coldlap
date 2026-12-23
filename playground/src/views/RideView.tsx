import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { loopThrough, pickPoints, type Point } from "../draw/control-points.ts";
import { flipped, marksOf, repairStroke, StrokeBuilder } from "../draw/stroke.ts";
import { useClock } from "../hooks/use-clock.ts";
import { useKeptFocus } from "../hooks/use-kept-focus.ts";
import { sense } from "../replay/sense.ts";
import { RecordedLap } from "../scene/lap.ts";
import { mapScale, rideLayout } from "../scene/layout.ts";
import { prefersStill } from "../scene/maths.ts";
import { BLUE, RED } from "../scene/palette.ts";
import { liftPose } from "../scene/placement.ts";
import type { RideScene } from "../scene/ride.ts";
import type { Refusal } from "../state/playground.ts";
import {
  bendNear,
  reached,
  reasonText,
  referenceLine,
  rideHeadline,
  type Headline,
} from "../words/ride.ts";
import { fill } from "../words/format.ts";
import { ControlPoints } from "./ControlPoints.tsx";
import { Figures, StepButtons, Tabs, TallTop, Title, WideTop } from "./Header.tsx";
import { Pad, PadButton } from "./Pad.tsx";
import type { PageProps } from "./page-props.ts";
import { RoadChoice } from "./RoadChoice.tsx";
import { SensorPanel } from "./SensorPanel.tsx";
import { ShareButton } from "./ShareButton.tsx";
import { figuresRight, figuresTop, isRoomy, miniMapFor, padSize, titleWidth } from "./sizes.ts";
import { Stage } from "./Stage.tsx";
import { useWords } from "./words.ts";

/** What the visitor is doing: watching the car, or making a road on the map. */
type Mode =
  | { readonly name: "drive" | "map" | "drawing" }
  | { readonly name: "refused"; readonly refusal: Refusal; readonly stroke: Float64Array }
  | { readonly name: "points"; readonly points: readonly Point[] };

interface Props extends PageProps {
  readonly scene: RideScene;
  readonly onRace: () => void;
}

const POINTS = { wide: 14, tall: 12 } as const;
/** Seconds that an example rests at the finish before it starts again. */
const EXAMPLE_REST = 1.6;
/** A line with fewer nodes is a slip of the finger. */
const FEWEST_NODES = 6;

export function RideView(props: Props) {
  const { size, playground, state, road, sceneRoad, scene, onView, onRace } = props;
  const { clock } = scene;
  const words = useWords();
  const { text } = words;
  const [mode, setMode] = useState<Mode>({ name: "drive" });
  const [, setArrivals] = useState(0);
  const [sensors, setSensors] = useState(scene.sensors);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stroke = useRef<StrokeBuilder | null>(null);
  useClock(clock);

  const { width, height, tall } = size;
  const pad = padSize(size);
  const panel = tall ? pad.height + 215 : 0;
  const { lap } = state;

  useLayoutEffect(() => {
    scene.setLayout(rideLayout(tall ? "tall" : "wide", width, height, panel, miniMapFor(size)));
  }, [scene, size, width, height, tall, panel]);

  useLayoutEffect(() => {
    scene.onArrival = () => {
      setArrivals((count) => count + 1);
    };
    return () => {
      scene.onArrival = null;
    };
  }, [scene]);

  // Until the red car is ready, the camera follows the blue one.
  const own = useMemo(() => (lap === null ? null : new RecordedLap(lap, sceneRoad)), [lap, sceneRoad]);
  const reference = useMemo(
    () => (road.reference === null ? null : new RecordedLap(road.reference, sceneRoad)),
    [road, sceneRoad],
  );
  useLayoutEffect(() => {
    const isExample = road.kind === "example";
    scene.road = sceneRoad;
    scene.rider =
      own === null
        ? reference && { lap: reference, paint: BLUE }
        : { lap: own, paint: RED };
    scene.rival = own === null || reference === null ? null : { lap: reference, paint: BLUE };
    scene.marks = isExample ? "worn" : "fresh";
    scene.measure = (pose) => sense(sceneRoad.track, liftPose(sceneRoad.placement, pose));
    clock.repeatAfter = isExample ? EXAMPLE_REST : null;
    if (scene.rider !== null) clock.follow(scene.rider.lap);
    // Without motion, a new lap is shown where it ended.
    if (own !== null && !isExample && clock.time === 0 && prefersStill()) clock.seek(own.end);
    scene.refresh();
  }, [scene, clock, road, sceneRoad, own, reference]);

  useEffect(() => {
    scene.sensors = sensors;
    scene.refresh();
  }, [scene, sensors]);

  const enter = useCallback(
    (next: Mode) => {
      setMode(next);
      switch (next.name) {
        case "refused":
          scene.ink = { kind: "refused", stroke: next.stroke, marks: next.refusal.marks };
          break;
        case "points": {
          const curve = loopThrough(next.points);
          const trial = repairStroke(curve);
          scene.ink = {
            kind: "points",
            stroke: curve,
            road: trial.track === null ? null : flipped(trial.track.points),
            marks: marksOf(curve, trial),
          };
          break;
        }
        case "map":
          scene.ink =
            road.stroke === null
              ? null
              : { kind: "repaired", stroke: road.stroke, road: flipped(sceneRoad.track.points) };
          break;
        case "drive":
        case "drawing":
          break;
      }
      scene.refresh();
    },
    [scene, road, sceneRoad],
  );

  const submit = (drawn: Float64Array) => {
    const refusal = playground.submit(drawn);
    if (refusal !== null) {
      enter({ name: "refused", refusal, stroke: drawn });
      return;
    }
    const opened = playground.state().road;
    if (opened !== null) {
      const { points } = opened.track;
      const { x = 0, y = 0 } = opened.placement ?? {};
      const laid = flipped(points).map((value, i) => value + (i % 2 === 0 ? x : y));
      scene.ink = { kind: "repaired", stroke: drawn, road: laid };
    }
    scene.rider = null;
    clock.time = 0;
    clock.paused = false;
    scene.showRoad({ afterDrawing: true });
    setMode({ name: "drive" });
  };

  const openMap = () => {
    clock.paused = true;
    scene.showMap(sceneRoad.bounds);
    enter({ name: "map" });
  };

  const closeMap = () => {
    clock.paused = prefersStill();
    scene.showRoad({ afterDrawing: false });
    setMode({ name: "drive" });
  };

  const openExample = (number: number) => {
    scene.ink = null;
    clock.time = 0;
    clock.paused = prefersStill();
    void playground.openExample(number);
    scene.jumpToRoad();
    setMode({ name: "drive" });
  };

  const editPoints = () => {
    const line = mode.name === "refused" ? mode.stroke : sceneRoad.points;
    enter({ name: "points", points: pickPoints(line, POINTS[tall ? "tall" : "wide"]) });
  };

  const movePoint = (index: number, to: Point) => {
    if (mode.name !== "points") return;
    const [right, bottom] = scene.toGround(width, height);
    const inside = {
      x: Math.min(right - 1, Math.max(1 - right, to.x)),
      y: Math.min(bottom - 1, Math.max(1 - bottom, to.y)),
    };
    enter({ name: "points", points: mode.points.map((old, i) => (i === index ? inside : old)) });
  };

  const goWithPoints = () => {
    if (mode.name === "points" && scene.ink?.kind === "points" && scene.ink.road !== null) {
      submit(scene.ink.stroke);
    }
  };

  const riding = mode.name === "drive" && !scene.isFlying;
  const onMap = mode.name !== "drive" && !scene.isFlying;
  const isOver = clock.isOver && lap !== null;
  const pose = scene.rider?.lap.at(clock.time) ?? null;
  const shownTime = Math.min(clock.time, clock.end);
  const root = useKeptFocus(`${mode.name}/${String(scene.isFlying)}`);

  const headline = ((): Headline => {
    switch (mode.name) {
      case "map":
        return { title: text.mapTitle, text: text.mapText };
      case "drawing":
        return { title: text.drawingTitle, text: text.drawingText };
      case "refused":
        return { title: text.refusedTitle, text: reasonText(words, mode.refusal.reason) };
      case "points": {
        const trial = scene.ink?.kind === "points" && scene.ink.road === null;
        const problem = trial ? repairStroke(loopThrough(mode.points)).problem : null;
        return {
          title: text.pointsTitle,
          text: problem === null ? text.pointsText : reasonText(words, problem.reason),
        };
      }
      case "drive": {
        const bend =
          lap === null ? null : bendNear(sceneRoad.bends, reached(lap), sceneRoad.spacing);
        return rideHeadline(words, road.kind, lap, isOver, bend);
      }
    }
  })();

  const pointerPlace = (event: React.PointerEvent<HTMLCanvasElement>): [number, number] => {
    const box = event.currentTarget.getBoundingClientRect();
    return scene.toGround(
      Math.min(width - 2, Math.max(2, event.clientX - box.left)),
      Math.min(height - 2, Math.max(2, event.clientY - box.top)),
    );
  };
  const canDraw = onMap && (mode.name === "map" || mode.name === "refused");

  const pauseLabel =
    clock.isOver && clock.repeatAfter === null
      ? tall
        ? text.again
        : text.driveAgain
      : clock.paused
        ? text.resume
        : text.pause;
  const line = lap === null && road.reference !== null && !state.failed ? text.preparing : referenceLine(words, lap, road.reference, isOver);

  const left = lap?.ending === "left_road" && isOver;
  const shownPose = left && own !== null ? (own.poses[own.driven - 1] ?? pose) : pose;
  const sensorPanel = (className: string) =>
    shownPose !== null &&
    scene.measure !== null && (
      <SensorPanel
        pose={liftPose(sceneRoad.placement, shownPose)}
        distances={scene.measure(shownPose)}
        className={className}
      />
    );

  const mapButton = (
    <button type="button" className="button button-quiet" data-first onClick={openMap}>
      {text.drawOnMap}
    </button>
  );
  const pauseButton = (
    <button
      type="button"
      className="button button-quiet"
      disabled={scene.rider === null}
      onClick={() => {
        clock.toggle();
      }}
    >
      {pauseLabel}
    </button>
  );
  const sensorButton = (
    <button
      type="button"
      className="button button-quiet"
      aria-pressed={sensors}
      onClick={() => {
        setSensors((on) => !on);
      }}
    >
      {text.sensors}
    </button>
  );
  const raceButton = (
    <button type="button" className="button button-quiet" disabled={lap === null} onClick={onRace}>
      {text.driveYourself}
    </button>
  );
  const whyButton = (
    <button
      type="button"
      className="button"
      disabled={lap === null}
      onClick={() => {
        onView("why");
      }}
    >
      {text.screenWhy}
    </button>
  );
  const exampleButton = road.kind !== "example" && (
    <button
      type="button"
      className="button button-quiet"
      onClick={() => {
        openExample(0);
      }}
    >
      {text.exampleRoad}
    </button>
  );
  const shareButton = road.kind !== "example" && <ShareButton />;
  const roadChoice = (
    <RoadChoice count={state.site?.examples.length ?? 0} chosen={road.example} onChoose={openExample} />
  );
  const steps = (
    <StepButtons
      onStep={(seconds) => {
        clock.step(seconds);
      }}
    />
  );
  const tabs = <Tabs view="ride" low={tall} onView={onView} />;

  return (
    <div ref={root} className="absolute inset-0 overflow-hidden">
      <Stage
        painter={scene}
        width={width}
        height={height}
        canvas={canvas}
        label={
          mode.name === "drive"
            ? fill(text.rideView, { metre: words.number(pose?.progress ?? 0) })
            : text.mapName
        }
        className={`top-0 left-0 ${mode.name === "drive" ? "" : "touch-none"} ${canDraw ? "cursor-crosshair" : ""}`}
        onPointerDown={(event) => {
          if (!canDraw || event.button > 0) return;
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          stroke.current = new StrokeBuilder(0.3);
          stroke.current.add(...pointerPlace(event));
          scene.ink = { kind: "stroke", stroke: stroke.current.points };
          setMode({ name: "drawing" });
          scene.refresh();
        }}
        onPointerMove={(event) => {
          if (stroke.current === null) return;
          stroke.current.add(...pointerPlace(event));
          scene.ink = { kind: "stroke", stroke: stroke.current.points };
          scene.refresh();
        }}
        onPointerUp={() => {
          const drawn = stroke.current?.points;
          stroke.current = null;
          if (drawn === undefined) return;
          if (drawn.length < 2 * FEWEST_NODES) enter({ name: "map" });
          else submit(drawn);
        }}
      />
      {mode.name === "points" && onMap && (
        <ControlPoints
          points={mode.points.map(({ x, y }) => {
            const [px, py] = scene.toMapPixels(x, y);
            return { x: px, y: py };
          })}
          onNudge={(index, by) => {
            const old = mode.points[index];
            if (old !== undefined) movePoint(index, { x: old.x + by.x, y: old.y + by.y });
          }}
          onDrag={(index, to) => {
            const [x, y] = scene.toGround(to.x, to.y);
            movePoint(index, { x, y });
          }}
          onGo={goWithPoints}
        />
      )}

      <div className={`transition-opacity duration-200 ${scene.isFlying ? "opacity-0" : ""}`}>
        {tall ? <TallTop /> : <WideTop tabs={riding && tabs} />}
        <Title
          headline={headline}
          tall={tall}
          width={onMap ? Math.min(560, width - (tall ? 40 : 90)) : titleWidth(size)}
          plate={mode.name !== "drive"}
        >
          {riding && tall && <Figures speed={pose?.speed ?? 0} time={shownTime} small />}
        </Title>
      </div>

      {riding && !tall && (
        <>
          <div
            className="pointer-events-none absolute flex flex-col items-end text-right"
            style={{ right: figuresRight(size), top: figuresTop(size) }}
          >
            <Figures speed={pose?.speed ?? 0} time={shownTime} small={!isRoomy(size)} />
            <p className="mt-1.5 max-w-[340px] text-[16px]/[22px]">{line}</p>
          </div>
          <div
            className="absolute right-8"
            style={{ top: miniMapFor(size).top + miniMapFor(size).height + 8 }}
          >
            {roadChoice}
          </div>
          <div className="absolute bottom-9 left-10 flex items-end gap-5" style={{ right: 40 }}>
            <Pad
              width={pad.width}
              height={pad.height}
              scale={(mapScale(width, height) * pad.width) / width}
              onTap={openMap}
              onStroke={(drawn) => {
                if (canvas.current === null) return;
                scene.growFrom(
                  { x: 40, y: height - 36 - pad.height, ...pad },
                  canvas.current,
                );
                scene.startOnMap();
                submit(drawn);
              }}
            />
            <div className="flex flex-1 flex-wrap items-end gap-2.5">
              {mapButton}
              {pauseButton}
              {clock.paused && steps}
              {sensorButton}
              {raceButton}
              {shareButton}
              {exampleButton}
            </div>
            <div className="flex flex-col items-end gap-3.5">
              {(sensors || left) && sensorPanel("w-[320px] p-3.5")}
              {whyButton}
            </div>
          </div>
        </>
      )}

      {riding && tall && (
        <>
          <div className="absolute right-3" style={{ top: miniMapFor(size).top + miniMapFor(size).height + (height < 720 ? 14 : 2) }}>
            {roadChoice}
          </div>
          <div
            className="absolute inset-x-0 bottom-0 border-t-2 border-ink bg-salt px-4 pt-3.5 pb-2"
            style={{ height: panel }}
          >
            {sensors ? (
              <div style={{ minHeight: pad.height }}>{sensorPanel("h-full p-2.5")}</div>
            ) : (
              <PadButton width={pad.width} height={pad.height} onOpen={openMap} />
            )}
            <p className="my-2 truncate text-[14px]/[19px]">{line}</p>
            <div className="button-row flex gap-2">
              {whyButton}
              {pauseButton}
              {clock.paused && !clock.isOver && steps}
              {!clock.paused && exampleButton}
            </div>
            <div className="button-row mt-2 flex gap-2">
              {sensorButton}
              {raceButton}
              {shareButton}
            </div>
            {tabs}
          </div>
        </>
      )}

      {onMap && mode.name !== "drawing" && (
        <div
          className={
            tall
              ? "button-row absolute inset-x-4 bottom-[18px] flex gap-2"
              : "absolute bottom-9 left-10 flex gap-2.5"
          }
        >
          {mode.name === "points" ? (
            <button
              type="button"
              className="button"
              disabled={scene.ink?.kind === "points" && scene.ink.road === null}
              onClick={goWithPoints}
            >
              {text.go}
            </button>
          ) : (
            <button type="button" className="button button-quiet" data-first onClick={editPoints}>
              {mode.name === "refused" ? text.repairWithPoints : text.drawWithPoints}
            </button>
          )}
          <button type="button" className="button button-quiet" onClick={closeMap}>
            {road.kind === "example" ? text.backToExample : text.cancel}
          </button>
        </div>
      )}
    </div>
  );
}
