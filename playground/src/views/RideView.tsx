import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { pickPoints, type Point } from "../draw/control-points.ts";
import { flipped, StrokeBuilder } from "../draw/stroke.ts";
import { useClock } from "../hooks/use-clock.ts";
import { useKeptFocus } from "../hooks/use-kept-focus.ts";
import { sense } from "../replay/sense.ts";
import { RecordedLap } from "../scene/lap.ts";
import { mapScale, rideLayout } from "../scene/layout.ts";
import { prefersStill } from "../scene/maths.ts";
import { BLUE, RED } from "../scene/palette.ts";
import { liftPose } from "../scene/placement.ts";
import type { RideScene } from "../scene/ride.ts";
import { fill } from "../words/format.ts";
import { bendNear, reached, referenceLine, rideHeadline } from "../words/ride.ts";
import { ControlPoints } from "./ControlPoints.tsx";
import { Figures, Tabs, TallTop, Title, WideTop } from "./Header.tsx";
import { MapControls } from "./MapControls.tsx";
import { Pad, PadButton } from "./Pad.tsx";
import type { PageProps } from "./page-props.ts";
import { inkOf, inkOfRoad, mapHeadline, pointsMode, type Mode } from "./ride-mode.ts";
import { RideControls } from "./RideControls.tsx";
import { RoadChoice } from "./RoadChoice.tsx";
import { SensorPanel } from "./SensorPanel.tsx";
import { miniMapFor, padSize, RIDE_PANEL, titleWidth } from "./sizes.ts";
import { Stage } from "./Stage.tsx";
import { useWords } from "./words.ts";

interface Props extends PageProps {
  readonly scene: RideScene;
  readonly onRace: () => void;
}

const POINTS = { wide: 14, tall: 12 } as const;
/** Seconds that an example rests at the finish before it starts again. */
const EXAMPLE_REST = 1.6;
/** A line with fewer nodes is a slip of the finger. */
const FEWEST_NODES = 6;
/** Pixels between the edge of the page and the place that a stroke can reach. */
const EDGE = 2;

