import { useCallback, useLayoutEffect, useRef } from "react";
import type { BookWithState } from "../../../domain/entities";
import { useAppDispatch, useAppStore } from "../../../store/store";
import {
  clearBookSelection,
  effectiveAnchor,
  endShiftRun,
  extendBookRange,
  selectAllBooks,
  selectBookRange,
  toggleBookSelection,
} from "../selectionSlice";
import { selectOrderedBooks } from "../selectors";
import { setSelectedSeriesId } from "../seriesSlice";
import { setSearchText } from "../slice";
import type { GridItem } from "../utils/BookshelfUtils";
import { shiftRangeEnd } from "./useGridKeyboardNavigation";

/** Options for {@link useGridSelection}. */
export interface GridSelectionOptions {
  /** The items the grid lists. */
  items: GridItem[];
  /** Opens a book. */
  onBookSelect?: (book: BookWithState) => void;
}

/** What a click or a key on the grid's items does. */
export interface GridSelection {
  /** Opens a clicked book, or selects it when a key is held or something is selected. */
  handleBookClick: (book: BookWithState, e: React.MouseEvent | React.KeyboardEvent) => void;
  /** Selects a book by its mark, or the range to it with Shift. */
  handleMarkClick: (book: BookWithState, e: React.MouseEvent) => void;
  /** Opens a series and clears the search, which would hide its volumes. */
  handleSeriesClick: (seriesId: number) => void;
  /** Opens a book whatever is selected. */
  handleOpenBook: (book: BookWithState) => void;
  /** Adds a book to the selection or takes it out. */
  handleToggleBook: (book: BookWithState) => void;
  /** Selects from the anchor to a book, or adds the book when there is no anchor. */
  handleRangeToBook: (book: BookWithState) => void;
  /** Closes the open series; false when none is open. */
  handleLeaveSeries: () => boolean;
  /** Clears the selection, else closes the open series; false when there was neither. */
  handleEscape: () => boolean;
  /** Extends or shrinks the running range while the focus moves from one item to another. */
  handleShiftMove: (from: number, to: number) => void;
  /** Selects every book listed. */
  handleSelectAll: () => void;
  /** Ends the running range. */
  handleEndShiftRun: () => void;
}

/**
 * Opens and selects the grid's items. Only `handleShiftMove` changes with the items.
 *
 * @param options - The items and how to open a book.
 * @returns The handlers for clicks and keys.
 */
export function useGridSelection({ items, onBookSelect }: GridSelectionOptions): GridSelection {
  const dispatch = useAppDispatch();
  // Read when an event needs it, so the handlers keep their identity.
  const store = useAppStore();

  const onBookSelectRef = useRef(onBookSelect);
  useLayoutEffect(() => {
    onBookSelectRef.current = onBookSelect;
  });

  const handleToggleBook = useCallback(
    (book: BookWithState) => {
      dispatch(toggleBookSelection(book.id));
    },
    [dispatch],
  );
  const handleRangeToBook = useCallback(
    (book: BookWithState) => {
      const orderedBookIds = selectOrderedBooks(store.getState()).map((b) => b.id);
      dispatch(selectBookRange({ bookId: book.id, orderedBookIds }));
    },
    [dispatch, store],
  );
  const handleBookClick = useCallback(
    (book: BookWithState, e: React.MouseEvent | React.KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey) {
        handleToggleBook(book);
      } else if (e.shiftKey) {
        handleRangeToBook(book);
      } else if (store.getState().bookshelfSelection.selectedCount > 0) {
        handleToggleBook(book);
      } else {
        onBookSelectRef.current?.(book);
      }
    },
    [handleToggleBook, handleRangeToBook, store],
  );

  const handleMarkClick = useCallback(
    (book: BookWithState, e: React.MouseEvent) => {
      if (e.shiftKey && !e.ctrlKey && !e.metaKey) {
        handleRangeToBook(book);
      } else {
        handleToggleBook(book);
      }
    },
    [handleToggleBook, handleRangeToBook],
  );

  const handleSeriesClick = useCallback(
    (seriesId: number) => {
      dispatch(setSelectedSeriesId(seriesId));
      dispatch(setSearchText(""));
    },
    [dispatch],
  );

  const handleOpenBook = useCallback((book: BookWithState) => {
    onBookSelectRef.current?.(book);
  }, []);
  const handleLeaveSeries = useCallback(() => {
    if (store.getState().series.selectedId === null) {
      return false;
    }
    dispatch(setSelectedSeriesId(null));
    return true;
  }, [dispatch, store]);
  const handleEscape = useCallback(() => {
    if (store.getState().bookshelfSelection.selectedCount > 0) {
      dispatch(clearBookSelection());
      return true;
    }
    return handleLeaveSeries();
  }, [dispatch, store, handleLeaveSeries]);

  const handleShiftMove = useCallback(
    (from: number, to: number) => {
      const state = store.getState();
      const orderedBookIds = selectOrderedBooks(state).map((b) => b.id);
      const fromItem = items[from];
      const fromBookId = fromItem?.type === "book" ? fromItem.data.id : null;
      const anchor = effectiveAnchor(state.bookshelfSelection, orderedBookIds, fromBookId);
      const end = shiftRangeEnd(items, to, anchor);
      if (end !== null) {
        dispatch(extendBookRange({ anchorFallbackId: fromBookId, endBookId: end, orderedBookIds }));
      }
    },
    [dispatch, store, items],
  );
  const handleSelectAll = useCallback(() => {
    dispatch(selectAllBooks(selectOrderedBooks(store.getState()).map((b) => b.id)));
  }, [dispatch, store]);
  const handleEndShiftRun = useCallback(() => {
    dispatch(endShiftRun());
  }, [dispatch]);

  return {
    handleBookClick,
    handleMarkClick,
    handleSeriesClick,
    handleOpenBook,
    handleToggleBook,
    handleRangeToBook,
    handleLeaveSeries,
    handleEscape,
    handleShiftMove,
    handleSelectAll,
    handleEndShiftRun,
  };
}
