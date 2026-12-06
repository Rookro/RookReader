import { useImperativeHandle, useState } from "react";
import type { ContextMenuAnchor } from "../../../components/ui/ContextMenu/useContextMenuAnchor";
import type { BookWithState, Series } from "../../../domain/entities";
import BookContextMenu from "./BookContextMenu";
import SeriesContextMenu from "./SeriesContextMenu";

/** Opens the bookshelf's context menus; held by BookGrid through a ref. */
export interface BookshelfContextMenusHandle {
  /** Opens the book menu at a right-click on `book`. */
  openBookMenu(book: BookWithState, e: React.MouseEvent): void;
  /** Opens the series menu at a right-click on `series`. */
  openSeriesMenu(series: Series, e: React.MouseEvent): void;
}

/** Props for {@link BookshelfContextMenus}. */
export interface BookshelfContextMenusProps {
  /** Receives the handle that opens the menus. */
  ref: React.Ref<BookshelfContextMenusHandle>;
  /** The books a menu opened on `book` acts on: the selection when the book is in it, else the book. */
  targetsOf: (book: BookWithState) => { books: BookWithState[]; onSelection: boolean };
}

/** Where a menu is open and what it acts on; the target outlives the close. */
interface OpenMenu<T> {
  target: T;
  anchor: ContextMenuAnchor | null;
}

/**
 * The bookshelf's book menu and series menu, one of each instead of one per card.
 *
 * A menu keeps its last target after it closes, for its close transition and for the series
 * menu's ungroup confirmation, which stays open after the menu itself closes.
 */
export default function BookshelfContextMenus({ ref, targetsOf }: BookshelfContextMenusProps) {
  const [bookMenu, setBookMenu] = useState<OpenMenu<{
    books: BookWithState[];
    onSelection: boolean;
  }> | null>(null);
  const [seriesMenu, setSeriesMenu] = useState<OpenMenu<Series> | null>(null);

  useImperativeHandle(
    ref,
    () => ({
      openBookMenu: (book, e) => {
        e.preventDefault();
        e.stopPropagation();
        setBookMenu({ target: targetsOf(book), anchor: { mouseX: e.clientX, mouseY: e.clientY } });
      },
      openSeriesMenu: (series, e) => {
        e.preventDefault();
        e.stopPropagation();
        setSeriesMenu({ target: series, anchor: { mouseX: e.clientX, mouseY: e.clientY } });
      },
    }),
    [targetsOf],
  );

  return (
    <>
      {bookMenu && (
        <BookContextMenu
          books={bookMenu.target.books}
          onSelection={bookMenu.target.onSelection}
          anchor={bookMenu.anchor}
          onClose={() => setBookMenu((open) => open && { ...open, anchor: null })}
        />
      )}
      {seriesMenu && (
        <SeriesContextMenu
          series={seriesMenu.target}
          anchor={seriesMenu.anchor}
          onClose={() => setSeriesMenu((open) => open && { ...open, anchor: null })}
        />
      )}
    </>
  );
}
