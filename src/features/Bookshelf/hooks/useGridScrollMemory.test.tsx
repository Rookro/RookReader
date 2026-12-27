import { renderHook } from "@testing-library/react";
import { StrictMode } from "react";
import { describe, expect, it } from "vitest";
import {
  type GridScrollMemoryOptions,
  type GridScrollPosition,
  useGridScrollMemory,
} from "./useGridScrollMemory";

/** Rows of 300 px in a 600 px viewport, four columns, ten rows. */
const options = (
  memory: { current: GridScrollPosition | null },
  overrides: Partial<GridScrollMemoryOptions> = {},
): GridScrollMemoryOptions => ({
  memory,
  levelKey: "k",
  element: null,
  showsGrid: true,
  targetIndex: -1,
  isReaderLoading: false,
  columnCount: 4,
  rowHeight: 300,
  rowCount: 10,
  viewportHeight: 600,
  ...overrides,
});

/** A grid element scrolled to `scrollTop`. */
const gridElement = (scrollTop = 0) => {
  const element = document.createElement("div");
  element.scrollTop = scrollTop;
  return element;
};

const setup = (initial: GridScrollMemoryOptions) =>
  renderHook((props: GridScrollMemoryOptions) => useGridScrollMemory(props), {
    initialProps: initial,
  });

describe("useGridScrollMemory", () => {
  it("restores the offset after a scroll, an unmount and a remount at the same level", () => {
    const memory = { current: null as GridScrollPosition | null };
    const element = gridElement();
    const first = setup(options(memory, { element }));
    element.scrollTop = 420;
    element.dispatchEvent(new Event("scroll"));
    first.unmount();

    expect(memory.current).toEqual({ levelKey: "k", scrollTop: 420 });
    const { result } = setup(options(memory));
    expect(result.current.defaultScrollTop).toBe(420);
  });

  it("starts at the top when the level changed", () => {
    const memory = { current: { levelKey: "old", scrollTop: 420 } };

    const { result } = setup(options(memory, { levelKey: "new" }));

    expect(result.current.defaultScrollTop).toBe(0);
  });

  it("keeps the memory when no grid was shown during the visit", () => {
    const memory = { current: { levelKey: "k", scrollTop: 420 } };

    setup(options(memory, { showsGrid: false })).unmount();

    expect(memory.current).toEqual({ levelKey: "k", scrollTop: 420 });
  });

  it("starts a grid remounted within the visit at the top", () => {
    const memory = { current: { levelKey: "k", scrollTop: 420 } };
    const { result, rerender } = setup(options(memory, { element: gridElement(420) }));
    expect(result.current.defaultScrollTop).toBe(420);

    rerender(options(memory, { element: null, showsGrid: false }));
    rerender(options(memory, { element: null }));

    expect(result.current.defaultScrollTop).toBe(0);
  });

  it("remembers the top for a grid unmounted within the visit", () => {
    const memory = { current: null as GridScrollPosition | null };
    const { rerender, unmount } = setup(options(memory, { element: gridElement(420) }));

    rerender(options(memory, { element: null, showsGrid: false }));
    unmount();

    expect(memory.current).toEqual({ levelKey: "k", scrollTop: 0 });
  });

  it("keeps the offset through StrictMode's double mount", () => {
    const memory = { current: { levelKey: "k", scrollTop: 420 } };
    const { unmount } = renderHook(
      () => useGridScrollMemory(options(memory, { element: gridElement(420) })),
      { wrapper: StrictMode },
    );

    unmount();

    expect(memory.current).toEqual({ levelKey: "k", scrollTop: 420 });
  });

  it("keeps the offset through StrictMode when the element arrives after the first render", () => {
    const memory = { current: { levelKey: "k", scrollTop: 420 } };
    const { result, rerender, unmount } = renderHook(
      (props: GridScrollMemoryOptions) => useGridScrollMemory(props),
      { initialProps: options(memory, { showsGrid: false }), wrapper: StrictMode },
    );
    expect(memory.current).toEqual({ levelKey: "k", scrollTop: 420 });

    rerender(options(memory));
    expect(result.current.defaultScrollTop).toBe(420);

    rerender(options(memory, { element: gridElement(420) }));
    unmount();
    expect(memory.current).toEqual({ levelKey: "k", scrollTop: 420 });
  });

  it("targets the given index when it is out of view", () => {
    const memory = { current: null as GridScrollPosition | null };

    const { result } = setup(options(memory, { targetIndex: 20 }));

    expect(result.current).toEqual({ defaultScrollTop: 1350, alreadyScrolled: true });
  });

  it("does not claim the reading book while the reader is opening one", () => {
    const memory = { current: null as GridScrollPosition | null };

    const { result } = setup(options(memory, { targetIndex: 20, isReaderLoading: true }));

    expect(result.current.alreadyScrolled).toBe(false);
  });

  // A render that never mounted a grid (it went to loading first) must not claim the scroll.
  it("does not claim the reading book once the grid is no longer about to be shown", () => {
    const memory = { current: null as GridScrollPosition | null };
    const { result, rerender } = setup(options(memory, { targetIndex: 20 }));
    expect(result.current.alreadyScrolled).toBe(true);

    rerender(options(memory, { targetIndex: 20, showsGrid: false }));

    expect(result.current).toEqual({ defaultScrollTop: 0, alreadyScrolled: false });
  });

  it("offers no offset while no grid is shown", () => {
    const memory = { current: { levelKey: "k", scrollTop: 420 } };

    const { result } = setup(options(memory, { showsGrid: false }));

    expect(result.current).toEqual({ defaultScrollTop: 0, alreadyScrolled: false });
  });
});
