import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { setActiveView } from "../MainView/slice";
import { setSelectedSeriesId } from "./seriesSlice";
import { setSearchText, setSelectedCollection } from "./slice";
import { setSelectedTag } from "./tagSlice";

/** The books selected in the bookshelf grid. */
export interface BookshelfSelectionState {
  /** The selected books' ids. */
  selectedIds: Record<number, true>;
  /** How many books are selected. */
  selectedCount: number;
  /** The book a Shift range starts from: the last one toggled or chosen alone. */
  anchorBookId: number | null;
}

const initialState: BookshelfSelectionState = {
  selectedIds: {},
  selectedCount: 0,
  anchorBookId: null,
};

/** Empties the selection; the same state when there is nothing to empty. */
const clear = (state: BookshelfSelectionState) =>
  state.selectedCount === 0 && state.anchorBookId === null ? state : initialState;

const selectionSlice = createSlice({
  name: "bookshelfSelection",
  initialState,
  reducers: {
    /** Adds the book to the selection or takes it out, and starts ranges from it. */
    toggleBookSelection(state, action: PayloadAction<number>) {
      const id = action.payload;
      if (state.selectedIds[id]) {
        delete state.selectedIds[id];
        state.selectedCount -= 1;
      } else {
        state.selectedIds[id] = true;
        state.selectedCount += 1;
      }
      state.anchorBookId = id;
    },
    /** Adds the books from the anchor to the clicked one, in the order given. */
    selectBookRange(state, action: PayloadAction<{ bookId: number; orderedBookIds: number[] }>) {
      const { bookId, orderedBookIds } = action.payload;
      const from = state.anchorBookId === null ? -1 : orderedBookIds.indexOf(state.anchorBookId);
      const to = orderedBookIds.indexOf(bookId);
      if (from === -1 || to === -1) return;
      for (let i = Math.min(from, to); i <= Math.max(from, to); i++) {
        const id = orderedBookIds[i];
        if (!state.selectedIds[id]) {
          state.selectedIds[id] = true;
          state.selectedCount += 1;
        }
      }
    },
    /** Selects this book alone and starts ranges from it. */
    replaceBookSelection(_state, action: PayloadAction<number>) {
      return {
        selectedIds: { [action.payload]: true },
        selectedCount: 1,
        anchorBookId: action.payload,
      };
    },
    clearBookSelection: clear,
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

export const { toggleBookSelection, selectBookRange, replaceBookSelection, clearBookSelection } =
  selectionSlice.actions;
export default selectionSlice.reducer;
