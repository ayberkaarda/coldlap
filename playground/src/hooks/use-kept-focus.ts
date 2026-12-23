import { useEffect, useRef, type RefObject } from "react";

/**
 * A pressed button can disappear together with its controls. The focus then moves to the element
 * with `data-first` in the new ones, so that a keyboard user does not start again at the top.
 */
export function useKeptFocus(place: string): RefObject<HTMLDivElement | null> {
  const root = useRef<HTMLDivElement>(null);
  const shown = useRef(place);
  useEffect(() => {
    if (shown.current === place) return;
    shown.current = place;
    const active = document.activeElement;
    if (active !== null && active !== document.body) return;
    root.current?.querySelector<HTMLElement>("[data-first]")?.focus({ preventScroll: true });
  }, [place]);
  return root;
}
