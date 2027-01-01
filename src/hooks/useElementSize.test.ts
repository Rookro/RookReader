import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useElementSize } from "./useElementSize";

describe("useElementSize", () => {
  let observerCallback: ResizeObserverCallback;
  let mockObserve = vi.fn();
  let mockDisconnect = vi.fn();

  beforeEach(() => {
    mockObserve = vi.fn();
    mockDisconnect = vi.fn();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: ResizeObserverCallback) {
          observerCallback = callback;
        }
        observe = mockObserve;
        disconnect = mockDisconnect;
      },
    );
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  const createMockEntry = (
    width: number,
    element: HTMLElement,
    height = 500,
  ): ResizeObserverEntry => ({
    contentRect: {
      width,
      height,
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: width,
      bottom: height,
      toJSON: () => ({}),
    },
    target: element,
    borderBoxSize: [],
    contentBoxSize: [],
    devicePixelContentBoxSize: [],
  });

  it("should observe element width and update immediately on first visibility", () => {
    const mockElement = document.createElement("div");
    const ref = { current: mockElement };

    const { result } = renderHook(() => useElementSize(ref));

    expect(mockObserve).toHaveBeenCalledWith(mockElement);
    expect(result.current).toEqual({ width: 0, height: 0 });

    // Initial visibility
    act(() => {
      observerCallback([createMockEntry(500, mockElement)], {} as ResizeObserver);
    });
    expect(result.current).toEqual({ width: 500, height: 500 });
  });

  it("should return an empty size if ref is null", () => {
    const { result } = renderHook(() => useElementSize({ current: null }));
    expect(result.current).toEqual({ width: 0, height: 0 });
    expect(mockObserve).not.toHaveBeenCalled();
  });

  it("should not update if an axis is 0 or the size is unchanged", () => {
    const mockElement = document.createElement("div");
    const ref = { current: mockElement };

    const { result } = renderHook(() => useElementSize(ref));

    // Initial 0 width (ignored)
    act(() => {
      observerCallback([createMockEntry(0, mockElement)], {} as ResizeObserver);
    });
    expect(result.current).toEqual({ width: 0, height: 0 });

    // First valid width
    act(() => {
      observerCallback([createMockEntry(500, mockElement)], {} as ResizeObserver);
    });
    expect(result.current).toEqual({ width: 500, height: 500 });

    // Same size (ignored)
    act(() => {
      observerCallback([createMockEntry(500, mockElement)], {} as ResizeObserver);
    });
    expect(result.current).toEqual({ width: 500, height: 500 });

    // Zero height (ignored)
    act(() => {
      observerCallback([createMockEntry(600, mockElement, 0)], {} as ResizeObserver);
    });
    expect(result.current).toEqual({ width: 500, height: 500 });
  });

  it("should ignore empty entries", () => {
    const mockElement = document.createElement("div");
    const ref = { current: mockElement };

    const { result } = renderHook(() => useElementSize(ref));

    act(() => {
      observerCallback([], {} as ResizeObserver);
    });
    expect(result.current).toEqual({ width: 0, height: 0 });
  });

  it("should update immediately shortly after initial visibility", () => {
    const mockElement = document.createElement("div");
    const ref = { current: mockElement };

    const { result } = renderHook(() => useElementSize(ref));

    // 0ms: Initial visibility
    act(() => {
      observerCallback([createMockEntry(500, mockElement)], {} as ResizeObserver);
    });
    expect(result.current).toEqual({ width: 500, height: 500 });

    // 100ms: Shortly after (< 200ms)
    act(() => {
      vi.advanceTimersByTime(100);
      observerCallback([createMockEntry(600, mockElement)], {} as ResizeObserver);
    });
    expect(result.current).toEqual({ width: 600, height: 500 });
  });

  it("should debounce updates long after initial visibility", () => {
    const mockElement = document.createElement("div");
    const ref = { current: mockElement };

    const { result } = renderHook(() => useElementSize(ref, 100));

    // 0ms: Initial visibility
    act(() => {
      observerCallback([createMockEntry(500, mockElement)], {} as ResizeObserver);
    });
    expect(result.current).toEqual({ width: 500, height: 500 });

    // 300ms: Long after (> 200ms)
    act(() => {
      vi.advanceTimersByTime(300);
      observerCallback([createMockEntry(700, mockElement)], {} as ResizeObserver);
    });

    // Should NOT have updated yet due to debounce
    expect(result.current).toEqual({ width: 500, height: 500 });

    // Advance time to trigger debounce
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(result.current).toEqual({ width: 700, height: 500 });
  });

  it("should cleanup observer and debounced function on unmount", () => {
    const mockElement = document.createElement("div");
    const ref = { current: mockElement };

    const { unmount } = renderHook(() => useElementSize(ref));

    unmount();

    expect(mockDisconnect).toHaveBeenCalled();
  });

  it("should handle ref changes", () => {
    const element1 = document.createElement("div");
    const element2 = document.createElement("div");
    const ref = { current: element1 };

    const { rerender } = renderHook(({ ref }) => useElementSize(ref), {
      initialProps: { ref },
    });

    expect(mockObserve).toHaveBeenCalledWith(element1);

    // Change ref
    ref.current = element2;
    rerender({ ref: { ...ref } }); // Create new ref object to trigger useEffect

    expect(mockDisconnect).toHaveBeenCalled();
    expect(mockObserve).toHaveBeenCalledWith(element2);
  });

  it("does not observe while enabled is false and starts observing once enabled becomes true", () => {
    const mockElement = document.createElement("div");
    const ref = { current: mockElement };

    const { result, rerender } = renderHook(({ enabled }) => useElementSize(ref, 100, enabled), {
      initialProps: { enabled: false },
    });

    expect(mockObserve).not.toHaveBeenCalled();
    expect(result.current).toEqual({ width: 0, height: 0 });

    rerender({ enabled: true });

    expect(mockObserve).toHaveBeenCalledWith(mockElement);

    act(() => {
      observerCallback([createMockEntry(1080, mockElement)], {} as ResizeObserver);
    });
    expect(result.current).toEqual({ width: 1080, height: 500 });
  });

  it("disconnects the observer and resets the size when enabled changes from true to false", () => {
    const mockElement = document.createElement("div");
    const ref = { current: mockElement };

    const { result, rerender } = renderHook(({ enabled }) => useElementSize(ref, 100, enabled), {
      initialProps: { enabled: true },
    });

    expect(mockObserve).toHaveBeenCalledWith(mockElement);

    act(() => {
      observerCallback([createMockEntry(800, mockElement)], {} as ResizeObserver);
    });
    expect(result.current).toEqual({ width: 800, height: 500 });

    rerender({ enabled: false });

    expect(mockDisconnect).toHaveBeenCalled();
    // A size measured before the layout was ready again must not be reused.
    expect(result.current).toEqual({ width: 0, height: 0 });
  });

  describe("measuring before the observer reports", () => {
    /** An element whose layout box is `width` x `height`. */
    const sizedElement = (width: number, height: number) => {
      const element = document.createElement("div");
      element.getBoundingClientRect = () =>
        ({ width, height, x: 0, y: 0, top: 0, left: 0, right: width, bottom: height }) as DOMRect;
      return element;
    };

    it("measures without waiting for the observer", () => {
      const ref = { current: sizedElement(800, 600) };

      const { result } = renderHook(() => useElementSize(ref));

      expect(result.current).toEqual({ width: 800, height: 600 });
    });

    it("does not re-render when the observer's first callback reports the same size", () => {
      const element = sizedElement(800, 600);
      const ref = { current: element };
      let renders = 0;
      renderHook(() => {
        renders += 1;
        return useElementSize(ref);
      });
      const before = renders;

      act(() => {
        observerCallback([createMockEntry(800, element, 600)], {} as ResizeObserver);
      });

      expect(renders).toBe(before);
    });

    it("does not re-render when it measures another element of the same size", () => {
      let renders = 0;
      const { rerender } = renderHook(
        ({ ref }) => {
          renders += 1;
          return useElementSize(ref);
        },
        { initialProps: { ref: { current: sizedElement(800, 600) } } },
      );
      rerender({ ref: { current: sizedElement(800, 600) } });
      const before = renders;

      rerender({ ref: { current: sizedElement(800, 600) } });

      // The rerender itself, and no second render from the re-measure.
      expect(renders).toBe(before + 1);
    });

    it("debounces a later change", () => {
      const element = sizedElement(800, 600);
      const ref = { current: element };
      const { result } = renderHook(() => useElementSize(ref, 100));

      act(() => {
        vi.advanceTimersByTime(300);
        observerCallback([createMockEntry(900, element, 600)], {} as ResizeObserver);
      });
      expect(result.current).toEqual({ width: 800, height: 600 });

      act(() => {
        vi.advanceTimersByTime(100);
      });
      expect(result.current).toEqual({ width: 900, height: 600 });
    });

    it("does not re-render when a debounced change ends at the size shown", () => {
      const element = sizedElement(800, 600);
      const ref = { current: element };
      let renders = 0;
      renderHook(() => {
        renders += 1;
        return useElementSize(ref, 100);
      });
      const before = renders;

      act(() => {
        vi.advanceTimersByTime(300);
        observerCallback([createMockEntry(900, element, 600)], {} as ResizeObserver);
        observerCallback([createMockEntry(800, element, 600)], {} as ResizeObserver);
        vi.advanceTimersByTime(100);
      });

      expect(renders).toBe(before);
    });

    it("uses a zero width when only the height is required", () => {
      const ref = { current: sizedElement(0, 500) };

      const { result } = renderHook(() => useElementSize(ref, 100, true, "height"));

      expect(result.current).toEqual({ width: 0, height: 500 });
    });

    it("still ignores a zero height when only the height is required", () => {
      const ref = { current: sizedElement(300, 0) };
      const { result } = renderHook(() => useElementSize(ref, 100, true, "height"));

      act(() => {
        observerCallback([createMockEntry(300, ref.current, 0)], {} as ResizeObserver);
      });

      expect(result.current).toEqual({ width: 0, height: 0 });
    });

    it("follows the height at once while the width is 0", () => {
      const ref = { current: sizedElement(0, 500) };
      const { result } = renderHook(() => useElementSize(ref, 100, true, "height"));

      act(() => {
        observerCallback([createMockEntry(0, ref.current, 600)], {} as ResizeObserver);
      });

      expect(result.current).toEqual({ width: 0, height: 600 });
    });

    it("debounces a later height change while the width is 0", () => {
      const ref = { current: sizedElement(0, 500) };
      const { result } = renderHook(() => useElementSize(ref, 100, true, "height"));

      act(() => {
        vi.advanceTimersByTime(300);
        observerCallback([createMockEntry(0, ref.current, 600)], {} as ResizeObserver);
      });
      expect(result.current).toEqual({ width: 0, height: 500 });

      act(() => {
        vi.advanceTimersByTime(100);
      });
      expect(result.current).toEqual({ width: 0, height: 600 });
    });

    it("measures nothing while disabled", () => {
      const ref = { current: sizedElement(800, 600) };

      const { result } = renderHook(() => useElementSize(ref, 100, false));

      expect(result.current).toEqual({ width: 0, height: 0 });
      expect(mockObserve).not.toHaveBeenCalled();
    });
  });
});
