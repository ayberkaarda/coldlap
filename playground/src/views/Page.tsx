import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useKeptFocus } from "../hooks/use-kept-focus.ts";
import { usePageSize } from "../hooks/use-page-size.ts";
import { Clock } from "../scene/clock.ts";
import { prefersStill } from "../scene/maths.ts";
import { centred } from "../scene/placement.ts";
import { RideScene } from "../scene/ride.ts";
import { SceneRoad } from "../scene/road.ts";
import type { Playground } from "../state/playground.ts";
import type { View } from "./Header.tsx";
import { TallTop, Title, WideTop } from "./Header.tsx";
import { LearnView } from "./LearnView.tsx";
import { RaceView } from "./RaceView.tsx";
import { RideView } from "./RideView.tsx";
import { Notice } from "./ShareButton.tsx";
import { sizeFor } from "./sizes.ts";
import { WhyView } from "./WhyView.tsx";
import { useWords } from "./words.ts";

/** Without motion the page opens on this moment of the lap, in seconds. */
const STILL_MOMENT = 6;
const NOTICE_TIME = 7000;

const hash = () => location.hash.slice(1);

function openingScene(): RideScene {
  const clock = new Clock();
  if (prefersStill()) {
    clock.paused = true;
    clock.time = STILL_MOMENT;
  }
  return new RideScene(clock);
}

/** Chooses the view, and keeps the picture of the ride while another one is open. */
export function Page({ playground }: { readonly playground: Playground }) {
  const { text } = useWords();
  const state = useSyncExternalStore(playground.subscribe, playground.state);
  const pageSize = usePageSize();
  const [view, setView] = useState<View | "race">("ride");
  const [scene] = useState(openingScene);
  const { road, lap, badLink } = state;
  const [noticed, setNoticed] = useState(false);

  useEffect(() => {
    void playground.start(hash());
    const follow = () => {
      if (hash() === "") return;
      if (playground.openShared(hash())) setView("ride");
      else setNoticed(false);
    };
    window.addEventListener("hashchange", follow);
    return () => {
      window.removeEventListener("hashchange", follow);
    };
  }, [playground]);

  useEffect(() => {
    if (!badLink || noticed) return;
    const timer = setTimeout(() => {
      setNoticed(true);
    }, NOTICE_TIME);
    return () => {
      clearTimeout(timer);
    };
  }, [badLink, noticed]);

  const root = useKeptFocus<HTMLElement>(view, '[aria-current="page"]');
  const { tall } = pageSize;
  const sceneRoad = useMemo(
    () =>
      road === null
        ? null
        : new SceneRoad(road.track, road.placement ?? centred(road.track, !tall)),
    [road, tall],
  );
  const endRace = useCallback(() => {
    setView("ride");
  }, []);

  const size = sizeFor(pageSize, view === "race" ? "ride" : view);
  const page = road !== null && sceneRoad !== null && {
    size,
    playground,
    state,
    road,
    sceneRoad,
    onView: setView,
  };
  // Without a lap there is nothing to explain yet, so the ride stays until the lap is there.
  const content = () => {
    if (page === false) {
      const headline = { title: text.exampleTitle, text: state.failed ? "" : text.preparing };
      return (
        <>
          {tall ? <TallTop /> : <WideTop tabs={null} />}
          <Title headline={headline} tall={tall} width={Math.min(560, size.width - 40)} />
        </>
      );
    }
    if (view === "learn") return <LearnView key={page.road.id} {...page} />;
    if (view === "why" && lap !== null) return <WhyView key={page.road.id} {...page} lap={lap} />;
    if (view === "race" && lap !== null) {
      return <RaceView key={page.road.id} {...page} rival={lap} onEnd={endRace} />;
    }
    return (
      <RideView
        {...page}
        scene={scene}
        onRace={() => {
          setView("race");
        }}
      />
    );
  };

  return (
    <main ref={root} className="relative overflow-hidden bg-sky" style={{ height: size.height }}>
      {content()}
      <Notice>{badLink && !noticed ? text.badLink : null}</Notice>
      {state.failed && (
        <div
          role="alert"
          className="absolute inset-x-4 top-1/3 z-10 mx-auto flex max-w-md flex-wrap items-center justify-between gap-3 rounded border-2 border-ink bg-salt p-4"
        >
          <p className="text-[16px]/[22px] font-semibold">{text.loadFailed}</p>
          <button
            type="button"
            className="button"
            onClick={() => {
              void playground.retry(hash());
            }}
          >
            {text.tryAgain}
          </button>
        </div>
      )}
    </main>
  );
}
