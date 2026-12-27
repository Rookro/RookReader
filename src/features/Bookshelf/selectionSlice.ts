import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { setActiveView } from "../MainView/slice";
import { setSelectedSeriesId } from "./seriesSlice";
import { setSearchText, setSelectedCollection } from "./slice";
import { setSelectedTag } from "./tagSlice";

/** A Shift range being extended from the keyboard. */
export interface ShiftRun {
  /** The selection when the run started; the range is added to it. */
  base: Record<number, true>;
  /** The book the range starts from. */
  anchorBookId: number;
}

/** The books selected in the bookshelf grid. */
export interface BookshelfSelectionState {
  /** The selected books' ids. */
  selectedIds: Record<number, true>;
  /** How many books are selected. */
  selectedCount: number;
  /** The book a Shift range starts from: the last one toggled, or the first one of a range. */
  anchorBookId: number | null;
  /** The Shift range being extended, until another selection action ends it. */
  shiftRun: ShiftRun | null;
}

const initialState: BookshelfSelectionState = {
  selectedIds: {},
  selectedCount: 0,
  anchorBookId: null,
  shiftRun: null,
};

/** Empties the selection; the same state when there is nothing to empty. */
const clear = (state: BookshelfSelectionState) =>
  state.selectedCount === 0 && state.anchorBookId === null && state.shiftRun === null
    ? state
    : initialState;

/**
 * The book a Shift range starts from: the running range's anchor, else the anchor when something
 * is selected; `fallback` when there is none or it is no longer listed.
 */
export const effectiveAnchor = (
  state: BookshelfSelectionState,
  orderedBookIds: number[],
  fallback: number | null,
): number | null => {
  const anchor =
    state.shiftRun?.anchorBookId ?? (state.selectedCount > 0 ? state.anchorBookId : null);
  return anchor !== null && orderedBookIds.includes(anchor) ? anchor : fallback;
};

const selectionSlice = createSlice({
  name: "bookshelfSelection",
  initialState,
  reducers: {
    /** Adds the book to the selection or takes it out, and starts ranges from it. */
    toggleBookSelection(state, action: PayloadAction<number>) {
      const id = action.payload;
      state.shiftRun = null;
      if (state.selectedIds[id]) {
        delete state.selectedIds[id];
        state.selectedCount -= 1;
      } else {
        state.selectedIds[id] = true;
        state.selectedCount += 1;
      }
      state.anchorBookId = id;
    },
    /**
     * Adds the books from the anchor to this one, in the order given. Without an anchor, adds this
     * book and starts ranges from it.
     */
    selectBookRange(state, action: PayloadAction<{ bookId: number; orderedBookIds: number[] }>) {
      const { bookId, orderedBookIds } = action.payload;
      state.shiftRun = null;
      const to = orderedBookIds.indexOf(bookId);
      if (to === -1) return;
      const anchor = effectiveAnchor(state, orderedBookIds, null) ?? bookId;
      state.anchorBookId = anchor;
      const from = orderedBookIds.indexOf(anchor);
      for (let i = Math.min(from, to); i <= Math.max(from, to); i++) {
        const id = orderedBookIds[i];
        if (!state.selectedIds[id]) {
          state.selectedIds[id] = true;
          state.selectedCount += 1;
        }
      }
    },
    clearBookSelection: clear,
    /**
     * Sets the selection to the running range's base plus the books from its anchor to
     * `endBookId`, starting a run from the current selection when there is none or its anchor is
     * no longer listed.
     */
    extendBookRange(
      state,
      action: PayloadAction<{
        anchorFallbackId: number | null;
        endBookId: number;
        orderedBookIds: number[];
      }>,
    ) {
      const { anchorFallbackId, endBookId, orderedBookIds } = action.payload;
      const anchorBookId = effectiveAnchor(state, orderedBookIds, anchorFallbackId) ?? endBookId;
      const run =
        state.shiftRun?.anchorBookId === anchorBookId
          ? state.shiftRun
          : { base: { ...state.selectedIds }, anchorBookId };
      const selectedIds = { ...run.base };
      const from = orderedBookIds.indexOf(run.anchorBookId);
      const to = orderedBookIds.indexOf(endBookId);
      if (from !== -1 && to !== -1) {
        for (let i = Math.min(from, to); i <= Math.max(from, to); i++) {
          selectedIds[orderedBookIds[i]] = true;
        }
      }
      state.shiftRun = run;
      state.selectedIds = selectedIds;
      state.selectedCount = Object.keys(selectedIds).length;
      state.anchorBookId = run.anchorBookId;
    },
    /** Ends the running Shift range, so the next one starts from the selection as it is. */
    endShiftRun(state) {
      if (state.shiftRun === null) return state;
      state.shiftRun = null;
    },
    /** Selects exactly these books, keeping the anchor. */
    selectAllBooks(state, action: PayloadAction<number[]>) {
      state.selectedIds = Object.fromEntries(action.payload.map((id) => [id, true as const]));
      state.selectedCount = action.payload.length;
      state.shiftRun = null;
    },
  },
  extraReducers: (builder) => {
    // A selection made in one view would act on books the user can no longer see.
    builder
      .addCase(setSelectedCollection, clear)
      .addCase(setSelectedTag, clear)
      .addCase(setSelectedSeriesId, clear)
      .addCase(setSearchText, clear)
      .addCase(setActiveView, (state, action) =>
        action.payload === "bookshelf" ? clear(state) : state,
      );
  },
});

export const {
  toggleBookSelection,
  selectBookRange,
  clearBookSelection,
  extendBookRange,
  endShiftRun,
  selectAllBooks,
} = selectionSlice.actions;
export default selectionSlice.reducer;
