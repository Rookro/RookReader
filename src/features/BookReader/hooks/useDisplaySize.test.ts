import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  HALF_SLOT_WIDTH_VAR,
  HALF_WIDTH,
  SLOT_HEIGHT_VAR,
  slotBox,
  WHOLE_SLOT_WIDTH_VAR,
} from "../utils/pageSlots";
import { useDisplaySize } from "./useDisplaySize";

/** The observer callbacks ResizeObserver was constructed with, newest last. */
let observerCallbacks: ResizeObserverCallback[] = [];
let disconnectCount = 0;

/** The listeners the hook attached to the `dppx` media query, by the query it matched on. */
let mediaListeners: Array<{ query: string; listener: () => void }> = [];

/** An element reporting a fixed CSS box, fractional as a laid-out box can be. */
const element = (width: number, height: number): HTMLElement => {
  const node = document.createElement("div");
  Object.assign(node, { getBoundingClientRect: () => ({ width, height }) });
  return node;
};

/** A ref holding that element, stable across renders as `useRef` is. */
const refTo = (width: number, height: number): { current: HTMLElement | null } => ({
  current: element(width, height),
});

/** Resizes the observed element in place, which is what a real resize does. */
const resize = (ref: { current: HTMLElement | null }, width: number, height: number) => {
  Object.assign(ref.current as HTMLElement, { getBoundingClientRect: () => ({ width, height }) });
};

