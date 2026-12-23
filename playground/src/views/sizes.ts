/** Sizes that the canvas and the elements over it have to agree on. */

import type { PageSize } from "../hooks/use-page-size.ts";
import type { MiniMap } from "../scene/layout.ts";
import { clamp } from "../scene/maths.ts";
import type { View } from "./Header.tsx";

/** From this width on, the page has the sizes of the design. */
const ROOMY = 1200;
/** Below this height a phone gets a smaller map and a smaller drawing area. */
const SHORT = 720;

export const isRoomy = ({ width }: PageSize): boolean => width >= ROOMY;

/** The smallest heights at which nothing overlaps. A lower window scrolls. */
const LOWEST = {
  wide: { ride: 560, why: 740, learn: 560 },
  tall: { ride: 600, why: 704, learn: 560 },
} as const;

/** The size that a view gets in the window. */
export const sizeFor = (size: PageSize, view: View): PageSize => ({
  ...size,
  height: Math.max(size.height, LOWEST[size.tall ? "tall" : "wide"][view]),
});

export function miniMapFor(size: PageSize): MiniMap {
  if (size.tall) {
    return size.height < SHORT
      ? { right: 20, top: 24, width: 74, height: 100, line: 4 }
      : { right: 20, top: 24, width: 96, height: 128, line: 5 };
  }
  if (isRoomy(size)) return { right: 40, top: 26, width: 208, height: 120, line: 7 };
  return { right: 40, top: 26, width: 150, height: 96, line: 5 };
}

/** Height of the panel on a phone without its drawing area. */
export const RIDE_PANEL = 215;

/** Distance of the figures from the right edge: they stand beside the small map. */
export function figuresRight(size: PageSize): number {
  const map = miniMapFor(size);
  return map.right + map.width + (isRoomy(size) ? 36 : 24);
}

/** The drawing area has the shape of the page, because it shows the same ground. */
export function padSize(size: PageSize): { width: number; height: number } {
  if (size.tall) return { width: size.width - 32, height: size.height < SHORT ? 74 : 100 };
  const width = Math.min(368, size.width * 0.3, (size.height * 0.3 * size.width) / size.height);
  return { width: Math.round(width), height: Math.round((width * size.height) / size.width) };
}

/** On a narrow page the figures move below the line with the views. */
export const figuresTop = (size: PageSize): number => (isRoomy(size) ? 28 : 74);

/** Room for the title before the figures begin. */
export const titleWidth = (size: PageSize): number =>
  size.tall
    ? size.width - 20 - miniMapFor(size).width - 34
    : clamp(size.width - figuresRight(size) - 40 - (isRoomy(size) ? 350 : 300), 240, 560);
