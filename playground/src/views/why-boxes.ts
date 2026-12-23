/** Where the parts of the view that explains the lap stand, in pixels. */

import type { PageSize } from "../hooks/use-page-size.ts";
import type { CurvesLayout } from "../scene/curves.ts";
import type { ReliefLayout } from "../scene/relief.ts";
import type { SignRoom } from "../scene/signs.ts";
import { isRoomy } from "./sizes.ts";

const WIDE = { panel: 422, signs: 4, sign: [104, 50] } as const;
const TALL = { panel: 374, signs: 3, sign: [82, 44] } as const;

/** Boxes of the page in pixels: the picture above, the curves and the slider below. */
export function whyBoxes(size: PageSize) {
  const { width, height, tall } = size;
  const roomy = isRoomy(size);
  const { panel, signs: signCount } = tall ? TALL : WIDE;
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
    top: tall ? 146 : 76,
    bottom: above - 6,
    taken: tall
      ? []
      : [
          [0, 0, roomy ? 440 : 370, above],
          [width - 200, 0, width, 124],
        ],
  };
  return { panel, signCount, above, inset, relief, curves, signs };
}
