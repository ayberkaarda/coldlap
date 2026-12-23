import { useRef } from "react";
import { keyMove, type Point } from "../draw/control-points.ts";
import { fill } from "../words/format.ts";
import { useWords } from "./words.ts";

interface Props {
  /** Places in pixels of the page. */
  readonly points: readonly Point[];
  /** Moves a point by metres. */
  readonly onNudge: (index: number, by: Point) => void;
  /** Moves a point to a place in pixels of the page. */
  readonly onDrag: (index: number, to: Point) => void;
  readonly onGo: () => void;
}

/** The movable points of a road. Each one is a button, so the keyboard reaches it. */
export function ControlPoints({ points, onNudge, onDrag, onGo }: Props) {
  const { text } = useWords();
  const dragged = useRef<number | null>(null);
  return points.map(({ x, y }, index) => (
    <button
      // The points keep their order.
      key={index}
      type="button"
      className="control-point"
      style={{ left: x, top: y }}
      aria-label={fill(text.pointName, { number: String(index + 1) })}
      {...(index === 0 ? { "data-first": true } : {})}
      onKeyDown={(event) => {
        const by = keyMove(event.key, event.shiftKey);
        if (by === null && event.key !== "Enter") return;
        event.preventDefault();
        if (by === null) onGo();
        else onNudge(index, by);
      }}
      onPointerDown={(event) => {
        event.preventDefault();
        event.currentTarget.focus();
        event.currentTarget.setPointerCapture(event.pointerId);
        dragged.current = index;
      }}
      onPointerMove={(event) => {
        if (dragged.current !== index) return;
        const parent = event.currentTarget.offsetParent?.getBoundingClientRect();
        onDrag(index, {
          x: event.clientX - (parent?.left ?? 0),
          y: event.clientY - (parent?.top ?? 0),
        });
      }}
      onPointerUp={() => {
        dragged.current = null;
      }}
      onPointerCancel={() => {
        dragged.current = null;
      }}
    />
  ));
}
