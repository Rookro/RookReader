import { debounce } from "@mui/material";
import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  deviceArea,
  HALF_SLOT_WIDTH_VAR,
  HALF_WIDTH,
  SLOT_HEIGHT_VAR,
  slotRect,
  WHOLE_SLOT_WIDTH_VAR,
  WHOLE_WIDTH,
} from "../utils/pageSlots";
import { currentDevicePixelRatio, watchDevicePixelRatio } from "../utils/watchDevicePixelRatio";

/** How long a resize settles before it is reported. */
const DEBOUNCE_MS = 150;

/** The reader area in device pixels. */
export interface DisplaySize {
  /** The reader area's width. */
  width: number;
  /** The reader area's height. */
  height: number;
}

/** The size of a viewer that has not measured itself yet. */
export const UNMEASURED: DisplaySize = { width: 0, height: 0 };

/**
 * Measures the element the pages are drawn into, in device pixels.
 *
 * Separate from {@link useElementSize}, which reports CSS pixels and is shared with the
 * bookshelf: it is device pixels that decide whether the browser has to scale a page.
 *
 * The whole area, in two-page view too: each page's own box is derived from it by the
 * slot it is drawn into (`slotBox`). On every non-zero measurement (resize or DPR change),
 * the hook also writes the live whole-device-pixel slot CSS dimensions to
 * {@link WHOLE_SLOT_WIDTH_VAR}, {@link HALF_SLOT_WIDTH_VAR}, and {@link SLOT_HEIGHT_VAR}
 * directly on `ref.current`, so slots track layout changes on the same frame without
 * triggering React re-renders while backend requests remain debounced.
 *
 * Invariant: `ResizeObserver` observes the outer reader container, not the child slots
 * that consume those CSS custom properties, so updating them never causes a resize
 * observer loop.
 *
 * @param ref The reader area to observe.
 * @param debounceMs How long a resize settles before it is reported.
 * @returns The viewport, or {@link UNMEASURED} before the first measurement.
 */
export function useDisplaySize(
  ref: RefObject<HTMLElement | null>,
  debounceMs = DEBOUNCE_MS,
): DisplaySize {
  const [size, setSize] = useState<DisplaySize>(UNMEASURED);

  // Same size, same object: every consumer of this hook reloads the book when it
  // changes, so a measurement that lands on the size already reported must not be a new
  // object. It is also what keeps this hook from looping if it is handed a fresh ref
  // each render.
  const report = useCallback((next: DisplaySize) => {
    setSize((current) =>
      current.width === next.width && current.height === next.height ? current : next,
    );
  }, []);

  const update = useMemo(() => debounce(report, debounceMs), [report, debounceMs]);
  const measured = useRef(false);

  useEffect(() => {
    const element = ref.current;
    if (!element) {
      return;
    }

    const record = () => {
      const ratio = currentDevicePixelRatio();
      const rect = element.getBoundingClientRect();
      const next = deviceArea(rect, ratio);
      // A hidden element measures zero — the reader behind the bookshelf is display: none —
      // and a sub-half-device-pixel box rounds to zero too: neither is a size to render at
      // or publish into the live CSS slot width.
      if (next.width === 0 || next.height === 0) {
        return;
      }

      const setCssVar = (name: string, value: string) => {
        if (element.style.getPropertyValue(name) !== value) {
          element.style.setProperty(name, value);
        }
      };

      const whole = slotRect({ left: 0, width: WHOLE_WIDTH }, rect, ratio);
      const half = slotRect({ left: 0, width: HALF_WIDTH }, rect, ratio);
      setCssVar(WHOLE_SLOT_WIDTH_VAR, `${whole.width}px`);
      setCssVar(HALF_SLOT_WIDTH_VAR, `${half.width}px`);
      setCssVar(SLOT_HEIGHT_VAR, `${whole.height}px`);

      // The first non-zero measurement decides what the first page is rendered at, and the
      // viewer waits for it before asking for anything, so it is not debounced. Every later
      // one is a resize and settles like one — a scale-factor change included, since the OS
      // resizes the window with it and the two must land as one report, not two reloads.
      if (measured.current) {
        update(next);
      } else {
        measured.current = true;
        report(next);
      }
    };

    record();

    const observer = new ResizeObserver(record);
    observer.observe(element);

    // Moving the window to a display with a different scale factor changes the device
    // pixels behind an unchanged CSS box, which no ResizeObserver reports.
    const stopWatchingDpr = watchDevicePixelRatio(record);

    // Leave HALF_SLOT_WIDTH_VAR on `element` across cleanup so StrictMode re-mounts and
    // effect re-runs while hidden do not revert spread slots to 50%.
    return () => {
      observer.disconnect();
      stopWatchingDpr();
      update.clear();
    };
  }, [ref, report, update]);

  return size;
}
