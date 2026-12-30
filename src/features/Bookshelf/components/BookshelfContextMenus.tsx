import { useImperativeHandle, useState } from "react";
import { useTranslation } from "react-i18next";
import ConfirmDialog from "../../../components/ui/ConfirmDialog";
import type { ContextMenuCloseReason } from "../../../components/ui/ContextMenu/ContextMenu";
import type { ContextMenuAnchor } from "../../../components/ui/ContextMenu/useContextMenuAnchor";
import type { BookWithState, Series } from "../../../domain/entities";
import { useAfterCommit } from "../../../hooks/useAfterCommit";
import { useAppDispatch } from "../../../store/store";
import { useBookshelfKeyboard } from "../BookshelfKeyboardContext";
import type { DialogOrigin, GridOrigin } from "../hooks/useBookshelfDialogs";
import { useRevealBook } from "../hooks/useRevealBook";
import { removeSeries } from "../seriesSlice";
import BookContextMenu from "./BookContextMenu";
import SeriesContextMenu from "./SeriesContextMenu";

/** The books a book menu acts on, and whether they are the selection. */
export interface BookMenuTarget {
  books: BookWithState[];
  onSelection: boolean;
}

/** Opens the bookshelf's context menus; held by BookGrid through a ref. */
export interface BookshelfContextMenusHandle {
  /** Opens the book menu at a right-click on `book`. */
  openBookMenu(book: BookWithState, e: React.MouseEvent): void;
  /** Opens the series menu at a right-click on `series`. */
  openSeriesMenu(series: Series, e: React.MouseEvent): void;
  /** Opens the book menu from the keyboard, below the cell's left edge. */
  openBookMenuAt(target: BookMenuTarget, cell: HTMLElement, origin: GridOrigin): void;
  /** Opens the series menu from the keyboard, below the cell's left edge. */
  openSeriesMenuAt(series: Series, cell: HTMLElement, origin: GridOrigin): void;
  /** Asks to confirm ungrouping `series`, without a menu. */
  confirmUngroup(series: Series, origin: GridOrigin): void;
}

/** Props for {@link BookshelfContextMenus}. */
export interface BookshelfContextMenusProps {
  /** Receives the handle that opens the menus. */
  ref: React.Ref<BookshelfContextMenusHandle>;
  /** The books a menu opened on `book` acts on: the selection when the book is in it, else the book. */
  targetsOf: (book: BookWithState) => BookMenuTarget;
  /** Puts the focus back on the grid item a keyboard menu or confirmation came from. */
  restoreFocus: (origin: GridOrigin) => void;
  /** Opens a book. */
  onOpenBook: (book: BookWithState) => void;
  /** Opens a series. */
  onOpenSeries: (seriesId: number) => void;
}

/** Where a menu is open and what it acts on; the target outlives the close. */
interface OpenMenu<T> {
  target: T;
  anchor: ContextMenuAnchor | null;
  origin: DialogOrigin;
}

const pointerOrigin: DialogOrigin = { kind: "pointer" };

/** The anchor below a cell's left edge, for a menu opened from the keyboard. */
const anchorBelow = (cell: HTMLElement): ContextMenuAnchor => {
  const rect = cell.getBoundingClientRect();
  return { mouseX: rect.left, mouseY: rect.bottom, fromKeyboard: true };
};

/**
 * The bookshelf's book menu and series menu, one of each instead of one per card, and the
 * series' ungroup confirmation.
 *
 * A menu keeps its last target after it closes, for its close transition.
 */
