import { act, renderHook } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createStore } from "../../../store/store";
import { createBasePreloadedState } from "../../../test/utils";
import { loadBook, loupeToggled, setEntries } from "../slice";
import { useLoupe } from "./useLoupe";

/** The hook in a store with a book of `entries` open. */
const renderLoupe = (entries = ["p1.jpg"]) => {
  const state = createBasePreloadedState();
  state.reader.entries = entries;
  const store = createStore(state);
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(Provider, { store, children });
  return { store, ...renderHook(() => useLoupe(), { wrapper }) };
};

const makeArea = (left = 10, top = 20, width = 100, height = 100) => {
  const area = document.createElement("div");
  area.getBoundingClientRect = () =>
    ({
      left,
      top,
      width,
      height,
      bottom: top + height,
      right: left + width,
      x: left,
      y: top,
      toJSON: () => {},
    }) as DOMRect;
  return area;
};

describe("useLoupe", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("should initialize with default state", () => {
    const { result } = renderLoupe();
    expect(result.current.isLoupeEnabled).toBe(false);
    expect(result.current.lens.positionRef.current).toBeNull();
    expect(result.current.lens.readerSizeRef.current).toEqual({ width: 0, height: 0 });
    expect(result.current.containerRef.current).toBe(null);
  });

  it("should toggle loupe state manually", () => {
    const { result } = renderLoupe();
    expect(result.current.isLoupeEnabled).toBe(false);

    act(() => {
      result.current.toggleLoupe();
    });
    expect(result.current.isLoupeEnabled).toBe(true);

    act(() => {
      result.current.toggleLoupe();
    });
    expect(result.current.isLoupeEnabled).toBe(false);
  });

  it("should update lens position on mouse move if enabled", () => {
    const { result } = renderLoupe();
    result.current.containerRef.current = makeArea(10, 20, 100, 100);
    result.current.lens.drawRef.current = vi.fn();

    act(() => {
      result.current.toggleLoupe();
    });

    act(() => {
      result.current.handleMouseMove({ clientX: 50, clientY: 60 } as React.MouseEvent);
    });

    expect(result.current.lens.positionRef.current).toEqual({ x: 40, y: 40 });
  });

  it("should not update lens position on mouse move if disabled", () => {
    const { result } = renderLoupe();
    result.current.containerRef.current = makeArea(10, 20, 100, 100);

    act(() => {
      result.current.handleMouseMove({ clientX: 50, clientY: 60 } as React.MouseEvent);
    });

    expect(result.current.lens.positionRef.current).toBeNull();
  });

  it("places the loupe at the pointer when a mouse button switches it on", () => {
    const { result } = renderLoupe();
    result.current.containerRef.current = makeArea(0, 0, 100, 100);

    act(() => {
      result.current.toggleLoupe({ clientX: 50, clientY: 50 });
    });

    expect(result.current.isLoupeEnabled).toBe(true);
    expect(result.current.lens.positionRef.current).toEqual({ x: 50, y: 50 });
  });

  it("places the loupe at the last pointer position when a key switches it on", () => {
    const { result } = renderLoupe();
    result.current.containerRef.current = makeArea(10, 20, 100, 100);

    act(() => {
      result.current.handleMouseMove({ clientX: 50, clientY: 70 } as React.MouseEvent);
    });
    act(() => {
      result.current.toggleLoupe();
    });

    expect(result.current.lens.positionRef.current).toEqual({ x: 40, y: 50 });
  });

  it("places the loupe at the centre when the pointer has not moved over the reader", () => {
    const { result } = renderLoupe();
    result.current.containerRef.current = makeArea(10, 20, 200, 100);

    act(() => {
      result.current.toggleLoupe();
    });

    expect(result.current.lens.positionRef.current).toEqual({ x: 100, y: 50 });
  });

  it("prefers a mouse button's own position over the last pointer move", () => {
    const { result } = renderLoupe();
    result.current.containerRef.current = makeArea(10, 20, 100, 100);

    act(() => {
      result.current.handleMouseMove({ clientX: 30, clientY: 45 } as React.MouseEvent);
    });
    act(() => {
      result.current.toggleLoupe({ clientX: 70, clientY: 95 });
    });

    expect(result.current.lens.positionRef.current).toEqual({ x: 60, y: 75 });
  });

  it("records a mouse button's position when it switches the loupe off", () => {
    const { result } = renderLoupe();
    result.current.containerRef.current = makeArea(10, 20, 200, 100);

    act(() => {
      result.current.toggleLoupe({ clientX: 30, clientY: 45 });
    });
    act(() => {
      result.current.toggleLoupe({ clientX: 160, clientY: 85 });
    });
    act(() => {
      result.current.toggleLoupe();
    });

    expect(result.current.isLoupeEnabled).toBe(true);
    expect(result.current.lens.positionRef.current).toEqual({ x: 150, y: 65 });
  });

  it("converts the last pointer position against the rect measured at toggle time", () => {
    const { result } = renderLoupe();
    result.current.containerRef.current = makeArea(10, 20, 400, 300);

    act(() => {
      result.current.toggleLoupe();
    });
    act(() => {
      result.current.toggleLoupe();
    });
    act(() => {
      result.current.handleMouseMove({ clientX: 350, clientY: 250 } as React.MouseEvent);
    });

    result.current.containerRef.current = makeArea(110, 50, 200, 150);
    act(() => {
      result.current.toggleLoupe();
    });

    expect(result.current.lens.positionRef.current).toEqual({ x: 240, y: 200 });
    expect(result.current.lens.readerSizeRef.current).toEqual({ width: 200, height: 150 });
  });

  it("turns off when another book opens, and opens again at the last pointer position", () => {
    const { result, store } = renderLoupe();
    result.current.containerRef.current = makeArea(10, 20, 200, 100);
    act(() => {
      result.current.toggleLoupe({ clientX: 40, clientY: 55 });
    });

    act(() => {
      store.dispatch(loadBook.pending("requestId", "/books/b.zip"));
    });
    expect(result.current.isLoupeEnabled).toBe(false);
    expect(result.current.lens.positionRef.current).toBeNull();

    act(() => {
      store.dispatch(setEntries(["p1.jpg"]));
      result.current.toggleLoupe();
    });
    expect(result.current.isLoupeEnabled).toBe(true);
    expect(result.current.lens.positionRef.current).toEqual({ x: 30, y: 35 });
  });

  it("does nothing without pages", () => {
    const { result } = renderLoupe([]);
    act(() => {
      result.current.toggleLoupe();
    });
    expect(result.current.isLoupeEnabled).toBe(false);
  });

  describe("without a place on the page", () => {
    it("hides the lens at once when the pointer leaves", () => {
      const { result } = renderLoupe();
      result.current.containerRef.current = makeArea();
      act(() => {
        result.current.toggleLoupe({ clientX: 50, clientY: 50 });
      });
      const draw = vi.fn();
      result.current.lens.drawRef.current = draw;

      act(() => {
        result.current.handleMouseLeave();
      });

      expect(result.current.lens.positionRef.current).toBeNull();
      expect(draw).toHaveBeenCalledTimes(1);
    });

    it("waits for the pointer when the toolbar switches it on", () => {
      const { result, store } = renderLoupe();
      result.current.containerRef.current = makeArea(10, 20, 100, 100);
      act(() => {
        result.current.handleMouseMove({ clientX: 50, clientY: 21 } as React.MouseEvent);
        result.current.handleMouseLeave();
      });

      act(() => {
        store.dispatch(loupeToggled());
      });
      expect(result.current.isLoupeEnabled).toBe(true);
      expect(result.current.lens.positionRef.current).toBeNull();

      // Measured when it was switched on, so the first move is placed right.
      act(() => {
        result.current.handleMouseMove({ clientX: 60, clientY: 50 } as React.MouseEvent);
      });
      expect(result.current.lens.positionRef.current).toEqual({ x: 50, y: 30 });
    });

    it("does not show the toolbar's lens at an old place", () => {
      const { result, store } = renderLoupe();
      result.current.containerRef.current = makeArea();
      act(() => {
        result.current.toggleLoupe();
      });
      act(() => {
        result.current.toggleLoupe();
      });

      act(() => {
        store.dispatch(loupeToggled());
      });

      expect(result.current.isLoupeEnabled).toBe(true);
      expect(result.current.lens.positionRef.current).toBeNull();
    });

    it("comes back at the last place with the shortcut", () => {
      const { result } = renderLoupe();
      result.current.containerRef.current = makeArea(10, 20, 100, 100);
      act(() => {
        result.current.handleMouseMove({ clientX: 50, clientY: 70 } as React.MouseEvent);
        result.current.handleMouseLeave();
      });

      act(() => {
        result.current.toggleLoupe();
      });

      expect(result.current.lens.positionRef.current).toEqual({ x: 40, y: 50 });
    });
  });

  it("refreshes bounds and redraws on DPR changes only while enabled", () => {
    let mediaListeners: Array<{ query: string; listener: () => void }> = [];
    vi.stubGlobal("devicePixelRatio", 1);
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: true,
      media: query,
      addEventListener: (_event: string, listener: () => void) => {
        mediaListeners.push({ query, listener });
      },
      removeEventListener: (_event: string, listener: () => void) => {
        mediaListeners = mediaListeners.filter(
          (entry) => !(entry.query === query && entry.listener === listener),
        );
      },
    }));

    const { result } = renderLoupe();
    // Set containerRef before enabling so the effect passes its `!element` guard.
    result.current.containerRef.current = makeArea(10, 20, 100, 100);
    expect(mediaListeners).toHaveLength(0);

    const draw = vi.fn();
    result.current.lens.drawRef.current = draw;
    act(() => {
      result.current.toggleLoupe();
    });
    expect(mediaListeners).toHaveLength(1);
    expect(mediaListeners[0].query).toBe("(resolution: 1dppx)");

    // Same CSS size, moved origin (left/top), new DPR: measure() refreshes rectRef and drawNow() runs.
    result.current.containerRef.current = makeArea(50, 60, 100, 100);
    vi.stubGlobal("devicePixelRatio", 1.25);
    act(() => {
      mediaListeners[0].listener();
    });

    expect(draw).toHaveBeenCalledTimes(1);
    expect(mediaListeners).toHaveLength(1);
    expect(mediaListeners[0].query).toBe("(resolution: 1.25dppx)");

    act(() => {
      result.current.handleMouseMove({ clientX: 80, clientY: 90 } as React.MouseEvent);
    });
    expect(result.current.lens.positionRef.current).toEqual({ x: 30, y: 30 });

    act(() => {
      result.current.toggleLoupe();
    });
    expect(mediaListeners).toHaveLength(0);
  });
});
