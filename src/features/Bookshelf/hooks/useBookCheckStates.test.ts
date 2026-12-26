import { error as logError } from "@tauri-apps/plugin-log";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { deferred } from "../../../test/utils";
import { useBookCheckStates } from "./useBookCheckStates";

describe("useBookCheckStates", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const itemsByBook: Record<number, number[]> = { 10: [1, 2], 11: [1] };
  const loadBatch = vi.fn((bookIds: number[]) =>
    Promise.resolve(new Map(bookIds.map((id) => [id, itemsByBook[id] ?? []]))),
  );
  // Stable like the dialog's props: a new array each render would reload every render.
  const twoBooks = [10, 11];
  const oneBook = [10];

  it("starts each item as checked, mixed or unchecked from a single batch load", async () => {
    const { result } = renderHook(() =>
      useBookCheckStates({
        open: true,
        bookIds: twoBooks,
        ids: [1, 2, 3],
        loadBatch,
        loadErrorMessage: "Failed",
      }),
    );

    await waitFor(() => expect(result.current.changes).toEqual([]));
    expect(loadBatch).toHaveBeenCalledTimes(1);
    expect(loadBatch).toHaveBeenCalledWith(twoBooks);
    expect(result.current.stateOf(1)).toBe("checked");
    expect(result.current.stateOf(2)).toBe("mixed");
    expect(result.current.stateOf(3)).toBe("unchecked");
  });

  it("returns the changed books after a toggle", async () => {
    const { result } = renderHook(() =>
      useBookCheckStates({
        open: true,
        bookIds: twoBooks,
        ids: [1, 2, 3],
        loadBatch,
        loadErrorMessage: "Failed",
      }),
    );
    await waitFor(() => expect(result.current.changes).toEqual([]));

    act(() => result.current.toggle(2)); // mixed -> checked
    expect(result.current.stateOf(2)).toBe("checked");
    expect(result.current.changes).toEqual([{ bookId: 11, ids: [1, 2] }]);

    act(() => result.current.toggle(2)); // checked -> unchecked
    act(() => result.current.toggle(2)); // unchecked -> mixed
    expect(result.current.stateOf(2)).toBe("mixed");
    expect(result.current.changes).toEqual([]);
  });

  it("has no changes to save until the items are loaded", () => {
    const { result } = renderHook(() =>
      useBookCheckStates({
        open: true,
        bookIds: oneBook,
        ids: [1],
        loadBatch: () => new Promise<Map<number, number[]>>(() => {}),
        loadErrorMessage: "Failed",
      }),
    );

    expect(result.current.changes).toBeNull();
  });

  // Saving without every book's items would overwrite items the dialog never saw
  it("logs and keeps no changes when loading fails", async () => {
    const { result } = renderHook(() =>
      useBookCheckStates({
        open: true,
        bookIds: oneBook,
        ids: [1],
        loadBatch: () => Promise.reject(new Error("boom")),
        loadErrorMessage: "Failed to fetch items",
      }),
    );

    await waitFor(() =>
      expect(logError).toHaveBeenCalledWith(expect.stringContaining("Failed to fetch items")),
    );
    await waitFor(() => expect(result.current.loadFailed).toBe(true));
    expect(result.current.changes).toBeNull();
  });

  it("keeps a failed load while closed and forgets it when it opens again", async () => {
    const failsOnce = vi
      .fn(loadBatch)
      .mockImplementationOnce(() => Promise.reject(new Error("boom")));
    const { result, rerender } = renderHook(
      ({ open }) =>
        useBookCheckStates({
          open,
          bookIds: oneBook,
          ids: [1],
          loadBatch: failsOnce,
          loadErrorMessage: "Failed",
        }),
      { initialProps: { open: true } },
    );
    await waitFor(() => expect(result.current.loadFailed).toBe(true));

    rerender({ open: false });
    expect(result.current.loadFailed).toBe(true);

    rerender({ open: true });
    await waitFor(() => expect(result.current.changes).toEqual([]));
    expect(result.current.loadFailed).toBe(false);
  });

  describe("when a load fails late", () => {
    /** Renders the hook with a load for book 10 that `failLate` rejects; other books load at once. */
    const renderWithSlowFailure = () => {
      const slow = deferred<Map<number, number[]>>();
      const slowLoadBatch = (bookIds: number[]) =>
        bookIds.includes(10) ? slow.promise : loadBatch(bookIds);
      const view = renderHook(
        ({ open, bookIds }) =>
          useBookCheckStates({
            open,
            bookIds,
            ids: [1],
            loadBatch: slowLoadBatch,
            loadErrorMessage: "Failed",
          }),
        { initialProps: { open: true, bookIds: oneBook } },
      );
      return { ...view, failLate: () => act(async () => slow.reject(new Error("boom"))) };
    };
    const otherBook = [11];

    it("ignores it for books the dialog no longer edits", async () => {
      const { result, rerender, failLate } = renderWithSlowFailure();

      rerender({ open: true, bookIds: otherBook });
      await waitFor(() => expect(result.current.stateOf(1)).toBe("checked"));
      await failLate();

      expect(logError).toHaveBeenCalledWith("Failed: Error: boom");
      expect(result.current.loadFailed).toBe(false);
      expect(result.current.stateOf(1)).toBe("checked");
    });

    it("ignores it after the dialog was closed", async () => {
      const { result, rerender, failLate } = renderWithSlowFailure();

      rerender({ open: false, bookIds: oneBook });
      await failLate();

      expect(logError).toHaveBeenCalledWith("Failed: Error: boom");
      expect(result.current.loadFailed).toBe(false);

      rerender({ open: true, bookIds: otherBook });
      await waitFor(() => expect(result.current.stateOf(1)).toBe("checked"));
      expect(result.current.loadFailed).toBe(false);
    });
  });

  it("ignores a late response for books the dialog no longer edits", async () => {
    let resolveFirst: (map: Map<number, number[]>) => void = () => {};
    const slowLoadBatch = vi.fn((bookIds: number[]) =>
      bookIds.includes(10)
        ? new Promise<Map<number, number[]>>((resolve) => {
            resolveFirst = resolve;
          })
        : Promise.resolve(new Map([[11, [3]]])),
    );
    const { result, rerender } = renderHook(
      ({ bookIds }) =>
        useBookCheckStates({
          open: true,
          bookIds,
          ids: [1, 3],
          loadBatch: slowLoadBatch,
          loadErrorMessage: "Failed",
        }),
      { initialProps: { bookIds: oneBook } },
    );

    rerender({ bookIds: [11] }); // the same array on every later render
    await waitFor(() => expect(result.current.stateOf(3)).toBe("checked"));
    await act(async () => resolveFirst(new Map([[10, [1]]])));

    expect(result.current.stateOf(1)).toBe("unchecked");
    expect(result.current.stateOf(3)).toBe("checked");
  });

  describe("sync mode (itemsByBook)", () => {
    it("computes initial checked/mixed/unchecked states synchronously without null changes", () => {
      const map = new Map<number, number[]>([
        [10, [1, 2]],
        [11, [1]],
      ]);
      const { result } = renderHook(() =>
        useBookCheckStates({
          open: true,
          itemsByBook: map,
          ids: [1, 2, 3],
        }),
      );

      expect(result.current.changes).toEqual([]);
      expect(result.current.stateOf(1)).toBe("checked");
      expect(result.current.stateOf(2)).toBe("mixed");
      expect(result.current.stateOf(3)).toBe("unchecked");

      act(() => result.current.toggle(2)); // mixed -> checked
      expect(result.current.stateOf(2)).toBe("checked");
      expect(result.current.changes).toEqual([{ bookId: 11, ids: [1, 2] }]);
      expect(result.current.loadFailed).toBe(false);
    });

    it("resets state when reopened for different books in sync mode", () => {
      const firstMap = new Map<number, number[]>([[10, [1]]]);
      const secondMap = new Map<number, number[]>([[20, [2]]]);
      const { result, rerender } = renderHook(
        ({ open, itemsByBook }) =>
          useBookCheckStates({
            open,
            itemsByBook,
            ids: [1, 2],
          }),
        { initialProps: { open: true, itemsByBook: firstMap } },
      );

      expect(result.current.stateOf(1)).toBe("checked");
      act(() => result.current.toggle(2));
      expect(result.current.stateOf(2)).toBe("checked");

      rerender({ open: false, itemsByBook: firstMap });
      rerender({ open: true, itemsByBook: secondMap });

      expect(result.current.stateOf(1)).toBe("unchecked");
      expect(result.current.stateOf(2)).toBe("checked");
      expect(result.current.changes).toEqual([]);
    });

    it("keeps changes non-null while closing in sync mode and resets on reopen", () => {
      const map = new Map<number, number[]>([[10, [1]]]);
      const { result, rerender } = renderHook(
        ({ open }) =>
          useBookCheckStates({
            open,
            itemsByBook: map,
            ids: [1, 2],
          }),
        { initialProps: { open: true } },
      );

      act(() => result.current.toggle(2));
      expect(result.current.changes).toEqual([{ bookId: 10, ids: [1, 2] }]);

      // Closing keeps changes non-null so dialog buttons do not flash disabled during exit animation.
      rerender({ open: false });
      expect(result.current.changes).not.toBeNull();

      // Reopening resets unsaved toggles even for the same books.
      rerender({ open: true });
      expect(result.current.stateOf(2)).toBe("unchecked");
      expect(result.current.changes).toEqual([]);
    });

    it("keeps changes null when itemsByBook is empty", () => {
      const empty = new Map<number, number[]>();
      const { result } = renderHook(() =>
        useBookCheckStates({
          open: true,
          itemsByBook: empty,
          ids: [1],
        }),
      );

      expect(result.current.changes).toBeNull();
    });
  });
});
