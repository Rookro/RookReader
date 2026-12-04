import { describe, expect, it } from "vitest";
import { setActiveView } from "../MainView/slice";
import selectionReducer, {
  type BookshelfSelectionState,
  clearBookSelection,
  replaceBookSelection,
  selectBookRange,
  toggleBookSelection,
} from "./selectionSlice";
import { setSelectedSeriesId } from "./seriesSlice";
import { setSearchText, setSelectedCollection } from "./slice";
import { setSelectedTag } from "./tagSlice";

const empty: BookshelfSelectionState = { selectedIds: {}, selectedCount: 0, anchorBookId: null };

/** A selection of `ids` with `anchor`. */
const selected = (ids: number[], anchor: number | null): BookshelfSelectionState => ({
  selectedIds: Object.fromEntries(ids.map((id) => [id, true as const])),
  selectedCount: ids.length,
  anchorBookId: anchor,
});

describe("selectionSlice", () => {
  it("toggles a book on and off and anchors on it", () => {
    const on = selectionReducer(empty, toggleBookSelection(3));
    expect(on).toEqual(selected([3], 3));

    const off = selectionReducer(selected([3, 5], 5), toggleBookSelection(3));
    expect(off).toEqual(selected([5], 3));
  });

  it("adds the books from the anchor to the clicked one, in the given order", () => {
    const state = selectionReducer(
      selected([5, 3], 3),
      selectBookRange({ bookId: 1, orderedBookIds: [5, 3, 8, 1] }),
    );
    expect(state).toEqual(selected([5, 3, 8, 1], 3));
  });

  it("selects a range backwards from the anchor", () => {
    const state = selectionReducer(
      selected([1], 1),
      selectBookRange({ bookId: 3, orderedBookIds: [5, 3, 8, 1] }),
    );
    expect(state.selectedIds).toEqual({ 3: true, 8: true, 1: true });
    expect(state.selectedCount).toBe(3);
    expect(state.anchorBookId).toBe(1);
  });

  it("leaves the selection alone when the anchor or the clicked book is not listed", () => {
    const start = selected([3], 3);
    expect(selectionReducer(start, selectBookRange({ bookId: 1, orderedBookIds: [5, 8, 1] }))).toBe(
      start,
    );
    expect(
      selectionReducer(start, selectBookRange({ bookId: 9, orderedBookIds: [5, 3, 8, 1] })),
    ).toBe(start);
  });

  it("replaces the selection with one book and anchors on it", () => {
    expect(selectionReducer(selected([1, 2], 1), replaceBookSelection(7))).toEqual(
      selected([7], 7),
    );
  });

  it("clears the selection and its anchor, and changes nothing when already empty", () => {
    expect(selectionReducer(selected([1, 2], 1), clearBookSelection())).toEqual(empty);
    expect(selectionReducer(empty, clearBookSelection())).toBe(empty);
  });

  it("clears an anchor left after toggling the last book off", () => {
    const toggledOff = selectionReducer(selected([3], 3), toggleBookSelection(3));
    expect(toggledOff).toEqual(selected([], 3));
    expect(selectionReducer(toggledOff, clearBookSelection())).toEqual(empty);
  });

  it.each([
    ["a collection is chosen", setSelectedCollection(2)],
    ["a tag is chosen", setSelectedTag(4)],
    ["a series is opened", setSelectedSeriesId(10)],
    ["the search changes", setSearchText("abc")],
    ["the bookshelf is shown", setActiveView("bookshelf")],
  ])("clears when %s", (_, action) => {
    expect(selectionReducer(selected([1, 2], 1), action)).toEqual(empty);
  });

  it("keeps the selection when the reader is shown", () => {
    const start = selected([1, 2], 1);
    expect(selectionReducer(start, setActiveView("reader"))).toBe(start);
  });
});
