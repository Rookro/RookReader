import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { BookshelfVisitMemory } from "../BookshelfKeyboardContext";
import { useFollowReadingBook } from "./useFollowReadingBook";

const memoryOf = (lastSeenReadingBookId: number | null | undefined) => ({
  current: { lastSeenReadingBookId, focusedItemKey: null } as BookshelfVisitMemory,
});

const setup = (
  memory: { current: BookshelfVisitMemory },
  readingBookId: number | null,
  isReaderLoading = false,
) =>
  renderHook(
    ({ id, loading }: { id: number | null; loading: boolean }) =>
      useFollowReadingBook(memory, id, loading),
    { initialProps: { id: readingBookId, loading: isReaderLoading } },
  );

describe("useFollowReadingBook", () => {
  it("first visit follows", () => {
    const memory = memoryOf(undefined);
    expect(setup(memory, 5).result.current).toBe(true);
    expect(memory.current.lastSeenReadingBookId).toBe(5);
  });

  it("same reading book on return does not follow", () => {
    expect(setup(memoryOf(5), 5).result.current).toBe(false);
    expect(setup(memoryOf(null), null).result.current).toBe(false);
  });

  it("a different reading book follows", () => {
    expect(setup(memoryOf(5), 6).result.current).toBe(true);
    expect(setup(memoryOf(null), 6).result.current).toBe(true);
  });

  it("decides once per mount", () => {
    const memory = memoryOf(5);
    const { result, rerender } = setup(memory, 5);
    expect(result.current).toBe(false);

    rerender({ id: 6, loading: false });
    expect(result.current).toBe(false);
    expect(memory.current.lastSeenReadingBookId).toBe(6);
  });

  it("waits while the reader is loading and never records the loading null", () => {
    const memory = memoryOf(5);
    const { result, rerender } = setup(memory, null, true);
    expect(result.current).toBeNull();
    expect(memory.current.lastSeenReadingBookId).toBe(5);

    rerender({ id: 5, loading: false });
    expect(result.current).toBe(false);

    const other = memoryOf(5);
    const second = setup(other, null, true);
    second.rerender({ id: 7, loading: false });
    expect(second.result.current).toBe(true);
    expect(other.current.lastSeenReadingBookId).toBe(7);
  });
});
