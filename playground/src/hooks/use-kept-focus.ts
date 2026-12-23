import { useEffect, useRef, type RefObject } from "react";

/**
 * A pressed button can disappear together with its controls. The focus then moves to the element
 * that `selector` finds in the new ones, so that a keyboard user does not start again at the top.
 */
export function useKeptFocus<Shown extends HTMLElement>(
  place: string,
  selector = "[data-first]",
): RefObject<Shown | null> {
  const root = useRef<Shown>(null);
  const shown = useRef(place);
  useEffect(() => {
    if (shown.current === place) return;
    shown.current = place;
    const active = document.activeElement;
    if (active !== null && active !== document.body) return;
    root.current?.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true });
  }, [place, selector]);
  return root;
}