/** The car on its road, and the map on which a new road is drawn. */
export function RideView(props: Props) {
  const { size, playground, state, road, sceneRoad, scene, onView, onRace } = props;
  const { clock } = scene;
  const { width, height, tall } = size;
  const { lap } = state;
  const words = useWords();
  const { text } = words;
  const [mode, setMode] = useState<Mode>({ name: "drive" });
  const [, setArrivals] = useState(0);
  const [sensors, setSensors] = useState(scene.sensors);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stroke = useRef<StrokeBuilder | null>(null);
  const root = useKeptFocus<HTMLDivElement>(`${mode.name}/${String(scene.isFlying)}`);
  useClock(clock);

  const pad = padSize(size);
  const panel = tall ? pad.height + RIDE_PANEL : 0;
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

  const own = useMemo(() => lap && new RecordedLap(lap, sceneRoad), [lap, sceneRoad]);
  const reference = useMemo(
    () => road.reference && new RecordedLap(road.reference, sceneRoad),
    [road, sceneRoad],
  );
  useLayoutEffect(() => {
    const isExample = road.kind === "example";
    const blue = reference && { lap: reference, paint: BLUE };
    scene.road = sceneRoad;
    // Until the red car is ready, the camera follows the blue one.
    scene.rider = own === null ? blue : { lap: own, paint: RED };
    scene.rival = own === null ? null : blue;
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

  const enter = (next: Mode) => {
    setMode(next);
    if (next.name === "map") scene.ink = inkOfRoad(road, sceneRoad);
    else if (next.name !== "drive") scene.ink = inkOf(next);
    scene.refresh();
  };

  const submit = (drawn: Float64Array) => {
    const refusal = playground.submit(drawn);
    if (refusal !== null) {
      clock.paused = true;
      enter({ name: "refused", refusal, stroke: drawn });
      return;
    }
    const { road: opened } = playground.state();
    if (opened !== null) {
      const { x = 0, y = 0 } = opened.placement ?? {};
      const laid = flipped(opened.track.points).map((at, i) => at + (i % 2 === 0 ? x : y));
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
    enter({ name: "drive" });
  };
  const openExample = (number: number) => {
    scene.ink = null;
    clock.time = 0;
    clock.paused = prefersStill();
    void playground.openExample(number);
    scene.jumpToRoad();
    enter({ name: "drive" });
  };

  const editPoints = () => {
    const line = mode.name === "refused" ? mode.stroke : sceneRoad.points;
    enter(pointsMode(pickPoints(line, POINTS[tall ? "tall" : "wide"])));
  };
  const movePoint = (points: readonly Point[], index: number, to: Point) => {
    const [right, bottom] = scene.toGround(width, height);
    const inside = {
      x: Math.min(right - 1, Math.max(1 - right, to.x)),
      y: Math.min(bottom - 1, Math.max(1 - bottom, to.y)),
    };
    enter(pointsMode(points.map((old, i) => (i === index ? inside : old))));
  };
  const goWithPoints = () => {
    if (mode.name === "points" && mode.repair.track !== null) submit(mode.stroke);
  };

  const extend = (builder: StrokeBuilder, event: PointerEvent<HTMLCanvasElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = Math.min(width - EDGE, Math.max(EDGE, event.clientX - box.left));
    const y = Math.min(height - EDGE, Math.max(EDGE, event.clientY - box.top));
    builder.add(...scene.toGround(x, y));
    enter({ name: "drawing", stroke: builder.points });
  };

  const isDriving = mode.name === "drive";
  const isRiding = isDriving && !scene.isFlying;
  const isOnMap = !isDriving && !scene.isFlying;
  const canDraw = mode.name === "map" || mode.name === "refused";
  const isOver = clock.isOver && lap !== null;
  const hasLeft = isOver && lap.ending === "left_road";
  const pose = scene.rider?.lap.at(clock.time) ?? null;
  const time = Math.min(clock.time, clock.end);

  const headline = () => {
    if (mode.name !== "drive") return mapHeadline(words, mode);
    const bend = lap && bendNear(sceneRoad.bends, reached(lap), sceneRoad.spacing);
    return rideHeadline(words, road.kind, lap, isOver, bend);
  };
  const line =
    lap === null && road.reference !== null && !state.failed
      ? text.preparing
      : referenceLine(words, lap, road.reference, isOver);

  const sensorPanel = () => {
    if (!sensors && !(hasLeft && !tall)) return null;
    // After the car left the road, its last moment on the road is the interesting one.
    const shown = hasLeft && own !== null ? (own.poses[own.driven - 1] ?? pose) : pose;
    if (shown === null || scene.measure === null) return null;
    return (
      <SensorPanel
        pose={liftPose(sceneRoad.placement, shown)}
        distances={scene.measure(shown)}
        className={tall ? "h-full p-2.5" : "w-[320px] p-3.5"}
      />
    );
  };

  const drawingArea = tall ? (
    <PadButton width={pad.width} height={pad.height} paused={clock.paused} onOpen={openMap} />
  ) : (
    <Pad
      width={pad.width}
      height={pad.height}
      scale={(mapScale(width, height) * pad.width) / width}
      paused={clock.paused}
      onTap={openMap}
      onStroke={(drawn, box) => {
        const { width: w, height: h } = box;
        const place = { x: box.x + scrollX, y: box.y + scrollY, width: w, height: h };
        if (canvas.current !== null) scene.growFrom(place, canvas.current);
        scene.startOnMap();
        submit(drawn);
      }}
    />
  );

  return (
    <div ref={root} className="absolute inset-0 overflow-hidden">
      <Stage
        painter={scene}
        width={width}
        height={height}
        canvas={canvas}
        label={
          isDriving
            ? fill(text.rideView, { metre: words.number(pose?.progress ?? 0) })
            : text.mapName
        }
        className={`top-0 left-0 ${isDriving ? "" : "touch-none"} ${canDraw ? "cursor-crosshair" : ""}`}
        onPointerDown={(event) => {
          if (!canDraw || event.button > 0) return;
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          scene.landOnMap();
          stroke.current = new StrokeBuilder(0.3);
          extend(stroke.current, event);
        }}
        onPointerMove={(event) => {
          if (stroke.current !== null) extend(stroke.current, event);
        }}
        onPointerUp={() => {
          const drawn = stroke.current?.points;
          stroke.current = null;
          if (drawn === undefined) return;
          if (drawn.length < 2 * FEWEST_NODES) enter({ name: "map" });
          else submit(drawn);
        }}
      />
      {mode.name === "points" && isOnMap && (
        <ControlPoints
          points={mode.points.map(({ x, y }) => {
            const [px, py] = scene.toMapPixels(x, y);
            return { x: px, y: py };
          })}
          onNudge={(index, by) => {
            const old = mode.points[index];
            if (old) movePoint(mode.points, index, { x: old.x + by.x, y: old.y + by.y });
          }}
          onDrag={(index, to) => {
            const [x, y] = scene.toGround(to.x, to.y);
            movePoint(mode.points, index, { x, y });
          }}
          onGo={goWithPoints}
        />
      )}
      <div className={`transition-opacity duration-200 ${scene.isFlying ? "opacity-0" : ""}`}>
        {tall ? <TallTop /> : <WideTop tabs={isRiding && <Tabs view="ride" onView={onView} />} />}
        <Title
          headline={headline()}
          tall={tall}
          width={isDriving ? titleWidth(size) : Math.min(560, width - (tall ? 40 : 90))}
          onMap={!isDriving}
          live={!isDriving || road.kind !== "example"}
        >
          {isRiding && tall && <Figures speed={pose?.speed ?? 0} time={time} small />}
        </Title>
      </div>
      {isRiding && (
        <RideControls
          size={size}
          road={road}
          clock={clock}
          isReady={lap !== null}
          isMoving={scene.rider !== null}
          speed={pose?.speed ?? 0}
          referenceLine={line}
          sensors={sensors}
          sensorPanel={sensorPanel()}
          pad={drawingArea}
          roadChoice={
            <RoadChoice
              count={state.site?.examples.length ?? 0}
              chosen={road.example}
              onChoose={openExample}
            />
          }
          onView={onView}
          onSensors={() => {
            setSensors((on) => !on);
          }}
          onMap={openMap}
          onRace={onRace}
          onExample={() => {
            openExample(0);
          }}
        />
      )}
      {isOnMap && mode.name !== "drawing" && (
        <MapControls
          mode={mode}
          tall={tall}
          isExample={road.kind === "example"}
          onPoints={editPoints}
          onGo={goWithPoints}
          onClose={closeMap}
        />
      )}
    </div>
  );
}
