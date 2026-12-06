import { describe, expect, it } from "vitest";
import { rootReducer } from "../../store/rootReducer";
import { createMockBookWithState, createMockSeries } from "../../test/factories";
import { createBasePreloadedState } from "../../test/utils";
import { setActiveView } from "../MainView/slice";
import {
  selectGridItems,
  selectIsBookSelected,
  selectOrderedBooks,
  selectSelectedBooks,
  selectSelectionCount,
} from "./selectors";
import { setSearchText } from "./slice";
import { setSelectedTag } from "./tagSlice";

describe("selectGridItems", () => {
  const series = createMockSeries({ id: 10, name: "Series" });
  const volume = createMockBookWithState({ id: 1, displayName: "Vol 1", seriesId: 10 });
  const standalone = createMockBookWithState({
    id: 2,
    displayName: "Standalone",
    seriesId: null,
    tagIds: [5],
  });

  const stateWithBooks = () => {
    const state = createBasePreloadedState();
    state.collection.books = [volume, standalone];
    state.series.series = [series];
    return state;
  };

  it("builds the grid items from the store", () => {
    const items = selectGridItems(stateWithBooks());
    expect(items.map((item) => item.type)).toEqual(["series", "book"]);
  });

  it("returns the same array while its inputs are unchanged", () => {
    const state = stateWithBooks();
    const first = selectGridItems(state);

    // A change elsewhere in the store must not rebuild the items.
    const next = rootReducer(state, setActiveView("bookshelf"));
    expect(selectGridItems(next)).toBe(first);
  });

  it("rebuilds when the search text or the tag filter changes", () => {
    const state = stateWithBooks();
    const first = selectGridItems(state);

    const searched = rootReducer(state, setSearchText("stand"));
    expect(selectGridItems(searched)).not.toBe(first);
    expect(selectGridItems(searched).map((item) => item.type)).toEqual(["book"]);

    const tagged = rootReducer(state, setSelectedTag(5));
    expect(selectGridItems(tagged).map((item) => item.type)).toEqual(["book"]);
  });
});

describe("selection selectors", () => {
  const series = createMockSeries({ id: 10, name: "Series" });
  const volume = createMockBookWithState({ id: 1, displayName: "Vol 1", seriesId: 10 });
  const b = createMockBookWithState({ id: 7, displayName: "B", seriesId: null });
  const a = createMockBookWithState({ id: 9, displayName: "A", seriesId: null });

  const state = (selectedIds: number[]) => {
    const s = createBasePreloadedState();
    s.collection.books = [volume, b, a];
    s.series.series = [series];
    s.settings.bookshelf.sortOrder = "name_asc";
    s.bookshelfSelection = {
      selectedIds: Object.fromEntries(selectedIds.map((id) => [id, true as const])),
      selectedCount: selectedIds.length,
      anchorBookId: null,
      shiftRun: null,
    };
    return s;
  };

  it("lists the shown books in display order, without series", () => {
    const s = state([]);
    expect(selectOrderedBooks(s).map((book) => book.id)).toEqual([9, 7]);
    expect(selectOrderedBooks(s)).toBe(selectOrderedBooks(s));
  });

  it("lists the selected books in display order, leaving out those not shown", () => {
    expect(selectSelectedBooks(state([7, 9, 1])).map((book) => book.id)).toEqual([9, 7]);
  });

  it("tells whether a book is selected and how many are", () => {
    const s = state([7]);
    expect(selectIsBookSelected(s, 7)).toBe(true);
    expect(selectIsBookSelected(s, 9)).toBe(false);
    expect(selectSelectionCount(s)).toBe(1);
  });
});
