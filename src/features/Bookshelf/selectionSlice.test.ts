import { describe, expect, it } from "vitest";
import { setActiveView } from "../MainView/slice";
import selectionReducer, {
  type BookshelfSelectionState,
  clearBookSelection,
  effectiveAnchor,
  endShiftRun,
  extendBookRange,
  selectAllBooks,
  selectBookRange,
  toggleBookSelection,
} from "./selectionSlice";
import { setSelectedSeriesId } from "./seriesSlice";
import { setSearchText, setSelectedCollection } from "./slice";
import { setSelectedTag } from "./tagSlice";

const empty: BookshelfSelectionState = {
  selectedIds: {},
  selectedCount: 0,
  anchorBookId: null,
  shiftRun: null,
};

/** A selection of `ids` with `anchor`. */
const selected = (ids: number[], anchor: number | null): BookshelfSelectionState => ({
  selectedIds: Object.fromEntries(ids.map((id) => [id, true as const])),
  selectedCount: ids.length,
  anchorBookId: anchor,
  shiftRun: null,
});

/** The selected ids, sorted. */
const ids = (state: BookshelfSelectionState) =>
  Object.keys(state.selectedIds)
    .map(Number)
    .sort((a, b) => a - b);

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

  it.each([
    ["nothing is selected", empty],
    ["the last book was taken out", selected([], 3)],
  ])("a range selects the book and starts from it when %s", (_, start) => {
    const state = selectionReducer(
      start,
      selectBookRange({ bookId: 8, orderedBookIds: [5, 3, 8, 1] }),
    );
    expect(state).toEqual(selected([8], 8));
  });

  it("a range whose start is no longer listed adds the book and starts from it", () => {
    const state = selectionReducer(
      selected([3, 5], 3),
      selectBookRange({ bookId: 1, orderedBookIds: [5, 8, 1] }),
    );
    expect(state).toEqual(selected([3, 5, 1], 1));
  });

  it("a range to a book that is not listed changes nothing", () => {
    const start = selected([3], 3);
    expect(
      selectionReducer(start, selectBookRange({ bookId: 9, orderedBookIds: [5, 3, 8, 1] })),
    ).toBe(start);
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

  describe("Shift runs", () => {
    const order = [1, 2, 3, 4, 5];

    it("a run grows from the focused book and shrinks when it moves back", () => {
      let s = selectionReducer(
        empty,
        extendBookRange({ anchorFallbackId: 2, endBookId: 3, orderedBookIds: order }),
      );
      expect(ids(s)).toEqual([2, 3]);
      s = selectionReducer(
        s,
        extendBookRange({ anchorFallbackId: 3, endBookId: 4, orderedBookIds: order }),
      );
      expect(ids(s)).toEqual([2, 3, 4]);
      s = selectionReducer(
        s,
        extendBookRange({ anchorFallbackId: 4, endBookId: 2, orderedBookIds: order }),
      );
      expect(ids(s)).toEqual([2]);
      expect(s.selectedCount).toBe(1);
      expect(s.anchorBookId).toBe(2);
    });

    it("a run keeps the selection it started from and uses its anchor", () => {
      let s = selectionReducer(empty, toggleBookSelection(5));
      s = selectionReducer(
        s,
        extendBookRange({ anchorFallbackId: 1, endBookId: 3, orderedBookIds: order }),
      );
      expect(ids(s)).toEqual([3, 4, 5]);
      s = selectionReducer(
        s,
        extendBookRange({ anchorFallbackId: 3, endBookId: 5, orderedBookIds: order }),
      );
      expect(ids(s)).toEqual([5]);
    });

    it("a new run after endShiftRun never undoes the earlier one", () => {
      let s = selectionReducer(
        empty,
        extendBookRange({ anchorFallbackId: 1, endBookId: 2, orderedBookIds: order }),
      );
      s = selectionReducer(s, endShiftRun());
      s = selectionReducer(
        s,
        extendBookRange({ anchorFallbackId: 4, endBookId: 5, orderedBookIds: order }),
      );
      expect(ids(s)).toEqual([1, 2, 3, 4, 5]);
      s = selectionReducer(
        s,
        extendBookRange({ anchorFallbackId: 5, endBookId: 1, orderedBookIds: order }),
      );
      expect(ids(s)).toEqual([1, 2]);
    });

    it("effectiveAnchor ignores an anchor left by a selection that is now empty", () => {
      let s = selectionReducer(empty, toggleBookSelection(4));
      s = selectionReducer(s, toggleBookSelection(4));
      expect(effectiveAnchor(s, order, 2)).toBe(2);
    });

    it("effectiveAnchor uses the run's anchor, then a listed anchor, then the fallback", () => {
      const running = selectionReducer(
        empty,
        extendBookRange({ anchorFallbackId: 3, endBookId: 4, orderedBookIds: order }),
      );
      expect(effectiveAnchor(running, order, 1)).toBe(3);
      expect(effectiveAnchor(selected([2], 2), order, 1)).toBe(2);
      expect(effectiveAnchor(selected([9], 9), order, 1)).toBe(1);
      expect(effectiveAnchor(running, [1, 2, 4], 1)).toBe(1);
    });

    it("a run whose start is no longer listed starts anew from the focused book", () => {
      let s = selectionReducer(
        empty,
        extendBookRange({ anchorFallbackId: 1, endBookId: 2, orderedBookIds: order }),
      );
      s = selectionReducer(
        s,
        extendBookRange({ anchorFallbackId: 3, endBookId: 4, orderedBookIds: [2, 3, 4, 5] }),
      );
      expect(ids(s)).toEqual([1, 2, 3, 4]);
      expect(s.anchorBookId).toBe(3);
    });

    it("starts from endBookId when there is no anchor and no fallback", () => {
      const s = selectionReducer(
        empty,
        extendBookRange({ anchorFallbackId: null, endBookId: 4, orderedBookIds: order }),
      );
      expect(ids(s)).toEqual([4]);
    });

    it("selectAllBooks selects the shown books and ends the run; other actions end it too", () => {
      const started = selectionReducer(
        empty,
        extendBookRange({ anchorFallbackId: 1, endBookId: 2, orderedBookIds: order }),
      );
      const all = selectionReducer(started, selectAllBooks(order));
      expect(ids(all)).toEqual(order);
      expect(all.selectedCount).toBe(5);
      expect(all.anchorBookId).toBe(1);
      expect(all.shiftRun).toBeNull();
      for (const action of [
        toggleBookSelection(1),
        clearBookSelection(),
        selectBookRange({ bookId: 3, orderedBookIds: order }),
        selectBookRange({ bookId: 9, orderedBookIds: order }),
        setSelectedCollection(2),
        setSelectedTag(4),
        setSelectedSeriesId(10),
        setSearchText("abc"),
        setActiveView("bookshelf"),
      ]) {
        expect(selectionReducer(started, action).shiftRun).toBeNull();
      }
    });

    it("endShiftRun without a run returns the same state", () => {
      expect(selectionReducer(empty, endShiftRun())).toBe(empty);
    });
  });
});
