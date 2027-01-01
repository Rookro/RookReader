import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { BookWithState } from "../../../domain/entities";
import { createMockBookWithState, createMockSeries } from "../../../test/factories";
import { createBasePreloadedState, createTestStore, createTestWrapper } from "../../../test/utils";
import { loadBook } from "../../BookReader/slice";
import { setSelectedSeriesId } from "../seriesSlice";
import { fetchBooksInSelectedCollection, setSelectedCollection } from "../slice";
import { useRevealReadingBook } from "./useRevealReadingBook";

describe("useRevealReadingBook", () => {
  const series = createMockSeries({ id: 10, name: "Saga" });
  const otherSeries = createMockSeries({ id: 20, name: "Other Saga" });
  const volume1 = createMockBookWithState({ id: 1, displayName: "Saga 1", seriesId: 10 });
  const volume2 = createMockBookWithState({ id: 2, displayName: "Saga 2", seriesId: 10 });
  const otherVolume = createMockBookWithState({ id: 3, displayName: "Other 1", seriesId: 20 });
  const standalone = createMockBookWithState({ id: 4, displayName: "Standalone" });

  const setup = ({
    readingBook = volume2,
    books = [volume1, volume2, otherVolume, standalone],
    booksStatus = "succeeded",
    selectedSeriesId = null,
    tagId = null,
    searchText = "",
    readerLoading = false,
    booksRefreshing = false,
    enabled = true,
  }: {
    readingBook?: BookWithState | null;
    books?: BookWithState[];
    booksStatus?: "idle" | "loading" | "succeeded" | "failed";
    selectedSeriesId?: number | null;
    tagId?: number | null;
    searchText?: string;
    readerLoading?: boolean;
    booksRefreshing?: boolean;
    enabled?: boolean;
  } = {}) => {
    const state = createBasePreloadedState();
    state.reader.book = readingBook;
    state.reader.history = ["/s/v2.zip"];
    state.reader.historyIndex = 0;
    state.reader.isLoading = readerLoading;
    state.collection.books = books;
    state.collection.status = booksStatus;
    state.collection.isRefreshing = booksRefreshing;
    // The request a test's fulfilled action answers.
    state.collection.booksRequestId = "request-id";
    state.collection.searchText = searchText;
    state.series.series = [series, otherSeries];
    state.series.status = "succeeded";
    state.series.selectedId = selectedSeriesId;
    state.tag.selectedId = tagId;
    const store = createTestStore(state);
    renderHook(() => useRevealReadingBook(enabled), { wrapper: createTestWrapper({ store }) });
    return store;
  };

  it("disabled: does not enter the reading book's series", () => {
    const store = setup({ enabled: false });
    expect(store.getState().series.selectedId).toBeNull();
  });

  it("opens the series that holds the reading book", () => {
    const store = setup();

    expect(store.getState().series.selectedId).toBe(10);
  });

  it.each([
    ["the series' name", "Saga"],
    ["the reading book", "2"],
  ])("keeps a search for %s, as clicking the cover does", (_what, searchText) => {
    const store = setup({ searchText });

    expect(store.getState().series.selectedId).toBe(10);
    expect(store.getState().collection.searchText).toBe(searchText);
  });

  it.each([
    ["opens the series", null],
    ["finds the series open", 10],
  ])("clears a search that shows only another volume when it %s", (_what, selectedSeriesId) => {
    const store = setup({ searchText: "1", selectedSeriesId });

    expect(store.getState().series.selectedId).toBe(10);
    expect(store.getState().collection.searchText).toBe("");
  });

  it("switches from another open series to the reading book's series", () => {
    const store = setup({ selectedSeriesId: 20 });

    expect(store.getState().series.selectedId).toBe(10);
  });

  it("returns to the top level when the reading book is not in a series", () => {
    const store = setup({ readingBook: standalone, selectedSeriesId: 20, searchText: "Stand" });

    expect(store.getState().series.selectedId).toBeNull();
    expect(store.getState().collection.searchText).toBe("Stand");
  });

  it("leaves the bookshelf alone when the reading book is not in the collection", () => {
    const store = setup({ books: [otherVolume, standalone], selectedSeriesId: 20 });

    expect(store.getState().series.selectedId).toBe(20);
  });

  it("leaves the bookshelf alone when the tag filter hides the reading book", () => {
    const store = setup({ tagId: 99 });

    expect(store.getState().series.selectedId).toBeNull();
  });

  it("leaves the bookshelf alone when the search hides the reading book's series", () => {
    const store = setup({ searchText: "Standalone" });

    expect(store.getState().series.selectedId).toBeNull();
    expect(store.getState().collection.searchText).toBe("Standalone");
  });

  // The reader forgets its book while the next one opens; deciding then would miss it
  it("waits while the reader is opening a book", () => {
    const store = setup({ readerLoading: true });

    expect(store.getState().series.selectedId).toBeNull();

    act(() => {
      store.dispatch(
        loadBook.fulfilled(
          {
            entries: ["p1"],
            isDirectory: false,
            isNovel: false,
            hasPreviews: false,
            book: volume2,
            readingDirection: "rtl",
          },
          "r",
          "/s/v2.zip",
        ),
      );
    });

    expect(store.getState().series.selectedId).toBe(10);
  });

  // A refetch in place keeps the old list on screen; deciding on it could miss the book
  it("waits while the books are being refetched, then reveals", () => {
    const store = setup({ booksRefreshing: true });

    expect(store.getState().series.selectedId).toBeNull();

    act(() => {
      store.dispatch(
        fetchBooksInSelectedCollection.fulfilled([volume1, volume2], "request-id", null),
      );
    });

    expect(store.getState().series.selectedId).toBe(10);
  });

  it("waits for the books to finish loading", () => {
    const store = setup({ books: [], booksStatus: "loading" });
    expect(store.getState().series.selectedId).toBeNull();

    act(() => {
      store.dispatch(
        fetchBooksInSelectedCollection.fulfilled([volume1, volume2], "request-id", null),
      );
    });

    expect(store.getState().series.selectedId).toBe(10);
  });

  // The grid, and this hook with it, mounts once per visit to the bookshelf.
  it("reveals once per mount, so going back with the breadcrumb sticks", () => {
    const store = setup();
    expect(store.getState().series.selectedId).toBe(10);

    act(() => {
      store.dispatch(setSelectedSeriesId(null));
    });
    expect(store.getState().series.selectedId).toBeNull();

    // The next visit mounts it again.
    renderHook(() => useRevealReadingBook(true), { wrapper: createTestWrapper({ store }) });
    expect(store.getState().series.selectedId).toBe(10);
  });

  it("does not reopen the series after the collection is switched", () => {
    const store = setup();
    expect(store.getState().series.selectedId).toBe(10);

    act(() => {
      store.dispatch(setSelectedCollection(2));
    });
    act(() => {
      store.dispatch(fetchBooksInSelectedCollection.fulfilled([volume1, volume2], "request-id", 2));
    });

    expect(store.getState().series.selectedId).toBeNull();
  });
});
