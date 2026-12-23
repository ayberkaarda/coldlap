import { useCallback, useLayoutEffect, useMemo, useState, type PointerEvent } from "react";
import { placeOf, sectionAt, study as studyLap, type Section } from "../analysis/study.ts";
import { useClock } from "../hooks/use-clock.ts";
import type { Recording } from "../replay/recording.ts";
import { sense } from "../replay/sense.ts";
import { Clock } from "../scene/clock.ts";
import { CurvesPainter, type CurvesLayout } from "../scene/curves.ts";
import { RecordedLap } from "../scene/lap.ts";
import { rideLayout } from "../scene/layout.ts";
import { BLUE, RED } from "../scene/palette.ts";
import { liftPose } from "../scene/placement.ts";
import { ReliefScene, type ReliefLayout } from "../scene/relief.ts";
import { RideScene } from "../scene/ride.ts";
import { placeSigns, type SignRoom } from "../scene/signs.ts";
import { fill } from "../words/format.ts";
import { bendName, sectionFacts, whyFigure, whyHeadline } from "../words/why.ts";
import { reached } from "../words/ride.ts";
import { Tabs, TallTop, Title, WideTop } from "./Header.tsx";
import type { PageProps } from "./page-props.ts";
import { isRoomy } from "./sizes.ts";
import { Stage } from "./Stage.tsx";
import { useWords } from "./words.ts";

interface Props extends PageProps {
  readonly lap: Recording;
}

const WIDE = { panel: 422, signs: 4, sign: [104, 50] } as const;
const TALL = { panel: 374, signs: 3, sign: [82, 44] } as const;
const THUMB = 18;

/** Boxes of the page in pixels: the picture above, the curves and the slider below. */
function measures(width: number, height: number, tall: boolean, roomy: boolean) {
  const { panel } = tall ? TALL : WIDE;
  const { sign } = roomy ? WIDE : TALL;
  const above = height - panel;
  const inset = tall ? 0 : roomy ? 410 : 300;
  const relief: ReliefLayout = {
    width,
    height: above,
    tall,
    box: tall
      ? { left: 14, right: width - 14, top: 206, bottom: above - 8 }
      : { left: roomy ? 446 : 370, right: width - 34, top: 138, bottom: above - 10 },
  };
  const curves: CurvesLayout = tall
    ? { width, height: 162, left: 16, right: width - 16, top: 38, compact: true }
    : {
        width: width - inset - 8,
        height: 322,
        left: 172,
        right: width - inset - 167,
        top: 29,
        compact: false,
      };
  const signs: SignRoom = {
    width: sign[0],
    height: sign[1],
    left: 8,
    right: width - 8,
    top: tall ? 140 : 76,
    taken: tall
      ? []
      : [
          [0, 0, roomy ? 440 : 370, above],
          [width - 200, 0, width, 124],
        ],
  };
  return { panel, above, inset, relief, curves, signs };
}

