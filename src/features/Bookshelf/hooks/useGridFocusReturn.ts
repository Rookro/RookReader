import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { useAfterCommit } from "../../../hooks/useAfterCommit";
import { useAppDispatch, useAppStore } from "../../../store/store";
import { useBookshelfKeyboard } from "../BookshelfKeyboardContext";
import type { GridFocusStore } from "../components/GridFocusContext";
import { clearBookSelection } from "../selectionSlice";
import type { GridItem } from "../utils/BookshelfUtils";
import type { DialogOutcome, GridOrigin, useBookshelfDialogs } from "./useBookshelfDialogs";
import { itemKey } from "./useGridKeyboardNavigation";

/** Options for {@link useGridFocusReturn}. */
export interface GridFocusReturnOptions {
  /** The items the grid lists. */
  items: GridItem[];
  /** The items of the last commit. */
  itemsRef: RefObject<GridItem[]>;
  /** The grid's focus. */
  focus: GridFocusStore;
  /** Scrolls the cell at an index into view, if any. */
  scrollToIndex: (index: number) => void;
  /** The bookshelf's dialogs, which this hook closes. */
  dialogs: ReturnType<typeof useBookshelfDialogs>;
}

/** Closes the dialogs and returns the focus to the grid. */
export interface GridFocusReturn {
  /** The origin of a menu or dialog opened from the item at `index`. */
  gridOrigin: (index: number) => GridOrigin;
  /** Focuses the origin's item once the closing menu or dialog has let go of the focus. */
  restoreGridFocus: (origin: GridOrigin) => void;
  /** Closes a dialog that acts on books. */
  handleCloseDialog: (outcome: DialogOutcome) => void;
  /** Closes a dialog that acts on a series. */
  handleCloseSeriesDialog: () => void;
}

/**
 * Closes the bookshelf's dialogs and returns the focus to the grid item a dialog or menu came from,
 * found again by its key, also when the list changes afterwards, until the user's next input.
 *
 * The focus is asked for through the keyboard context, which hands the request to the area that
 * `useGridFocusTarget` registers.
 *
 * @param options - The items, the grid's focus and the dialogs.
 * @returns The origin of an item, and the handlers that close a dialog and return the focus.
 */
export function useGridFocusReturn({
  items,
  itemsRef,
  focus,
  scrollToIndex,
  dialogs,
}: GridFocusReturnOptions): GridFocusReturn {
  const { dialogType, dialogOnSelection, dialogOrigin, dialogSession, closeDialog } = dialogs;
  const dispatch = useAppDispatch();
  const store = useAppStore();
  const { onUserInput, requestGridFocus } = useBookshelfKeyboard();

  // The item a dialog or menu came from; a later refetch finds it again until the next input.
  const restoredOriginRef = useRef<GridOrigin | null>(null);
  useEffect(
    () =>
      onUserInput(() => {
        restoredOriginRef.current = null;
      }),
    [onUserInput],
  );

  const afterCommit = useAfterCommit();
  const gridOrigin = useCallback(
    (index: number): GridOrigin => ({ kind: "grid", key: itemKey(itemsRef.current[index]), index }),
    [itemsRef],
  );
  /** Where the origin's item is now: its key, else for a book the series card that holds it. */
  const findOrigin = useCallback(
    (origin: GridOrigin) => {
      const listed = itemsRef.current;
      const found = listed.findIndex((item) => itemKey(item) === origin.key);
      if (found !== -1 || !origin.key.startsWith("book:")) {
        return found;
      }
      const book = store.getState().collection.books.find((b) => `book:${b.id}` === origin.key);
      return book?.seriesId == null
        ? -1
        : listed.findIndex((item) => itemKey(item) === `series:${book.seriesId}`);
    },
    [store, itemsRef],
  );
  const restoreGridFocus = useCallback(
    (origin: GridOrigin) => {
      afterCommit(() => {
        restoredOriginRef.current = origin;
        const listed = itemsRef.current;
        if (listed.length === 0) {
          requestGridFocus();
          return;
        }
        const found = findOrigin(origin);
        requestGridFocus(found !== -1 ? found : Math.min(origin.index, listed.length - 1));
      });
    },
    [afterCommit, requestGridFocus, findOrigin, itemsRef],
  );
  // The books-changed refetch lands after the restore: the focus follows the item.
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-resolved whenever the items change.
  useEffect(() => {
    const origin = restoredOriginRef.current;
    if (!origin) {
      return;
    }
    const found = findOrigin(origin);
    if (found !== -1 && found !== focus.getFocusedIndex()) {
      focus.setFocusedIndex(found);
      scrollToIndex(found);
    }
  }, [items, findOrigin, focus, scrollToIndex]);

  // A save that finishes after its dialog was cancelled, or replaced, is not that dialog's close.
  const openSessionRef = useRef<number | null>(null);
  useLayoutEffect(() => {
    openSessionRef.current = dialogType === null ? null : dialogSession;
  });
  // A confirmed book dialog has acted on the selection; a cancelled one has not.
  const handleCloseDialog = useCallback(
    (outcome: DialogOutcome) => {
      if (openSessionRef.current !== dialogSession) {
        return;
      }
      closeDialog();
      const clearsSelection = outcome === "confirmed" && dialogOnSelection;
      if (clearsSelection) {
        dispatch(clearBookSelection());
      }
      if (dialogOrigin.kind === "grid") {
        restoreGridFocus(dialogOrigin);
      } else if (dialogOrigin.kind === "actionBar" && clearsSelection) {
        // The bar goes away with the selection.
        afterCommit(() => requestGridFocus());
      }
    },
    [
      dialogSession,
      closeDialog,
      dispatch,
      dialogOnSelection,
      dialogOrigin,
      restoreGridFocus,
      afterCommit,
      requestGridFocus,
    ],
  );
  const handleCloseSeriesDialog = useCallback(() => {
    if (openSessionRef.current !== dialogSession) {
      return;
    }
    closeDialog();
    if (dialogOrigin.kind === "grid") {
      restoreGridFocus(dialogOrigin);
    }
  }, [dialogSession, closeDialog, dialogOrigin, restoreGridFocus]);

  return { gridOrigin, restoreGridFocus, handleCloseDialog, handleCloseSeriesDialog };
}
