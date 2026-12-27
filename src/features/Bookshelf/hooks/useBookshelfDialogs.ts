import { useCallback, useMemo, useState } from "react";
import type { BookWithState } from "../../../domain/entities";

/** Dialogs that act on a set of books. */
export type BookDialogType = "set-collections" | "set-tags" | "set-series" | "delete-books";

/** Every dialog hosted by the book grid. */
export type BookshelfDialogType = BookDialogType | "edit-series-order" | "rename-series" | null;

/** How a book dialog ended. */
export type DialogOutcome = "confirmed" | "cancelled";

/** A dialog or menu opened from a grid item: its key and index at the time. */
export type GridOrigin = { kind: "grid"; key: string; index: number };

/** Where a dialog was opened from, so the focus can go back there. */
export type DialogOrigin = GridOrigin | { kind: "actionBar" } | { kind: "pointer" };

/** What a book dialog acts on besides its books. */
export interface BookDialogOptions {
  /** Whether the books are the selection, which a confirm then clears. */
  onSelection: boolean;
  /** Where the dialog was opened from. */
  origin: DialogOrigin;
}

interface BookshelfDialogState {
  type: BookshelfDialogType;
  /** Target books of a book dialog; kept after close so the closing animation has content. */
  books: BookWithState[];
  /** Target series of the edit-order and rename dialogs; kept after close like the books. */
  seriesId: number | null;
  /** Whether the books are the selection; kept after close like the books. */
  onSelection: boolean;
  /** Where the dialog was opened from; kept after close like the books. */
  origin: DialogOrigin;
  /** Counts the openings, so a late result can tell its dialog has gone. */
  session: number;
}

/** Owns which bookshelf dialog is open and what it targets. */
export function useBookshelfDialogs() {
  const [state, setState] = useState<BookshelfDialogState>({
    type: null,
    books: [],
    seriesId: null,
    onSelection: false,
    origin: { kind: "pointer" },
    session: 0,
  });

  const openDialog = useCallback(
    (type: BookDialogType, books: BookWithState[], { onSelection, origin }: BookDialogOptions) => {
      setState((prev) => ({
        type,
        books,
        seriesId: null,
        onSelection,
        origin,
        session: prev.session + 1,
      }));
    },
    [],
  );

  const openSeriesDialog = useCallback(
    (type: "edit-series-order" | "rename-series", seriesId: number, origin: DialogOrigin) => {
      setState((prev) => ({
        type,
        books: [],
        seriesId,
        onSelection: false,
        origin,
        session: prev.session + 1,
      }));
    },
    [],
  );

  const openEditSeriesOrderDialog = useCallback(
    (seriesId: number, origin: DialogOrigin) =>
      openSeriesDialog("edit-series-order", seriesId, origin),
    [openSeriesDialog],
  );

  const openRenameSeriesDialog = useCallback(
    (seriesId: number, origin: DialogOrigin) => openSeriesDialog("rename-series", seriesId, origin),
    [openSeriesDialog],
  );

  const closeDialog = useCallback(() => {
    setState((prev) => ({ ...prev, type: null }));
  }, []);

  const dialogBookIds = useMemo(() => state.books.map((b) => b.id), [state.books]);

  return {
    dialogType: state.type,
    dialogBooks: state.books,
    dialogBookIds,
    dialogSeriesId: state.seriesId,
    dialogOnSelection: state.onSelection,
    dialogOrigin: state.origin,
    dialogSession: state.session,
    openDialog,
    openEditSeriesOrderDialog,
    openRenameSeriesDialog,
    closeDialog,
  };
}
