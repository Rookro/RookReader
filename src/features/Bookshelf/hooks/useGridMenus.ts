import { type RefObject, useCallback, useEffect, useRef } from "react";
import type { BookWithState, Series } from "../../../domain/entities";
import { type RootState, useAppStore } from "../../../store/store";
import type {
  BookMenuTarget,
  BookshelfContextMenusHandle,
} from "../components/BookshelfContextMenus";
import { selectIsBookSelected, selectSelectedBooks } from "../selectors";
import type { GridItem } from "../utils/BookshelfUtils";
import type { GridOrigin, useBookshelfDialogs } from "./useBookshelfDialogs";
import { itemKey } from "./useGridKeyboardNavigation";

/** Options for {@link useGridMenus}. */
export interface GridMenusOptions {
  /** The items the grid lists. */
  items: GridItem[];
  /** The items of the last commit. */
  itemsRef: RefObject<GridItem[]>;
  /** The status of the books. */
  status: RootState["collection"]["status"];
  /** The prefix of the cells' element ids. */
  idPrefix: string;
  /** Scrolls the cell at an index into view, if any. */
  scrollToIndex: (index: number) => void;
  /** The origin of a menu or dialog opened from the item at an index. */
  gridOrigin: (index: number) => GridOrigin;
  /** Opens a dialog that acts on books. */
  openDialog: ReturnType<typeof useBookshelfDialogs>["openDialog"];
}

/** Opens the menus of the grid's items, and the confirmation of `Delete`. */
export interface GridMenus {
  /** Receives the handle of the one host all menus live in. */
  menusRef: RefObject<BookshelfContextMenusHandle | null>;
  /** Opens a book's menu at a right-click. */
  openBookMenu: (book: BookWithState, e: React.MouseEvent) => void;
  /** Opens a series' menu at a right-click. */
  openSeriesMenu: (series: Series, e: React.MouseEvent) => void;
  /** What a menu opened on a book acts on: the selection when the book is in it, else the book. */
  targetsOf: (book: BookWithState) => BookMenuTarget;
  /** Asks to remove the item at an index, or the selected books. */
  handleDelete: (index: number) => void;
  /** Opens the menu of the item at an index from the keyboard, once its card is rendered. */
  handleOpenMenu: (index: number) => void;
  /** Opens the menu still waiting for its card, if the card is rendered now. Never changes. */
  openWaitingMenu: () => void;
  /** Forgets the menu still waiting for its card. Never changes. */
  cancelWaitingMenu: () => void;
}

/**
 * Opens the context menus of the grid's items by mouse and by key. A menu asked for by key waits
 * until its card has been scrolled into view and rendered.
 *
 * @param options - The items, where their cells are and how to open a dialog.
 * @returns The handlers that open the menus.
 */
export function useGridMenus({
  items,
  itemsRef,
  status,
  idPrefix,
  scrollToIndex,
  gridOrigin,
  openDialog,
}: GridMenusOptions): GridMenus {
  const store = useAppStore();

  // The menus live in one host; the cards open them through stable callbacks.
  const menusRef = useRef<BookshelfContextMenusHandle>(null);

  // The item whose menu key was pressed before its card was rendered; its menu opens once it is.
  const waitingMenuKeyRef = useRef<string | null>(null);

  const handleDelete = useCallback(
    (index: number) => {
      const item = itemsRef.current[index];
      if (!item) {
        return;
      }
      const origin = gridOrigin(index);
      // The focused series wins over a selection, as with the menu key.
      if (item.type === "series") {
        menusRef.current?.confirmUngroup(item.data, origin);
        return;
      }
      const state = store.getState();
      if (state.bookshelfSelection.selectedCount > 0) {
        openDialog("delete-books", selectSelectedBooks(state), { onSelection: true, origin });
      } else {
        openDialog("delete-books", [item.data], { onSelection: false, origin });
      }
    },
    [store, itemsRef, gridOrigin, openDialog],
  );
  /** Opens the menu of the item at `index` at its rendered cell. */
  const openMenuAtCell = useCallback(
    (index: number, cell: HTMLElement) => {
      const item = itemsRef.current[index];
      const origin = gridOrigin(index);
      if (item.type === "series") {
        menusRef.current?.openSeriesMenuAt(item.data, cell, origin);
        return;
      }
      // From the keyboard, the menu acts on the selection whenever there is one.
      const state = store.getState();
      const target =
        state.bookshelfSelection.selectedCount > 0
          ? { books: selectSelectedBooks(state), onSelection: true }
          : { books: [item.data], onSelection: false };
      menusRef.current?.openBookMenuAt(target, cell, origin);
    },
    [store, itemsRef, gridOrigin],
  );
  // Never changes, or react-window would report the cells again each time.
  const openWaitingMenu = useCallback(() => {
    const key = waitingMenuKeyRef.current;
    if (key === null) {
      return;
    }
    const index = itemsRef.current.findIndex((item) => itemKey(item) === key);
    if (index === -1) {
      waitingMenuKeyRef.current = null;
      return;
    }
    const cell = document.getElementById(`${idPrefix}-${index}`);
    if (!cell) {
      return;
    }
    waitingMenuKeyRef.current = null;
    openMenuAtCell(index, cell);
  }, [idPrefix, itemsRef, openMenuAtCell]);
  const cancelWaitingMenu = useCallback(() => {
    waitingMenuKeyRef.current = null;
  }, []);
  // A menu asked for before another collection began to load belongs to the books left.
  useEffect(() => {
    if (status === "loading") {
      waitingMenuKeyRef.current = null;
    }
  }, [status]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: retry whenever the items change.
  useEffect(() => {
    openWaitingMenu();
  }, [items, openWaitingMenu]);
  const handleOpenMenu = useCallback(
    (index: number) => {
      // Scrolled first, so a rendered card's menu opens at its new position.
      scrollToIndex(index);
      waitingMenuKeyRef.current = itemKey(itemsRef.current[index]);
      openWaitingMenu();
    },
    [scrollToIndex, itemsRef, openWaitingMenu],
  );

  const openBookMenu = useCallback((book: BookWithState, e: React.MouseEvent) => {
    menusRef.current?.openBookMenu(book, e);
  }, []);
  const openSeriesMenu = useCallback((series: Series, e: React.MouseEvent) => {
    menusRef.current?.openSeriesMenu(series, e);
  }, []);
  const targetsOf = useCallback(
    (book: BookWithState): BookMenuTarget => {
      const state = store.getState();
      // Acting on a selected book means acting on the whole selection.
      return selectIsBookSelected(state, book.id)
        ? { books: selectSelectedBooks(state), onSelection: true }
        : { books: [book], onSelection: false };
    },
    [store],
  );

  return {
    menusRef,
    openBookMenu,
    openSeriesMenu,
    targetsOf,
    handleDelete,
    handleOpenMenu,
    openWaitingMenu,
    cancelWaitingMenu,
  };
}