describe("useDisplaySize", () => {
  beforeEach(() => {
    observerCallbacks = [];
    disconnectCount = 0;
    mediaListeners = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: ResizeObserverCallback) {
          observerCallbacks.push(callback);
        }
        observe() {}
        disconnect() {
          disconnectCount += 1;
        }
        unobserve() {}
      },
    );
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: true,
      media: query,
      addEventListener: (_: string, listener: () => void) => {
        mediaListeners.push({ query, listener });
      },
      removeEventListener: () => {
        mediaListeners = mediaListeners.filter((entry) => entry.query !== query);
      },
    }));
    vi.stubGlobal("devicePixelRatio", 1);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("reports nothing until it has an element to measure", () => {
    const { result } = renderHook(() => useDisplaySize({ current: null }));
    expect(result.current).toEqual({ width: 0, height: 0 });
  });

  it("measures immediately, without waiting for the debounce", () => {
    // The first measurement decides what the first page is rendered at, and the viewer
    // holds every request until it arrives.
    const ref = refTo(1000, 1400);
    const { result } = renderHook(() => useDisplaySize(ref));
    expect(result.current).toEqual({ width: 1000, height: 1400 });
  });

  it("reports the box to the pixel, floored to fit inside the container", () => {
    const ref = refTo(999.6, 1399.5);
    const { result } = renderHook(() => useDisplaySize(ref));

    // A page rendered even a fraction of a pixel larger than its box is scaled by the
    // browser at a ratio just under 1, which on a screentone is a beat and at fractional
    // DPR causes asymmetric 1 px snapping between spread halves.
    expect(result.current).toEqual({ width: 999, height: 1399 });
  });

  it("measures in device pixels, not CSS pixels", () => {
    vi.stubGlobal("devicePixelRatio", 2);
    const ref = refTo(500, 700);
    const { result } = renderHook(() => useDisplaySize(ref));
    expect(result.current).toEqual({ width: 1000, height: 1400 });
  });

  it("falls back to a ratio of 1 when the browser reports none", () => {
    vi.stubGlobal("devicePixelRatio", 0);
    const ref = refTo(1000, 1400);
    const { result } = renderHook(() => useDisplaySize(ref));
    expect(result.current).toEqual({ width: 1000, height: 1400 });
  });

  it("debounces a resize", () => {
    vi.useFakeTimers();
    const ref = refTo(1000, 1400);
    const { result } = renderHook(() => useDisplaySize(ref, 150));

    resize(ref, 1200, 1400);
    act(() => {
      observerCallbacks.at(-1)?.([], {} as ResizeObserver);
    });
    // A window drag fires this on every frame; re-rendering every page at every
    // intermediate width is what the debounce is for.
    expect(result.current).toEqual({ width: 1000, height: 1400 });

    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(result.current).toEqual({ width: 1200, height: 1400 });
  });

  it("keeps the same object when a resize lands on the same size", () => {
    vi.useFakeTimers();
    const ref = refTo(1000, 1400);
    const { result } = renderHook(() => useDisplaySize(ref, 150));
    const first = result.current;

    // A sub-pixel nudge rounds to the size already reported. Every consumer reloads the
    // book when this object changes, so an equal size must not be a new one.
    resize(ref, 1000.4, 1400);
    act(() => {
      observerCallbacks.at(-1)?.([], {} as ResizeObserver);
      vi.advanceTimersByTime(150);
    });
    expect(result.current).toBe(first);
  });

  it("keeps its size while the reader is hidden", () => {
    vi.useFakeTimers();
    const ref = refTo(1000, 1400);
    const { result } = renderHook(() => useDisplaySize(ref, 150));
    const shown = result.current;

    // Behind the bookshelf the reader is `display: none` and measures zero. Every consumer
    // reloads the book when this object changes, so going there and back must not.
    for (const [width, height] of [
      [0, 0],
      [1000, 1400],
    ]) {
      resize(ref, width, height);
      act(() => {
        observerCallbacks.at(-1)?.([], {} as ResizeObserver);
        vi.advanceTimersByTime(150);
      });
      expect(result.current).toBe(shown);
    }
  });

  it("ignores a size with one side at zero", () => {
    vi.useFakeTimers();
    const ref = refTo(1000, 1400);
    const { result } = renderHook(() => useDisplaySize(ref, 150));
    const shown = result.current;

    for (const [width, height] of [
      [1000, 0],
      [0, 1400],
    ]) {
      resize(ref, width, height);
      act(() => {
        observerCallbacks.at(-1)?.([], {} as ResizeObserver);
        vi.advanceTimersByTime(150);
      });
      expect(result.current).toBe(shown);
    }
  });

  it("reports the first size at once when the reader starts hidden", () => {
    vi.useFakeTimers();
    // The app can start on the bookshelf, with the reader hidden.
    const ref = refTo(0, 0);
    const { result } = renderHook(() => useDisplaySize(ref, 150));
    expect(result.current).toEqual({ width: 0, height: 0 });

    resize(ref, 1000, 1400);
    act(() => {
      observerCallbacks.at(-1)?.([], {} as ResizeObserver);
    });
    // The first page waits for this, so it is not debounced like a resize.
    expect(result.current).toEqual({ width: 1000, height: 1400 });
  });

  it("re-measures when the display's scale factor changes", () => {
    vi.useFakeTimers();
    const ref = refTo(1000, 1400);
    const { result } = renderHook(() => useDisplaySize(ref, 150));
    expect(result.current).toEqual({ width: 1000, height: 1400 });

    // Moving the window to a display with a different scale factor changes the device
    // pixels behind an unchanged CSS box, which no ResizeObserver reports.
    expect(mediaListeners[0]?.query).toBe("(resolution: 1dppx)");
    vi.stubGlobal("devicePixelRatio", 2);
    act(() => {
      mediaListeners[0]?.listener();
    });
    expect(mediaListeners.at(-1)?.query).toBe("(resolution: 2dppx)");
    // Settled like a resize, because the OS resizes the window along with it.
    expect(result.current).toEqual({ width: 1000, height: 1400 });
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(result.current).toEqual({ width: 2000, height: 2800 });
  });

  it("reports a scale-factor change and the resize that comes with it once", () => {
    vi.useFakeTimers();
    const ref = refTo(1000, 1400);
    const reported: unknown[] = [];
    renderHook(() => {
      const size = useDisplaySize(ref, 150);
      reported.push(size);
      return size;
    });
    const measuredOnce = new Set(reported).size;

    // The OS resizes the window as it moves to the other display. Two reports here are
    // two reloads of every page on screen, the first of them for a size nobody sees.
    vi.stubGlobal("devicePixelRatio", 2);
    act(() => {
      mediaListeners[0]?.listener();
    });
    resize(ref, 800, 1100);
    act(() => {
      observerCallbacks.at(-1)?.([], {} as ResizeObserver);
      vi.advanceTimersByTime(150);
    });

    expect(new Set(reported).size).toBe(measuredOnce + 1);
    expect(reported.at(-1)).toEqual({ width: 1600, height: 2200 });
  });

  it("stops observing when it unmounts", () => {
    const ref = refTo(1000, 1400);
    const { unmount } = renderHook(() => useDisplaySize(ref));
    unmount();
    expect(disconnectCount).toBe(1);
    expect(mediaListeners).toHaveLength(0);
  });

  it("sets the live slot CSS variables on initial measurement", () => {
    vi.stubGlobal("devicePixelRatio", 1.75);
    // 574.419677734375 * 1.75 = 1005.23 -> 1005 dev px (half 502); 353.4285888671875 * 1.75 = 618.5 -> 618 dev px.
    const ref = refTo(574.419677734375, 353.4285888671875);
    const { result } = renderHook(() => useDisplaySize(ref));

    expect(result.current).toEqual({ width: 1005, height: 618 });
    expect(ref.current?.style.getPropertyValue(WHOLE_SLOT_WIDTH_VAR)).toBe(`${1005 / 1.75}px`);
    expect(ref.current?.style.getPropertyValue(HALF_SLOT_WIDTH_VAR)).toBe(`${502 / 1.75}px`);
    expect(ref.current?.style.getPropertyValue(SLOT_HEIGHT_VAR)).toBe(`${618 / 1.75}px`);
  });

  it("updates the CSS variable synchronously on resize while debouncing DisplaySize", () => {
    vi.useFakeTimers();
    vi.stubGlobal("devicePixelRatio", 1.25);
    const ref = refTo(800, 640);
    const { result } = renderHook(() => useDisplaySize(ref, 150));

    expect(ref.current?.style.getPropertyValue(HALF_SLOT_WIDTH_VAR)).toBe("400px");

    resize(ref, 801.8, 640.4);
    act(() => {
      observerCallbacks.at(-1)?.([], {} as ResizeObserver);
    });

    // Live CSS dimensions update immediately; backend DisplaySize waits for the debounce.
    expect(ref.current?.style.getPropertyValue(HALF_SLOT_WIDTH_VAR)).toBe("400.8px");
    expect(ref.current?.style.getPropertyValue(WHOLE_SLOT_WIDTH_VAR)).toBe("801.6px");
    expect(ref.current?.style.getPropertyValue(SLOT_HEIGHT_VAR)).toBe("640px");
    expect(result.current).toEqual({ width: 1000, height: 800 });

    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(result.current).toEqual({ width: 1002, height: 800 });
    expect(ref.current?.style.getPropertyValue(HALF_SLOT_WIDTH_VAR)).toBe(
      `${slotBox(result.current, HALF_WIDTH).width / 1.25}px`,
    );
  });

  it("updates the CSS variable immediately with the new DPR while debouncing DisplaySize", () => {
    vi.useFakeTimers();
    const ref = refTo(801.8, 640);
    const { result } = renderHook(() => useDisplaySize(ref, 150));

    // At ratio 1: floor(801.8) = 801 -> floor(801 / 2) = 400 -> 400px.
    expect(ref.current?.style.getPropertyValue(HALF_SLOT_WIDTH_VAR)).toBe("400px");

    // At ratio 1.25: floor(801.8 * 1.25) = 1002 -> floor(1002 / 2) = 501 -> 400.8px.
    vi.stubGlobal("devicePixelRatio", 1.25);
    act(() => {
      mediaListeners[0]?.listener();
    });

    expect(ref.current?.style.getPropertyValue(HALF_SLOT_WIDTH_VAR)).toBe("400.8px");
    expect(result.current).toEqual({ width: 801, height: 640 });

    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(result.current).toEqual({ width: 1002, height: 800 });
  });

  it("ignores hidden and sub-half-device-pixel boxes before writing the CSS variable or reporting", () => {
    vi.useFakeTimers();
    vi.stubGlobal("devicePixelRatio", 1.25);

    // Starting at 0.3 CSS px @ 1.25 floors to 0 dev px: neither reports nor writes CSS vars.
    const hiddenStart = refTo(0.3, 640);
    const first = renderHook(() => useDisplaySize(hiddenStart, 150));
    expect(first.result.current).toEqual({ width: 0, height: 0 });
    expect(hiddenStart.current?.style.getPropertyValue(HALF_SLOT_WIDTH_VAR)).toBe("");
    expect(hiddenStart.current?.style.getPropertyValue(WHOLE_SLOT_WIDTH_VAR)).toBe("");
    expect(hiddenStart.current?.style.getPropertyValue(SLOT_HEIGHT_VAR)).toBe("");

    // First real measurement still reports immediately (measured.current stayed false).
    resize(hiddenStart, 800, 640);
    act(() => {
      observerCallbacks.at(-1)?.([], {} as ResizeObserver);
    });
    expect(first.result.current).toEqual({ width: 1000, height: 800 });
    expect(hiddenStart.current?.style.getPropertyValue(HALF_SLOT_WIDTH_VAR)).toBe("400px");
    expect(hiddenStart.current?.style.getPropertyValue(SLOT_HEIGHT_VAR)).toBe("640px");

    // Going to 0x0 or 0.3 CSS px leaves the previous CSS variables intact.
    for (const [width, height] of [
      [0, 0],
      [0.3, 640],
    ]) {
      resize(hiddenStart, width, height);
      act(() => {
        observerCallbacks.at(-1)?.([], {} as ResizeObserver);
      });
      expect(hiddenStart.current?.style.getPropertyValue(HALF_SLOT_WIDTH_VAR)).toBe("400px");
      expect(hiddenStart.current?.style.getPropertyValue(SLOT_HEIGHT_VAR)).toBe("640px");
    }

    // Returning from hidden to a new width updates the CSS variables synchronously.
    resize(hiddenStart, 801.8, 640);
    act(() => {
      observerCallbacks.at(-1)?.([], {} as ResizeObserver);
    });
    expect(hiddenStart.current?.style.getPropertyValue(HALF_SLOT_WIDTH_VAR)).toBe("400.8px");
  });

  it("does not re-render during resize or DPR changes before the debounce settles", () => {
    vi.useFakeTimers();
    const ref = refTo(800, 640);
    let renders = 0;
    renderHook(() => {
      renders += 1;
      return useDisplaySize(ref, 150);
    });
    const afterInitial = renders;

    resize(ref, 900, 640);
    act(() => {
      observerCallbacks.at(-1)?.([], {} as ResizeObserver);
    });
    vi.stubGlobal("devicePixelRatio", 1.25);
    act(() => {
      mediaListeners[0]?.listener();
    });

    expect(renders).toBe(afterInitial);
  });

  it("keeps the CSS variable across effect cleanup while hidden and on unmount", () => {
    vi.useFakeTimers();
    const ref = refTo(800, 640);
    const { rerender, unmount } = renderHook(({ ms }) => useDisplaySize(ref, ms), {
      initialProps: { ms: 150 },
    });
    expect(ref.current?.style.getPropertyValue(HALF_SLOT_WIDTH_VAR)).toBe("400px");

    // Hide the reader, then force effect cleanup + re-run via debounceMs change:
    // record() sees 0x0 on re-run, so the variable only survives if cleanup did not remove it.
    resize(ref, 0, 0);
    rerender({ ms: 200 });
    expect(ref.current?.style.getPropertyValue(HALF_SLOT_WIDTH_VAR)).toBe("400px");

    unmount();
    expect(ref.current?.style.getPropertyValue(HALF_SLOT_WIDTH_VAR)).toBe("400px");
  });
});