/** Where the lap is slow, and where it loses time to the computed reference. */
export function WhyView({ size, road, sceneRoad, lap, onView }: Props) {
  const words = useWords();
  const { text, number, signed } = words;
  const { width, height, tall } = size;
  const roomy = isRoomy(size);
  const boxes = useMemo(
    () => measures(width, height, tall, roomy),
    [width, height, tall, roomy],
  );
  const signCount = tall ? TALL.signs : WIDE.signs;
  const study = useMemo(
    () => studyLap(road.track, lap, road.reference, signCount),
    [road, lap, signCount],
  );
  const own = useMemo(() => new RecordedLap(lap, sceneRoad), [lap, sceneRoad]);

  // The view opens where most time is lost, or where the car left the road.
  const [scene] = useState(() => {
    const clock = new Clock();
    const [worst] = study.worst;
    const metre = !study.finished || worst === undefined ? study.end : placeOf(study, worst);
    clock.time = metre < study.end ? (study.own.time[metre] ?? 0) : own.end;
    clock.paused = true;
    const made = new RideScene(clock);
    made.marks = "fresh";
    return made;
  });
  const { clock } = scene;
  useClock(clock);

  const metreNow = useCallback(
    () => Math.min(study.end, Math.round(own.at(Math.min(clock.time, clock.end)).progress)),
    [own, clock, study],
  );
  const relief = useMemo(
    () => new ReliefScene(sceneRoad, study, boxes.relief),
    [sceneRoad, study, boxes],
  );
  const curves = useMemo(
    () => new CurvesPainter(study, words, boxes.curves),
    [study, words, boxes],
  );

  useLayoutEffect(() => {
    scene.setLayout(rideLayout("inset", boxes.inset, boxes.panel - 2));
    scene.road = sceneRoad;
    scene.rider = { lap: own, paint: RED };
    scene.rival =
      road.reference === null
        ? null
        : { lap: new RecordedLap(road.reference, sceneRoad), paint: BLUE };
    scene.measure = (pose) => sense(sceneRoad.track, liftPose(sceneRoad.placement, pose));
    clock.follow({ end: own.end, last: own.last });
    scene.refresh();
  }, [scene, clock, boxes, sceneRoad, own, road]);

  useLayoutEffect(() => {
    relief.onFrame = (seconds) => {
      // On a phone there is no view from behind the car that would move the clock.
      if (tall) clock.advance(seconds);
      const metre = metreNow();
      relief.metre = metre;
      curves.metre = metre;
      curves.section = sectionAt(study, metre);
    };
  }, [relief, curves, clock, study, metreNow, tall]);

  const signs = useMemo(() => {
    const anchors = study.worst.map((section) => relief.placeOf(placeOf(study, section)));
    const places = placeSigns(anchors, boxes.signs);
    return study.worst.flatMap((section, i) => {
      const place = places[i];
      return place === undefined ? [] : [{ section, place }];
    });
  }, [study, relief, boxes]);
  useLayoutEffect(() => {
    relief.signs = signs.map(({ place }) => place);
  }, [relief, signs]);

  const goTo = (metre: number) => {
    const seconds = study.own.time[Math.round(metre)];
    if (seconds !== undefined) clock.seek(metre >= study.end && !study.finished ? own.end : seconds);
  };
  const follow =
    (metreAt: (x: number, y: number) => number | null) =>
    (event: PointerEvent<HTMLCanvasElement>) => {
      if (event.type === "pointerdown") event.currentTarget.setPointerCapture(event.pointerId);
      else if (event.buttons === 0) return;
      const box = event.currentTarget.getBoundingClientRect();
      const metre = metreAt(event.clientX - box.left, event.clientY - box.top);
      if (metre !== null) goTo(metre);
    };
  const pick = follow((x, y) => relief.metreAt(x, y));
  const trace = follow((x) => curves.metreAt(x));

  const metre = metreNow();
  const section = sectionAt(study, metre);
  const hasLeft = lap.ending === "left_road" && metre >= study.end;
  const place = placeName(section);
  const shownMetre = number(hasLeft ? reached(lap) : metre);
  const facts = section === null ? [] : sectionFacts(words, section);
  const speeds = {
    metre: shownMetre,
    place,
    speed: number((study.own.speed[metre] ?? 0) * 3.6),
  };
  const spoken =
    study.reference === null
      ? fill(text.metreSpoken, speeds)
      : fill(text.metreSpokenReference, {
          ...speeds,
          reference: number((study.reference.speed[metre] ?? 0) * 3.6),
        });

  function placeName(part: Section | null): string {
    if (part === null) return text.straightOnly;
    if (part.reference === null) return bendName(words, part);
    return fill(text.bendLoss, {
      number: String(part.index + 1),
      time: signed(part.reference.loss, 2),
    });
  }

  const figure = whyFigure(words, study, lap);
  const headline = whyHeadline(words, study, lap, tall);
  const slider = (left: number, right: number, top: number) => (
    <input
      type="range"
      className="slider absolute"
      style={{ left: left - THUMB / 2, width: right - left + THUMB, top }}
      min={0}
      // The slider spans the whole lap like the curves, even if the car did not.
      max={Math.floor(study.length)}
      step={1}
      value={metre}
      aria-label={text.metreSlider}
      aria-valuetext={spoken}
      onChange={(event) => {
        goTo(Math.min(study.end, Number(event.target.value)));
      }}
    />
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
        onClick={() => {
          clock.toggle();
        }}
      >
        {clock.paused || clock.isOver ? text.playLap : text.pause}
      </button>
    </>
  );
  const facing = (
    <>
      <h2
        className={`wider font-bold ${tall ? "text-[17px]/[22px]" : "text-[21px]/[28px]"}`}
      >
        {hasLeft ? text.leftHere : place}
      </h2>
      {facts.map((fact) => (
        <p key={fact} className={`text-pretty ${tall ? "text-[14px]/[19px]" : "text-[15px]/[21px]"}`}>
          {fact}
        </p>
      ))}
    </>
  );
  const tabs = <Tabs view="why" low={tall} onView={onView} />;

  return (
    <div className="absolute inset-0 overflow-hidden">
      <Stage
        painter={relief}
        width={width}
        height={boxes.above}
        label={
          study.reference === null ? text.whyView : `${text.whyView} ${text.whyViewMissing}`
        }
        className="top-0 left-0 cursor-crosshair touch-pan-y"
        onPointerDown={pick}
        onPointerMove={pick}
      />
      {tall ? <TallTop /> : <WideTop tabs={tabs} />}
      <Title
        headline={headline}
        tall={tall}
        width={tall ? width - 40 : roomy ? 390 : 320}
        {...(tall ? { corner: { width: 116, height: 40 } } : {})}
      />
      <div className={`pointer-events-none absolute text-right ${tall ? "top-6 right-5" : "top-7 right-10"}`}>
        <p className={`figure ${tall ? "text-[32px]/[38px]" : "text-[54px]/[56px]"}`}>
          {figure.value}
          <span className={`figure-unit ${tall ? "text-[14px]/[18px]" : "text-[18px]/[24px]"}`}> {text.timeUnit}</span>
        </p>
        <p className={tall ? "text-[13px]/[17px]" : "mt-1.5 text-[16px]/[22px]"}>{figure.label}</p>
      </div>
      {!tall && <Legend lap={lap} reference={road.reference} bottom={boxes.panel + (roomy ? 38 : 12)} />}
      {signs.map(({ section: marked, place: { x, y } }) => (
        <button
          key={marked.index}
          type="button"
          className="sign"
          aria-pressed={marked.index === section?.index}
          style={{ left: x, top: y, width: boxes.signs.width, height: boxes.signs.height }}
          onClick={() => {
            goTo(placeOf(study, marked));
          }}
        >
          <span
            className={`wider block font-bold tabular-nums ${roomy ? "text-[20px]/[25px]" : "text-[16px]/[21px]"}`}
          >
            {marked.reference === null
              ? `${number(marked.own.slowest)} ${text.speedUnit}`
              : `${signed(marked.reference.loss, 2)} ${text.timeUnit}`}
          </span>
          <span className={`block ${roomy ? "text-[14px]/[18px]" : "text-[13px]/[17px]"}`}>
            {bendName(words, marked)}
          </span>
        </button>
      ))}
      <div
        className="absolute inset-x-0 bottom-0 border-t-2 border-ink bg-salt"
        style={{ height: boxes.panel }}
      >
        {tall && <div className="absolute inset-x-4 top-1.5">{facing}</div>}
        <Stage
          painter={curves}
          width={boxes.curves.width}
          height={boxes.curves.height}
          label={text.chartsName}
          className={`left-0 cursor-crosshair touch-pan-y ${tall ? "top-[72px]" : "top-0"}`}
          onPointerDown={trace}
          onPointerMove={trace}
        />
        {slider(boxes.curves.left, boxes.curves.right, tall ? 226 : 316)}
        {!tall && (
          <p
            className="absolute top-[327px] text-[15px]/[22px] font-semibold tabular-nums"
            style={{ left: boxes.curves.right + 25 }}
          >
            {fill(text.metreShown, { metre: shownMetre })}
          </p>
        )}
        {tall ? (
          <div className="absolute inset-x-4 bottom-2">
            <div className="button-row flex gap-2">{buttons}</div>
            {tabs}
          </div>
        ) : (
          <>
            <div className="absolute bottom-3.5 left-10 flex gap-2.5">{buttons}</div>
            <div className="absolute top-0 right-0" style={{ width: boxes.inset, height: boxes.panel - 2 }}>
              <Stage
                painter={scene}
                width={boxes.inset}
                height={boxes.panel - 2}
                label={text.placeView}
                className="top-0 left-0"
              />
              <div className="pointer-events-none absolute inset-x-[22px] top-3">{facing}</div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

interface LegendProps {
  readonly lap: Recording;
  readonly reference: Recording | null;
  readonly bottom: number;
}

function Legend({ lap, reference, bottom }: LegendProps) {
  const { text, number } = useWords();
  const time = (message: string, recording: Recording) =>
    fill(message, { time: number(recording.time, 1) });
  const entries = [
    ["h-1 bg-car", lap.ending === "finished" ? time(text.ownLap, lap) : text.ownSpeed],
    ...(reference === null
      ? []
      : ([
          ["h-1 bg-reference", time(text.referenceLap, reference)],
          ["h-3 bg-missing", text.missingSpeed],
        ] as const)),
  ] as const;
  return (
    <div className="pointer-events-none absolute left-10 text-[15px]/[22px]" style={{ bottom }}>
      <p>{text.wallIsSpeed}</p>
      <ul>
        {entries.map(([mark, name]) => (
          <li key={name} className="mt-1 flex items-center gap-[7px]">
            <span className={`w-[22px] ${mark}`} />
            {name}
          </li>
        ))}
      </ul>
    </div>
  );
}
