import { createContext, useContext } from "react";
import type { BookWithState, Series } from "../../../domain/entities";
import type { BookDialogOptions, BookDialogType, DialogOrigin } from "../hooks/useBookshelfDialogs";

export interface BookshelfActions {
  /** Opens a specific dialog for a set of books */
  openDialog: (type: BookDialogType, books: BookWithState[], options: BookDialogOptions) => void;
  /** Opens the Edit Series Order dialog for a series */
  openEditSeriesOrderDialog: (seriesId: number, origin: DialogOrigin) => void;
  /** Opens the Rename Series dialog for a series */
  openRenameSeriesDialog: (seriesId: number, origin: DialogOrigin) => void;
  /** Opens the book menu at a right-click on a book's card */
  openBookMenu: (book: BookWithState, e: React.MouseEvent) => void;
  /** Opens the series menu at a right-click on a series' card */
  openSeriesMenu: (series: Series, e: React.MouseEvent) => void;
}

export const BookshelfActionsContext = createContext<BookshelfActions | null>(null);

/** Hook to use bookshelf actions */
export function useBookshelfActions() {
  const context = useContext(BookshelfActionsContext);
  if (!context) {
    throw new Error("useBookshelfActions must be used within a BookshelfActionsProvider");
  }
  return context;
}
