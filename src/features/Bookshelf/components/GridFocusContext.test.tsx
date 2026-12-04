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
    const { result } = renderHook(() => useIsGridCellFocused(1), { wrapper });
    expect(result.current).toBe(false);

    act(() => store.setFocusedIndex(1));
    expect(result.current).toBe(true);

    act(() => store.setFocusedIndex(2));
    expect(result.current).toBe(false);
  });

  it("throws outside its provider", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => renderHook(() => useIsGridCellFocused(0))).toThrow();
  });
});
