import { describe, expect, it } from "vitest";
import type { RootState } from "../../store/store";
import { createMockBookWithState, createMockSeries } from "../../test/factories";
import { createBasePreloadedState } from "../../test/utils";
import { readingBookTarget } from "./readingBookTarget";

const standalone = createMockBookWithState({ id: 1, displayName: "Alpha", seriesId: null });
const volume = createMockBookWithState({ id: 2, displayName: "Beta", seriesId: 7, tagIds: [3] });

/** All Books loaded with both books; `adjust` changes the rest. */
const stateWith = (adjust: (state: RootState) => void = () => {}): RootState => {
  const state = createBasePreloadedState() as RootState;
  state.collection = {
    ...state.collection,
    books: [standalone, volume],
    status: "succeeded",
    booksCollection: { id: null },
  };
  state.series = { ...state.series, series: [createMockSeries({ id: 7, name: "Gamma" })] };
  adjust(state);
  return state;
};
const reading =
  (book: typeof standalone | null, isLoading = false) =>
  (state: RootState) => {
    state.reader = { ...state.reader, book, isLoading };
  };

describe("readingBookTarget", () => {
  it("returns null with no reading book or while it loads", () => {
    expect(readingBookTarget(stateWith(reading(null)))).toBeNull();
    expect(readingBookTarget(stateWith(reading(standalone, true)))).toBeNull();
  });

  it("keeps the filters when the book is listed at the top level", () => {
    expect(readingBookTarget(stateWith(reading(standalone)))).toEqual({
      key: "book:1",
      seriesId: null,
      resetFilters: false,
    });
  });

  it("keeps the filters and opens the series when the book is a listed volume", () => {
    expect(readingBookTarget(stateWith(reading(volume)))).toEqual({
      key: "book:2",
      seriesId: 7,
      resetFilters: false,
    });
  });

  it("resets the filters when the tag, the search or the collection hides the book", () => {
    const byTag = stateWith((state) => {
      reading(standalone)(state);
      state.tag = { ...state.tag, selectedId: 3 };
    });
    const bySearch = stateWith((state) => {
      reading(standalone)(state);
      state.collection.searchText = "Beta";
    });
    const byCollection = stateWith((state) => {
      reading(standalone)(state);
      state.collection.selectedId = 5;
      state.collection.booksCollection = { id: 5 };
      state.collection.books = [volume];
    });
    for (const state of [byTag, bySearch, byCollection]) {
      expect(readingBookTarget(state)?.resetFilters).toBe(true);
    }
  });

  it.each([
    ["keeps", "the series' name", "gamma", false],
    ["resets", "another volume only", "delta", true],
  ])("%s a search for %s", (_what, _text, searchText, resetFilters) => {
    const state = stateWith((s) => {
      reading(volume)(s);
      s.collection.books.push(
        createMockBookWithState({ id: 3, displayName: "Delta", seriesId: 7 }),
      );
      s.collection.searchText = searchText;
    });
    expect(readingBookTarget(state)?.resetFilters).toBe(resetFilters);
  });

  it("resets the filters while the books are not the selected collection's yet", () => {
    const state = stateWith((s) => {
      reading(standalone)(s);
      s.collection.selectedId = 5; // just chosen; the store still holds All Books
    });
    expect(readingBookTarget(state)?.resetFilters).toBe(true);
  });

  it("decides with the library's copy, not the reader's stale one", () => {
    const state = stateWith(reading({ ...volume, seriesId: null, tagIds: [] }));
    expect(readingBookTarget(state)).toEqual({ key: "book:2", seriesId: 7, resetFilters: false });
  });
});
