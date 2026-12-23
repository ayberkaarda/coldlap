import type { ReactNode } from "react";
import type { Headline } from "../words/ride.ts";
import { useWords } from "./words.ts";

export type View = "ride" | "why" | "learn";

const VIEWS = [
  ["ride", "screenRide"],
  ["why", "screenWhy"],
  ["learn", "screenLearn"],
] as const;

interface TabsProps {
  readonly view: View;
  readonly low?: boolean;
  readonly onView: (view: View) => void;
}

/** The three views. On a phone they lie at the bottom, in reach of the thumb. */
export function Tabs({ view, low = false, onView }: TabsProps) {
  const { text } = useWords();
  return (
    <nav
      aria-label={text.screens}
      className={low ? "mx-1 mt-2 flex justify-between border-t border-[#b9c2c5]" : "flex gap-[26px]"}
    >
      {VIEWS.map(([name, label]) => (
        <button
          key={name}
          type="button"
          aria-current={view === name ? "page" : undefined}
          className={`tab ${low ? "tab-low min-w-15 text-[15px]" : ""}`}
          onClick={() => {
            onView(name);
          }}
        >
          {text[label]}
        </button>
      ))}
    </nav>
  );
}

export function LanguageButton() {
  const { text, locale, changeLocale } = useWords();
  return (
    <button
      type="button"
      lang={locale === "tr" ? "en" : "tr"}
      className="tab pointer-events-auto text-[15px]"
      onClick={changeLocale}
    >
      {text.otherLanguage}
    </button>
  );
}

interface WideTopProps {
  readonly tabs: ReactNode;
}

/** Name, views and language in one line at the top of a wide page. */
export function WideTop({ tabs }: WideTopProps) {
  const { text } = useWords();
  return (
    <div className="absolute top-5 left-10 flex items-center">
      <p className="brand mr-7 text-[17px]">{text.name}</p>
      {tabs}
      <span className={tabs ? "ml-8" : ""}>
        <LanguageButton />
      </span>
    </div>
  );
}

export function TallTop() {
  const { text } = useWords();
  return (
    <div className="absolute top-2 left-5 flex items-center">
      <p className="brand mr-4 text-[15px]">{text.name}</p>
      <LanguageButton />
    </div>
  );
}

interface TitleProps {
  readonly headline: Headline;
  readonly tall: boolean;
  readonly width: number;
  /** The text stands on the map and gets a soft light edge, as the names on a printed map. */
  readonly onMap?: boolean;
  /** Screen readers announce a new text. Not wanted for texts that change by themselves. */
  readonly live?: boolean;
  /** Free space in the upper right corner that the text flows around. */
  readonly corner?: { readonly width: number; readonly height: number };
  /** Keeps room for a title of two lines and three lines of text, so that `children` stay in place. */
  readonly long?: boolean;
  /** Stands below the text, and never higher than on a page with two lines of text. */
  readonly children?: ReactNode;
}

export function Title({ headline, tall, width, onMap = false, live = false, long = false, corner, children }: TitleProps) {
  const place = tall ? "top-[46px] left-5" : "top-[78px] left-10";
  return (
    <div
      className={`pointer-events-none absolute ${place} ${onMap ? "map-label" : ""}`}
      style={{ maxWidth: width }}
    >
      <div aria-live={live ? "polite" : "off"} className={children ? `${long ? "min-h-[130px]" : "min-h-[110px]"} pb-3.5` : ""}>
        {corner !== undefined && <div className="float-right" style={corner} />}
        <h1 className={`headline ${tall ? "text-[22px]/[26px]" : "text-[30px]/[36px]"}`}>
          {headline.title}
        </h1>
        <p className={`text-pretty ${tall ? "mt-1 text-[15px]/[20px]" : "mt-1.5 text-[17px]/[25px]"}`}>
          {headline.text}
        </p>
      </div>
      {children}
    </div>
  );
}

interface FiguresProps {
  readonly speed: number;
  readonly time: number;
  readonly small: boolean;
}

/** Speed and time, the two numbers that change all the time. */
export function Figures({ speed, time, small }: FiguresProps) {
  const { text, number } = useWords();
  const size = small ? "text-[40px]/[42px] gap-[22px]" : "text-[54px]/[56px] gap-[34px]";
  const unit = `figure-unit ${small ? "text-[15px]/[20px]" : "text-[18px]/[24px]"}`;
  return (
    <div className={`figure flex items-baseline ${size}`}>
      <span>
        {number(speed * 3.6)}
        <span className={unit}> {text.speedUnit}</span>
      </span>
      <span className={small ? "" : "min-w-[150px] text-right"}>
        {number(time, 1)}
        <span className={unit}> {text.timeUnit}</span>
      </span>
    </div>
  );
}

interface StepsProps {
  readonly onStep: (seconds: number) => void;
}

/** One second back or ahead, while the picture stands still. */
export function StepButtons({ onStep }: StepsProps) {
  const { text } = useWords();
  return (
    <>
      <button
        type="button"
        className="button button-quiet button-step"
        aria-label={text.stepBackName}
        onClick={() => {
          onStep(-1);
        }}
      >
        {text.stepBack}
      </button>
      <button
        type="button"
        className="button button-quiet button-step"
        aria-label={text.stepAheadName}
        onClick={() => {
          onStep(1);
        }}
      >
        {text.stepAhead}
      </button>
    </>
  );
}

