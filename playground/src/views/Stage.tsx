import { useEffect, useRef, type PointerEvent, type Ref } from "react";
import { detailControl } from "../scene/detail.ts";
import type { Painter } from "../scene/painter.ts";

interface Props {
  readonly painter: Painter;
  readonly width: number;
  readonly height: number;
  readonly label: string;
  readonly className?: string;
  readonly canvas?: Ref<HTMLCanvasElement>;
  readonly onPointerDown?: (event: PointerEvent<HTMLCanvasElement>) => void;
  readonly onPointerMove?: (event: PointerEvent<HTMLCanvasElement>) => void;
  readonly onPointerUp?: (event: PointerEvent<HTMLCanvasElement>) => void;
}

/** A longer pause between two frames, for example in a hidden tab, counts as this many seconds. */
const LONGEST_FRAME = 0.05;

/** A canvas that follows a painter. It paints only when the picture has changed. */
export function Stage({ painter, width, height, label, className = "", canvas, ...pointer }: Props) {
  const own = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const element = own.current;
    const c = element?.getContext("2d", { alpha: true });
    if (element === null || c === null || c === undefined) return;
    let frame = 0;
    let before = performance.now();
    let painted: string | null = null;
    let density = 1;

    const fit = () => {
      density = painter.adapts
        ? detailControl.density(painter.sharpest)
        : Math.min(painter.sharpest, Math.max(1, devicePixelRatio || 1));
      element.width = Math.round(width * density);
      element.height = Math.round(height * density);
      painter.resize(width, height, density);
      painted = null;
    };
    const next = (now: number) => {
      frame = requestAnimationFrame(next);
      const seconds = Math.min(LONGEST_FRAME, Math.max(0, (now - before) / 1000));
      before = now;
      painter.update(seconds);
      const signature = painter.signature();
      if (signature !== null && signature === painted) {
        if (painter.adapts) detailControl.pause();
        return;
      }
      if (painter.adapts && detailControl.measure(now)) fit();
      painted = signature;
      c.setTransform(density, 0, 0, density, 0, 0);
      painter.paint(c);
    };
    fit();
    frame = requestAnimationFrame(next);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [painter, width, height]);

  return (
    <canvas
      ref={(element) => {
        own.current = element;
        if (typeof canvas === "function") canvas(element);
        else if (canvas) canvas.current = element;
      }}
      role="img"
      aria-label={label}
      className={`absolute block ${className}`}
      style={{ width, height }}
      {...pointer}
      onPointerCancel={pointer.onPointerUp}
    />
  );
}
