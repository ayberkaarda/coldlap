import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { StrokeBuilder } from "../draw/stroke.ts";
import { PadPainter } from "../scene/pad.ts";
import { Stage } from "./Stage.tsx";
import { useWords } from "./words.ts";

interface PadProps {
  readonly width: number;
  readonly height: number;
  /** Pixels per metre, so that the pad shows the same ground as the large map. */
  readonly scale: number;
  /** Gets the stroke and the place of this area on the page. */
  readonly onStroke: (stroke: Float64Array, box: DOMRect) => void;
  readonly paused: boolean;
  /** Called for a tap, which is too short to be a road. */
  readonly onTap: () => void;
}

/** Shorter lines, in metres, are a tap. */
const SHORTEST = 14;

function usePaused(painter: PadPainter, paused: boolean): void {
  useEffect(() => {
    painter.paused = paused;
  }, [painter, paused]);
}

/** The small drawing area of the wide page. What is drawn here is the road. */
export function Pad({ width, height, scale, paused, onStroke, onTap }: PadProps) {
  const { text } = useWords();
  const painter = useMemo(() => new PadPainter(scale, width, height), [scale, width, height]);
  usePaused(painter, paused);
  const stroke = useRef<StrokeBuilder | null>(null);
  const [drawing, setDrawing] = useState(false);

  const add = (event: PointerEvent<HTMLCanvasElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = Math.min(width, Math.max(0, event.clientX - box.left));
    const y = Math.min(height, Math.max(0, event.clientY - box.top));
    stroke.current?.add(...painter.toGround(x, y));
    painter.setStroke(stroke.current?.points ?? null);
  };

  return (
    <div className="sheet relative" style={{ width, height }}>
      <Stage
        painter={painter}
        width={width}
        height={height}
        label={text.padName}
        className="top-0 left-0 cursor-crosshair touch-none"
        onPointerDown={(event) => {
          if (event.button > 0) return;
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          stroke.current = new StrokeBuilder(0.5);
          setDrawing(true);
          add(event);
        }}
        onPointerMove={(event) => {
          if (stroke.current !== null) add(event);
        }}
        onPointerUp={(event) => {
          const drawn = stroke.current;
          if (drawn === null) return;
          stroke.current = null;
          setDrawing(false);
          painter.setStroke(null);
          if (drawn.length < SHORTEST) onTap();
          else onStroke(drawn.points, event.currentTarget.getBoundingClientRect());
        }}
      />
      {drawing ? (
        <p className="pointer-events-none absolute inset-x-0 bottom-1 text-center text-[15px]/[22px] font-semibold">
          <span className="bg-[#f1f1ed] px-1.5 py-0.5">{text.release}</span>
        </p>
      ) : (
        <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
          <p className="wider text-[23px]/[28px] font-bold">
            {text.padTitle}
          </p>
          <p className="text-[15px]/[22px]">{text.padText}</p>
        </div>
      )}
    </div>
  );
}

interface PadButtonProps {
  readonly width: number;
  readonly height: number;
  readonly paused: boolean;
  readonly onOpen: () => void;
}

/** On a phone the area is too small for a finger, so it opens the large map. */
export function PadButton({ width, height, paused, onOpen }: PadButtonProps) {
  const { text } = useWords();
  const painter = useMemo(() => new PadPainter(4, width, height), [width, height]);
  usePaused(painter, paused);
  return (
    <div className="sheet relative" style={{ width, height }}>
      <div aria-hidden="true">
        <Stage painter={painter} width={width} height={height} label="" className="top-0 left-0" />
      </div>
      <button
        type="button"
        className="absolute inset-0 w-full text-[21px]/[26px] font-bold focus-visible:-outline-offset-6"
        onClick={onOpen}
      >
        {text.padTouchTitle}
        <span className="block text-[14px]/[20px] font-medium">{text.padTouchText}</span>
      </button>
    </div>
  );
}
