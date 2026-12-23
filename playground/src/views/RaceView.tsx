import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { noControls, Racer, type Controls } from "../drive/racer.ts";
import { useClock } from "../hooks/use-clock.ts";
import { useKeptFocus } from "../hooks/use-kept-focus.ts";
import type { Recording } from "../replay/recording.ts";
import { Clock } from "../scene/clock.ts";
import { RecordedLap } from "../scene/lap.ts";
import { rideLayout } from "../scene/layout.ts";
import { RED, YELLOW } from "../scene/palette.ts";
import { RideScene } from "../scene/ride.ts";
import { raceHeadline, rivalLine, type RaceState } from "../words/race.ts";
import { reached } from "../words/ride.ts";
import { Figures, TallTop, Title, WideTop } from "./Header.tsx";
import type { PageProps } from "./page-props.ts";
import { figuresRight, figuresTop, isRoomy, miniMapFor, titleWidth } from "./sizes.ts";
import { Stage } from "./Stage.tsx";
import { useWords } from "./words.ts";

interface Props extends PageProps {
  readonly rival: Recording;
  readonly onEnd: () => void;
}

const KEYS: Readonly<Record<string, keyof Controls>> = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "throttle",
  ArrowDown: "brake",
  KeyA: "left",
  KeyD: "right",
  KeyW: "throttle",
  KeyS: "brake",
};
const PANEL = 76;
/** The touch buttons lie on the road below the car. */
const TOUCH_BUTTONS = 102;

const hasTouch = () => matchMedia("(pointer: coarse)").matches;

/** The visitor drives on the open road, and the newest policy drives against them. */
export function RaceView({ size, sceneRoad, rival, onEnd }: Props) {
  const words = useWords();
  const { text } = words;
  const { width, height, tall } = size;
  const [touch] = useState(hasTouch);
  const [racer, setRacer] = useState(() => new Racer(sceneRoad));
  const [race, setRace] = useState<RaceState>({ phase: "ready" });
  const scene = useMemo(() => new RideScene(new Clock()), []);
  const { clock } = scene;
  useClock(clock);

  useLayoutEffect(() => {
    const covered = (tall ? PANEL : 0) + (touch ? TOUCH_BUTTONS : 0);
    scene.setLayout(rideLayout(tall ? "tall" : "wide", width, height, covered, miniMapFor(size)));
  }, [scene, size, width, height, tall, touch]);

  useLayoutEffect(() => {
    scene.road = sceneRoad;
    scene.marks = "fresh";
    scene.rider = { lap: racer, paint: YELLOW };
    scene.rival = { lap: new RecordedLap(rival, sceneRoad), paint: RED };
    clock.time = 0;
    clock.follow(racer);
    clock.paused = true;
    setRace({ phase: "ready" });
    scene.onFrame = (seconds) => {
      if (clock.paused && racer.controls.throttle && !racer.isOver) {
        clock.paused = false;
        setRace({ phase: "driving" });
      }
      if (clock.paused || racer.isOver) return;
      if (!racer.advance(seconds)) return;
      const recording = racer.recording();
      const lap = new RecordedLap(recording, sceneRoad);
      scene.rider = { lap, paint: YELLOW };
      clock.follow(lap);
      setRace(
        racer.ending === "finished"
          ? { phase: "finished", time: recording.time }
          : { phase: "left", metre: reached(recording) },
      );
    };
    return () => {
      scene.onFrame = null;
    };
  }, [scene, clock, sceneRoad, racer, rival]);

  useEffect(() => {
    const change = (event: KeyboardEvent, down: boolean) => {
      if (event.key === "Escape" && down) {
        onEnd();
        return;
      }
      const control = KEYS[event.code];
      if (control === undefined || event.ctrlKey || event.metaKey || event.altKey) return;
      event.preventDefault();
      racer.controls[control] = down;
    };
    const press = (event: KeyboardEvent) => {
      change(event, true);
    };
    const release = (event: KeyboardEvent) => {
      change(event, false);
    };
    const letGo = () => {
      Object.assign(racer.controls, noControls());
    };
    window.addEventListener("keydown", press);
    window.addEventListener("keyup", release);
    window.addEventListener("blur", letGo);
    return () => {
      window.removeEventListener("keydown", press);
      window.removeEventListener("keyup", release);
      window.removeEventListener("blur", letGo);
    };
  }, [racer, onEnd]);

  const root = useKeptFocus<HTMLDivElement>("race");
  useEffect(() => {
    root.current?.querySelector<HTMLElement>("[data-first]")?.focus({ preventScroll: true });
  }, [root]);

  const pose = scene.rider?.lap.at(clock.time) ?? racer.at();
  const time = Math.min(clock.time, clock.end);
  const over = race.phase === "left" || race.phase === "finished";
  const line = rivalLine(words, rival);
  const padButton = (control: keyof Controls, label: string, className: string) => (
    <button
      type="button"
      className={`pedal-button ${className}`}
      onPointerDown={(event) => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        event.currentTarget.dataset["down"] = "true";
        racer.controls[control] = true;
      }}
      onPointerUp={(event) => {
        delete event.currentTarget.dataset["down"];
        racer.controls[control] = false;
      }}
      onPointerCancel={(event) => {
        delete event.currentTarget.dataset["down"];
        racer.controls[control] = false;
      }}
      onContextMenu={(event) => {
        event.preventDefault();
      }}
    >
      {label}
    </button>
  );

  return (
    <div ref={root} className="absolute inset-0 overflow-hidden">
      <Stage
        painter={scene}
        width={width}
        height={height}
        label={text.raceView}
        className="top-0 left-0"
      />
      {tall ? <TallTop /> : <WideTop tabs={null} />}
      <Title
        headline={raceHeadline(words, race, rival, touch)}
        tall={tall}
        width={titleWidth(size)}
        live
      >
        {tall && <Figures speed={pose.speed} time={time} small />}
      </Title>
      {!tall && (
        <div
          className="pointer-events-none absolute flex flex-col items-end text-right"
          style={{ right: figuresRight(size), top: figuresTop(size) }}
        >
          <Figures speed={pose.speed} time={time} small={!isRoomy(size)} />
          <p className="mt-1.5 max-w-[340px] text-[16px]/[22px]">{line}</p>
        </div>
      )}
      {touch && !over && (
        <div
          className="absolute inset-x-3 flex justify-between select-none"
          style={{ bottom: tall ? PANEL + 14 : 100 }}
        >
          <div className="flex gap-2">
            {padButton("left", text.turnLeft, "h-20 w-[68px]")}
            {padButton("right", text.turnRight, "h-20 w-[68px]")}
          </div>
          <div className="flex gap-2">
            {padButton("brake", text.brakes, "h-20 w-[68px]")}
            {padButton("throttle", text.accelerate, "h-20 w-[68px]")}
          </div>
        </div>
      )}
      <div
        className={
          tall
            ? "button-row absolute inset-x-0 bottom-0 flex gap-2 border-t-2 border-ink bg-salt p-4"
            : "absolute bottom-9 left-10 flex gap-2.5"
        }
        style={tall ? { height: PANEL } : undefined}
      >
        <button
          type="button"
          className="button"
          data-first
          onClick={() => {
            setRacer(new Racer(sceneRoad));
          }}
        >
          {text.fromStart}
        </button>
        <button type="button" className="button button-quiet" onClick={onEnd}>
          {text.endRace}
        </button>
      </div>
    </div>
  );
}
