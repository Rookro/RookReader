import { error } from "@tauri-apps/plugin-log";
import { renderHook } from "@testing-library/react";
import type { GridImperativeAPI } from "react-window";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockBookWithState } from "../../../test/factories";
import type { GridItem } from "../utils/BookshelfUtils";
import { type ScrollToReadingBookOptions, useScrollToReadingBook } from "./useScrollToReadingBook";

describe("useScrollToReadingBook", () => {
  const books = [1, 2, 3, 4, 5].map((id) => createMockBookWithState({ id }));
  const items: GridItem[] = books.map((book) => ({ type: "book", data: book }));
  const scrollToCell = vi.fn();
  const grid = {
    scrollToCell,
    element: document.createElement("div"),
  } as unknown as GridImperativeAPI;

  const baseOptions = (): ScrollToReadingBookOptions => ({
    grid,
    items,
    readingBook: books[4],
    readingBookIndex: 4,
    columnCount: 2,
    gridWidth: 500,
    isReaderLoading: false,
    alreadyScrolled: false,
  });

  const setup = (overrides: Partial<ScrollToReadingBookOptions> = {}) =>
    renderHook((props: ScrollToReadingBookOptions) => useScrollToReadingBook(props), {
      initialProps: { ...baseOptions(), ...overrides },
    });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("disabled: never scrolls, even when the reading book later appears", () => {
    const { rerender } = setup({ enabled: false, readingBookIndex: -1, readingBook: null });
    rerender({ ...baseOptions(), enabled: false });
    rerender({ ...baseOptions(), enabled: true });
    expect(scrollToCell).not.toHaveBeenCalled();
  });

  it("scrolls to the reading book's cell once the grid has rendered", () => {
    setup();

    expect(scrollToCell).toHaveBeenCalledWith({
      behavior: "instant",
      columnAlign: "smart",
      rowAlign: "smart",
      columnIndex: 0,
      rowIndex: 2,
    });
  });

  it("scrolls only once per mount, even when the items are rebuilt", () => {
    const { rerender } = setup();
    expect(scrollToCell).toHaveBeenCalledTimes(1);

    rerender({ ...baseOptions(), items: [...items] });
    expect(scrollToCell).toHaveBeenCalledTimes(1);
  });

  it("waits for the grid's element, without which a scroll does nothing", () => {
    const { rerender } = setup({
      grid: { scrollToCell, element: null } as unknown as GridImperativeAPI,
    });
    expect(scrollToCell).not.toHaveBeenCalled();

    rerender(baseOptions());
    expect(scrollToCell).toHaveBeenCalledTimes(1);
  });

  // The reader has no book while the next one opens; giving up then would never scroll to it
  it("waits while the reader is opening a book", () => {
    const { rerender } = setup({ readingBook: null, readingBookIndex: -1, isReaderLoading: true });
    expect(scrollToCell).not.toHaveBeenCalled();

    rerender(baseOptions());
    expect(scrollToCell).toHaveBeenCalledTimes(1);
  });

  it("waits for the container to be measured before scrolling", () => {
    const { rerender } = setup({ gridWidth: 0, columnCount: 1 });
    expect(scrollToCell).not.toHaveBeenCalled();

    rerender(baseOptions());
    expect(scrollToCell).toHaveBeenCalledWith(expect.objectContaining({ rowIndex: 2 }));
  });

  it("waits for the reading book's index to resolve instead of latching", () => {
    const { rerender } = setup({ readingBookIndex: -1 });
    expect(scrollToCell).not.toHaveBeenCalled();

    rerender(baseOptions());
    expect(scrollToCell).toHaveBeenCalledTimes(1);
  });

  it("latches without scrolling when there is no reading book", () => {
    const { rerender } = setup({ readingBook: null, readingBookIndex: -1 });

    // A book opened later in the same visit does not scroll the grid.
    rerender(baseOptions());
    expect(scrollToCell).not.toHaveBeenCalled();
  });

  it("does nothing before the grid mounts or with no items", () => {
    setup({ grid: null });
    setup({ items: [] });
    expect(scrollToCell).not.toHaveBeenCalled();
  });

  it("latches without scrolling when the grid already started at the reading book", () => {
    const { rerender } = setup({ alreadyScrolled: true });
    expect(scrollToCell).not.toHaveBeenCalled();

    // Later renders no longer say so, and the items are rebuilt: still no scroll.
    rerender({ ...baseOptions(), items: [...items] });
    expect(scrollToCell).not.toHaveBeenCalled();
  });

  it("scrolls exactly once when the reading book's index resolves after the grid mounted", () => {
    const { rerender } = setup({ readingBookIndex: -1 });
    expect(scrollToCell).not.toHaveBeenCalled();

    rerender(baseOptions());
    rerender({ ...baseOptions(), items: [...items] });

    expect(scrollToCell).toHaveBeenCalledTimes(1);
  });

  // The scroll lands before the first paint; a timer would let the browser paint the top first.
  it("uses no timer", () => {
    const setTimeoutSpy = vi.spyOn(globalThis, "setTimeout");

    setup();

    expect(setTimeoutSpy).not.toHaveBeenCalled();
    expect(scrollToCell).toHaveBeenCalledTimes(1);
    setTimeoutSpy.mockRestore();
  });

  it("logs a failed scroll", () => {
    scrollToCell.mockImplementationOnce(() => {
      throw new Error("boom");
    });
    setup();

    expect(error).toHaveBeenCalledWith(expect.stringContaining("Failed to scroll to cell 4"));
  });
});
