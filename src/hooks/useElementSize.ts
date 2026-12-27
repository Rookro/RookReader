import { debounce } from "@mui/material";
import { type RefObject, useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";

/** The size of an element's box, in CSS pixels. */
export interface ElementSize {
  /** The width; 0 until the element has been measured. */
  width: number;
  /** The height; 0 until the element has been measured. */
  height: number;
}

const EMPTY: ElementSize = { width: 0, height: 0 };

/** Which axes must be above 0 for a measured size to be used. */
export type ElementSizeRequirement = "both" | "height";

/**
 * Measures an element before the browser paints, then follows its resizes.
 *
 * The first measurement happens in a layout effect, so the first render that can use the
 * size already has it. Later changes come from a `ResizeObserver`: immediately for the first
 * 200 ms the element is visible, debounced after that. A size with an axis of 0 that
 * `requires` needs (a hidden element) is ignored.
 *
 * The element must have no padding and no border: the first size is of its border box, later ones
 * are of its content box.
 *
 * @param ref - The element to measure.
 * @param debounceMs - How long later changes are debounced. Defaults to 100 ms.
 * @param enabled - Whether to measure. While `false`, nothing is observed and the size is
 * empty, so a size taken before the layout became ready is never reused. Defaults to `true`.
 * @param requires - Which axes must be above 0: `"height"` also uses a size whose width is 0,
 * such as a side pane collapsed to no width. Defaults to `"both"`.
 * @returns The element's size.
 */
export function useElementSize(
  ref: RefObject<HTMLElement | null>,
  debounceMs = 100,
  enabled = true,
  requires: ElementSizeRequirement = "both",
): ElementSize {
  const [size, setSize] = useState<ElementSize>(EMPTY);
  // What was last handed to React: a new element of the same size must not cost a render.
  const shown = useRef(EMPTY);

  const show = useCallback((next: ElementSize) => {
    if (next.width !== shown.current.width || next.height !== shown.current.height) {
      shown.current = next;
      setSize(next);
    }
  }, []);
  const debouncedShow = useMemo(() => debounce(show, debounceMs), [show, debounceMs]);

  useLayoutEffect(() => {
    if (!enabled) {
      shown.current = EMPTY;
      setSize(EMPTY);
      return;
    }
    const element = ref.current;
    if (!element) {
      return;
    }

    let previous = EMPTY;
    let visibleTime = 0;

    const accept = (width: number, height: number) => {
      if (
        height <= 0 ||
        (requires === "both" && width <= 0) ||
        (width === previous.width && height === previous.height)
      ) {
        return;
      }
      const now = performance.now();
      if (previous === EMPTY) {
        visibleTime = now;
      }
      if (now - visibleTime < 200) {
        debouncedShow.clear();
        show({ width, height });
      } else {
        debouncedShow({ width, height });
      }
      previous = { width, height };
    };

    const rect = element.getBoundingClientRect();
    accept(rect.width, rect.height);

    const observer = new ResizeObserver((entries) => {
      const rectangle = entries[0]?.contentRect;
      if (rectangle) {
        accept(rectangle.width, rectangle.height);
      }
    });
    observer.observe(element);

    return () => {
      observer.disconnect();
      debouncedShow.clear();
    };
  }, [ref, show, debouncedShow, enabled, requires]);

  return size;
}
