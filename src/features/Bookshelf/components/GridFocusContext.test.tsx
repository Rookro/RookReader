import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { createGridFocusStore, GridFocusContext, useIsGridCellFocused } from "./GridFocusContext";

describe("createGridFocusStore", () => {
  it("starts with nothing focused", () => {
    expect(createGridFocusStore().getFocusedIndex()).toBe(-1);
  });

  it("notifies only when the focused index changes", () => {
    const store = createGridFocusStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    store.setFocusedIndex(2);
    expect(store.getFocusedIndex()).toBe(2);
    expect(listener).toHaveBeenCalledOnce();

    store.setFocusedIndex(2);
    expect(listener).toHaveBeenCalledOnce();

    unsubscribe();
    store.setFocusedIndex(3);
    expect(listener).toHaveBeenCalledOnce();
  });
});

describe("useIsGridCellFocused", () => {
  it("follows whether its own cell has the focus", () => {
    const store = createGridFocusStore();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <GridFocusContext.Provider value={store}>{children}</GridFocusContext.Provider>
    );
    store.setRingShown(true);
    const { result } = renderHook(() => useIsGridCellFocused(1), { wrapper });
    expect(result.current).toBe(false);

    act(() => store.setFocusedIndex(1));
    expect(result.current).toBe(true);

    act(() => store.setFocusedIndex(2));
    expect(result.current).toBe(false);
  });

  it("a cell draws the ring only while the ring is shown", () => {
    const store = createGridFocusStore();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <GridFocusContext.Provider value={store}>{children}</GridFocusContext.Provider>
    );
    store.setFocusedIndex(1);
    const { result } = renderHook(() => useIsGridCellFocused(1), { wrapper });
    expect(result.current).toBe(false);

    act(() => store.setRingShown(true));
    expect(result.current).toBe(true);

    act(() => store.setRingShown(false));
    expect(result.current).toBe(false);
  });

  it("showing the ring renders only the focused cell", () => {
    const store = createGridFocusStore();
    store.setFocusedIndex(1);
    const renders = [0, 0, 0];
    const wrapper = ({ children }: { children: ReactNode }) => (
      <GridFocusContext.Provider value={store}>{children}</GridFocusContext.Provider>
    );
    const hooks = [0, 1, 2].map((index) =>
      renderHook(
        () => {
          renders[index] += 1;
          return useIsGridCellFocused(index);
        },
        { wrapper },
      ),
    );
    renders.fill(0);

    act(() => store.setRingShown(true));

    expect(renders).toEqual([0, 1, 0]);
    expect(hooks[1].result.current).toBe(true);
  });

  it("a focused cell outside the visible range draws no ring", () => {
    const store = createGridFocusStore();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <GridFocusContext.Provider value={store}>{children}</GridFocusContext.Provider>
    );
    store.setFocusedIndex(3);
    store.setRingShown(true);
    const { result } = renderHook(() => useIsGridCellFocused(3), { wrapper });
    expect(result.current).toBe(true);

    act(() => store.setVisibleRange(4, 11));
    expect(store.isVisible(3)).toBe(false);
    expect(result.current).toBe(false);

    act(() => store.setVisibleRange(0, 7));
    expect(result.current).toBe(true);
  });

  it("throws outside its provider", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => renderHook(() => useIsGridCellFocused(0))).toThrow();
  });
});
