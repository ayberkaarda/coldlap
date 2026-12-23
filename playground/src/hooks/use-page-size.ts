import { useEffect, useState } from "react";

export interface PageSize {
  readonly width: number;
  readonly height: number;
  /** The layout for a phone that is held upright. */
  readonly tall: boolean;
}

const TALL_BELOW = 720;

function measure(): PageSize {
  const width = document.documentElement.clientWidth || window.innerWidth;
  const height = window.innerHeight;
  return { width, height, tall: width < TALL_BELOW && height > width * 0.8 };
}

export function usePageSize(): PageSize {
  const [size, setSize] = useState(measure);
  useEffect(() => {
    const update = () => {
      setSize((old) => {
        const now = measure();
        return old.width === now.width && old.height === now.height ? old : now;
      });
    };
    update();
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("resize", update);
    };
  }, []);
  return size;
}