export default function BookshelfContextMenus({
  ref,
  targetsOf,
  restoreFocus,
  onOpenBook,
  onOpenSeries,
}: BookshelfContextMenusProps) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const revealBook = useRevealBook();
  const { requestGridFocus } = useBookshelfKeyboard();
  const afterCommit = useAfterCommit();
  const [bookMenu, setBookMenu] = useState<OpenMenu<BookMenuTarget> | null>(null);
  const [seriesMenu, setSeriesMenu] = useState<OpenMenu<Series> | null>(null);
  const [ungroup, setUngroup] = useState<{ series: Series; origin: DialogOrigin } | null>(null);
  const [isUngroupOpen, setIsUngroupOpen] = useState(false);

  useImperativeHandle(
    ref,
    () => ({
      openBookMenu: (book, e) => {
        e.preventDefault();
        e.stopPropagation();
        setBookMenu({
          target: targetsOf(book),
          anchor: { mouseX: e.clientX, mouseY: e.clientY },
          origin: pointerOrigin,
        });
      },
      openSeriesMenu: (series, e) => {
        e.preventDefault();
        e.stopPropagation();
        setSeriesMenu({
          target: series,
          anchor: { mouseX: e.clientX, mouseY: e.clientY },
          origin: pointerOrigin,
        });
      },
      openBookMenuAt: (target, cell, origin) => {
        setBookMenu({ target, anchor: anchorBelow(cell), origin });
      },
      openSeriesMenuAt: (series, cell, origin) => {
        setSeriesMenu({ target: series, anchor: anchorBelow(cell), origin });
      },
      confirmUngroup: (series, origin) => {
        setUngroup({ series, origin });
        setIsUngroupOpen(true);
      },
    }),
    [targetsOf],
  );

  /** A keyboard menu that closes itself gives the focus back to its card; an item hands it on. */
  const restoreAfterClose = (origin: DialogOrigin, reason?: ContextMenuCloseReason) => {
    if (origin.kind === "grid" && reason !== undefined) {
      restoreFocus(origin);
    }
  };

  const closeUngroup = (confirmed: boolean) => {
    // A second click while the confirmation fades out does nothing.
    if (!ungroup || !isUngroupOpen) return;
    setIsUngroupOpen(false);
    if (confirmed) {
      dispatch(removeSeries(ungroup.series.id));
    }
    if (ungroup.origin.kind === "grid") {
      restoreFocus(ungroup.origin);
    }
  };

  const closeBookMenu = () => setBookMenu((open) => open && { ...open, anchor: null });
  const closeSeriesMenu = () => setSeriesMenu((open) => open && { ...open, anchor: null });

  return (
    <>
      {bookMenu && (
        <BookContextMenu
          books={bookMenu.target.books}
          onSelection={bookMenu.target.onSelection}
          anchor={bookMenu.anchor}
          origin={bookMenu.origin}
          onClose={(reason) => {
            closeBookMenu();
            restoreAfterClose(bookMenu.origin, reason);
          }}
          onOpen={() => {
            closeBookMenu();
            onOpenBook(bookMenu.target.books[0]);
          }}
          onReveal={() => {
            closeBookMenu();
            void revealBook(bookMenu.target.books[0]);
            if (bookMenu.origin.kind === "grid") {
              restoreFocus(bookMenu.origin);
            }
          }}
        />
      )}
      {seriesMenu && (
        <SeriesContextMenu
          series={seriesMenu.target}
          anchor={seriesMenu.anchor}
          origin={seriesMenu.origin}
          onClose={(reason) => {
            closeSeriesMenu();
            restoreAfterClose(seriesMenu.origin, reason);
          }}
          onOpen={() => {
            closeSeriesMenu();
            onOpenSeries(seriesMenu.target.id);
            if (seriesMenu.origin.kind === "grid") {
              // The first volume, once the menu has let go of the focus; the card is gone.
              afterCommit(() => requestGridFocus(0));
            }
          }}
          onUngroupRequested={() => {
            setUngroup({ series: seriesMenu.target, origin: seriesMenu.origin });
            setIsUngroupOpen(true);
          }}
        />
      )}
      {ungroup && (
        <ConfirmDialog
          open={isUngroupOpen}
          title={t("bookshelf.series.ungroup-confirm.title")}
          description={t("bookshelf.series.ungroup-confirm.description", {
            name: ungroup.series.name,
          })}
          confirmLabel={t("bookshelf.series.ungroup-series")}
          disableRestoreFocus={ungroup.origin.kind === "grid"}
          onConfirm={() => closeUngroup(true)}
          onCancel={() => closeUngroup(false)}
        />
      )}
    </>
  );
}
