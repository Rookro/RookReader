import { createSelector } from "@reduxjs/toolkit";
import type { BookWithState } from "../../domain/entities";
import type { RootState } from "../../store/store";
import { buildGridItems } from "./utils/BookshelfUtils";

/** The items the book grid shows, rebuilt only when one of their inputs changes. */
export const selectGridItems = createSelector(
  [
    (state: RootState) => state.collection.books,
    (state: RootState) => state.series.series,
    (state: RootState) => state.tag.selectedId,
    (state: RootState) => state.series.selectedId,
    (state: RootState) => state.collection.searchText,
    (state: RootState) => state.settings.bookshelf.sortOrder,
  ],
  (books, allSeries, tagId, selectedSeriesId, searchText, sortOrder) =>
    buildGridItems({ books, allSeries, tagId, selectedSeriesId, searchText, sortOrder }),
);

/** The books the grid shows, in display order; series are left out. */
export const selectOrderedBooks = createSelector([selectGridItems], (items) =>
  items.flatMap((item): BookWithState[] => (item.type === "book" ? [item.data] : [])),
);

/** The selected books the grid shows, in display order. */
export const selectSelectedBooks = createSelector(
  [selectOrderedBooks, (state: RootState) => state.bookshelfSelection.selectedIds],
  (books, selectedIds) => books.filter((book) => selectedIds[book.id]),
);

/** Whether the book is selected. */
export const selectIsBookSelected = (state: RootState, bookId: number): boolean =>
  state.bookshelfSelection.selectedIds[bookId] === true;

/** Whether any book is selected. */
export const selectHasSelection = (state: RootState): boolean =>
  state.bookshelfSelection.selectedCount > 0;

/** How many books are selected. */
export const selectSelectionCount = (state: RootState): number =>
  state.bookshelfSelection.selectedCount;
