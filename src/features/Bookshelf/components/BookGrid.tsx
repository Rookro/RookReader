import { Box, CircularProgress, Stack, Typography, useTheme } from "@mui/material";
import { createSelector } from "@reduxjs/toolkit";
import {
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { Grid, useGridCallbackRef } from "react-window";
import type { BookWithState, Series } from "../../../domain/entities";
import { useAfterCommit } from "../../../hooks/useAfterCommit";
import { useElementSize } from "../../../hooks/useElementSize";
import { type RootState, useAppDispatch, useAppSelector, useAppStore } from "../../../store/store";
import { mouseButtonName } from "../../BookReader/input/combo";
import { updateSettings } from "../../Settings/slice";
import { useBookshelfKeyboard } from "../BookshelfKeyboardContext";
import {
  type DialogOutcome,
  type GridOrigin,
  useBookshelfDialogs,
} from "../hooks/useBookshelfDialogs";
import { useFollowReadingBook } from "../hooks/useFollowReadingBook";
import {
  itemKey,
  shiftRangeEnd,
  useGridKeyboardNavigation,
} from "../hooks/useGridKeyboardNavigation";
import { type GridScrollPosition, useGridScrollMemory } from "../hooks/useGridScrollMemory";
import { useReadingBookIndex } from "../hooks/useReadingBookIndex";
import { useRevealReadingBook } from "../hooks/useRevealReadingBook";
import { useScrollToReadingBook } from "../hooks/useScrollToReadingBook";
import {
  clearBookSelection,
  effectiveAnchor,
  endShiftRun,
  extendBookRange,
  replaceBookSelection,
  selectAllBooks,
  selectBookRange,
  toggleBookSelection,
} from "../selectionSlice";
import {
  selectGridItems,
  selectIsBookSelected,
  selectOrderedBooks,
  selectSelectedBooks,
} from "../selectors";
import { setSelectedSeriesId } from "../seriesSlice";
import { setSearchText } from "../slice";
import BookGridCell, { type BookGridCellProps } from "./BookGridCell";
import { BookshelfActionsContext } from "./BookshelfActionsContext";
import BookshelfContextMenus, { type BookshelfContextMenusHandle } from "./BookshelfContextMenus";
import BookshelfToolbar from "./BookshelfToolbar";
import BookshelfDialogs from "./Dialog/BookshelfDialogs";
import { createGridFocusStore, GridFocusContext } from "./GridFocusContext";
import GridSizeControl from "./GridSizeControl";
import SelectionActionBar from "./SelectionActionBar";

/**
 * Overrides react-window's own grid role and counts; the container carries them instead. Not a
 * Tab stop: Chromium makes a scroller without focusable content one.
 */
const SCROLLER_ONLY = {
  role: "presentation",
  "aria-colcount": undefined,
  "aria-rowcount": undefined,
  tabIndex: -1,
} as const;

/** Space below the last row, so the floating buttons and the action bar do not cover it. */
const GRID_BOTTOM_PADDING = 60;

const GRID_SIZES = [
  { width: 140, height: 220 },
  { width: 190, height: 300 },
  { width: 240, height: 380 },
];

const selectBookGridState = createSelector(
  [
    (state: RootState) => state.settings.bookshelf,
    (state: RootState) => state.collection.searchText,
    (state: RootState) => state.collection.status,
    (state: RootState) => state.tag.tags,
    (state: RootState) => state.reader.book,
    (state: RootState) => state.reader.isLoading,
  ],
  (bookshelfSettings, searchText, status, availableTags, readingBook, isReaderLoading) => ({
    bookshelfSettings,
    searchText,
    status,
    availableTags,
    readingBook,
    isReaderLoading,
  }),
);

/** Props for the Book grid component */
export interface BookGridProps {
  /** Callback for when a book is selected */
  onBookSelect?: (book: BookWithState) => void;
  /**
   * Whether the enclosing pane layout (e.g. `Allotment`) has finished sizing this pane.
   * Defaults to `true` for standalone usage.
   */
  isLayoutReady?: boolean;
  /**
   * Where the grid was scrolled, kept by the bookshelf while the grid is unmounted. Omitted,
   * the grid remembers nothing across mounts.
   */
  scrollMemory?: RefObject<GridScrollPosition | null>;
}

/** Book grid component */
export default function BookGrid({
  onBookSelect,
  isLayoutReady = true,
  scrollMemory,
}: BookGridProps) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  // Read when an event needs it, so the handlers never change identity.
  const store = useAppStore();

  const { bookshelfSettings, searchText, status, availableTags, readingBook, isReaderLoading } =
    useAppSelector(selectBookGridState);
  const filteredSortedItems = useAppSelector(selectGridItems);
  const collectionId = useAppSelector((state) => state.collection.selectedId);
  const tagId = useAppSelector((state) => state.tag.selectedId);
  const seriesId = useAppSelector((state) => state.series.selectedId);
  // The books in the store belong to the selected collection (not to the one just left).
  const booksAreCurrent = useAppSelector(
    (state) =>
      state.collection.status === "succeeded" &&
      state.collection.booksCollection?.id === state.collection.selectedId,
  );
  // What the grid lists, and at which row height: a saved offset applies only to the same.
  const levelKey = JSON.stringify([
    collectionId,
    tagId,
    seriesId,
    searchText,
    bookshelfSettings.sortOrder,
    bookshelfSettings.gridSize,
  ]);
  const ownScrollMemory = useRef<GridScrollPosition | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const { width: containerWidth, height: containerHeight } = useElementSize(
    containerRef,
    100,
    isLayoutReady,
  );
  // react-window measures its content box, which the bottom padding is not part of.
  const viewportHeight = Math.max(containerHeight - GRID_BOTTOM_PADDING, 0);
  const isGridReady = isLayoutReady && containerWidth > 0 && viewportHeight > 0;

  const [grid, setGrid] = useGridCallbackRef(null);
  const {
    dialogType,
    dialogBooks,
    dialogBookIds,
    dialogSeriesId,
    dialogOnSelection,
    dialogOrigin,
    dialogSession,
    openDialog,
    openEditSeriesOrderDialog,
    openRenameSeriesDialog,
    closeDialog,
  } = useBookshelfDialogs();

  const currentGridSize = useMemo(
    () => GRID_SIZES[bookshelfSettings.gridSize],
    [bookshelfSettings.gridSize],
  );

  const handleGridSizeChange = useCallback(
    (newValue: number) => {
      dispatch(updateSettings({ key: "bookshelf", value: { gridSize: newValue } }));
    },
    [dispatch],
  );

  const onBookSelectRef = useRef(onBookSelect);
  useLayoutEffect(() => {
    onBookSelectRef.current = onBookSelect;
  });

  const handleBookClick = useCallback(
    (book: BookWithState, e: React.MouseEvent | React.KeyboardEvent) => {
      const { selectedCount, anchorBookId } = store.getState().bookshelfSelection;
      if (e.ctrlKey || e.metaKey) {
        dispatch(toggleBookSelection(book.id));
      } else if (e.shiftKey && anchorBookId !== null) {
        const orderedBookIds = selectOrderedBooks(store.getState()).map((b) => b.id);
        dispatch(selectBookRange({ bookId: book.id, orderedBookIds }));
      } else if (selectedCount > 0) {
        // A plain click with an active selection selects this book alone.
        dispatch(replaceBookSelection(book.id));
      } else {
        onBookSelectRef.current?.(book);
      }
    },
    [dispatch, store],
  );

  const handleSeriesClick = useCallback(
    (seriesId: number) => {
      dispatch(setSelectedSeriesId(seriesId));
      dispatch(setSearchText(""));
    },
    [dispatch],
  );

  const columnWidth = currentGridSize.width;
  const rowHeight = currentGridSize.height;

  const theme = useTheme();

  const gridWidth = Math.max(containerWidth - theme.customScrollbar.width, 0);

  const columnCount = gridWidth > 0 ? Math.max(1, Math.floor(gridWidth / columnWidth)) : 1;
  const rowCount =
    filteredSortedItems.length === 0 ? 0 : Math.ceil(filteredSortedItems.length / columnCount);

  // Offset used to center the cells horizontally. Applied per cell (via the cell
  // style) rather than as padding/margin on the Grid, because react-window's
  // cells are absolutely positioned and the scroll container must stay full
  // width so the wheel scrolls everywhere, including the empty side strips.
  const horizontalOffset = Math.max((gridWidth - columnWidth * columnCount) / 2, 0);

  const { registerArea, isKeyboardInUse, visitMemory, onUserInput, requestGridFocus } =
    useBookshelfKeyboard();
  // Whether this visit goes to the reading book (it changed while away) or to the item left.
  const follow = useFollowReadingBook(visitMemory, readingBook?.id ?? null, isReaderLoading);
  // The visit follows its target until the user's first key, pointer press or wheel: the focus,
  // and the reveal and scroll that may still be waiting for the reader.
  const followingRef = useRef(true);
  // The item a dialog or menu came from; a later refetch finds it again until the next input.
  const restoredOriginRef = useRef<GridOrigin | null>(null);
  const [isFollowing, setIsFollowing] = useState(true);
  useEffect(
    () =>
      onUserInput(() => {
        followingRef.current = false;
        setIsFollowing(false);
        // The user moved on: a request still waiting for books must not take the focus back.
        restoredOriginRef.current = null;
        if (requestPendingRef.current) {
          requestPendingRef.current = false;
          setFocusRequest(null);
        }
      }),
    [onUserInput],
  );
  useRevealReadingBook(follow !== false && isFollowing);
  const readingBookIndex = useReadingBookIndex(readingBook, filteredSortedItems);
  const restoredKey = visitMemory.current.focusedItemKey;
  const restoredIndex =
    restoredKey === null
      ? -1
      : filteredSortedItems.findIndex((item) => itemKey(item) === restoredKey);
  const showsGrid = isGridReady && status !== "loading" && filteredSortedItems.length > 0;
  const showsGridRef = useRef(showsGrid);
  useLayoutEffect(() => {
    showsGridRef.current = showsGrid;
    if (!showsGrid) {
      containerRef.current?.removeAttribute("aria-activedescendant");
    }
  }, [showsGrid]);
  const { defaultScrollTop, alreadyScrolled } = useGridScrollMemory({
    memory: scrollMemory ?? ownScrollMemory,
    levelKey,
    element: grid?.element ?? null,
    showsGrid,
    targetIndex: follow === false ? restoredIndex : readingBookIndex,
    isReaderLoading,
    columnCount,
    rowHeight,
    rowCount,
    viewportHeight,
  });
  useScrollToReadingBook({
    grid,
    items: filteredSortedItems,
    readingBook,
    readingBookIndex,
    columnCount,
    gridWidth,
    isReaderLoading,
    alreadyScrolled,
    enabled: follow !== false && isFollowing,
  });

  const [focus] = useState(createGridFocusStore);

  // Scrolls the cell at `index` into view, if any.
  const scrollToIndex = useCallback(
    (index: number) => {
      if (index < 0) {
        return;
      }
      grid?.scrollToCell({
        rowIndex: Math.floor(index / columnCount),
        columnIndex: index % columnCount,
        rowAlign: "smart",
        columnAlign: "smart",
      });
    },
    [grid, columnCount],
  );

  const itemCountRef = useRef(filteredSortedItems.length);
  const scrollToIndexRef = useRef(scrollToIndex);
  useLayoutEffect(() => {
    itemCountRef.current = filteredSortedItems.length;
    scrollToIndexRef.current = scrollToIndex;
  });

  // The ring shows while the keyboard is in use and the container itself has DOM focus. Kept out
  // of React state, so a focus change renders only the focused cell.
  const containerHasFocus = useRef(false);
  const isKeyboardInUseRef = useRef(isKeyboardInUse);
  const syncRing = useCallback(() => {
    focus.setRingShown(isKeyboardInUseRef.current && containerHasFocus.current);
  }, [focus]);
  useLayoutEffect(() => {
    isKeyboardInUseRef.current = isKeyboardInUse;
    syncRing();
  }, [isKeyboardInUse, syncRing]);
  const handleContainerFocus = useCallback(
    (e: React.FocusEvent) => {
      if (e.target === e.currentTarget) {
        containerHasFocus.current = true;
        syncRing();
      }
    },
    [syncRing],
  );
  // The item whose menu key was pressed before its card was rendered; its menu opens once it is.
  const pendingMenuKeyRef = useRef<string | null>(null);
  const tryOpenPendingMenuRef = useRef(() => {});
  const handleContainerBlur = useCallback(
    (e: React.FocusEvent) => {
      if (e.target === e.currentTarget) {
        containerHasFocus.current = false;
        syncRing();
        dispatch(endShiftRun());
        pendingMenuKeyRef.current = null;
      }
    },
    [syncRing, dispatch],
  );
  const handleContainerPointerDown = useCallback(
    (e: React.PointerEvent) => {
      // A bindable mouse button is the window's, not the grid's.
      if (mouseButtonName(e.button) !== null) {
        return;
      }
      dispatch(endShiftRun());
      pendingMenuKeyRef.current = null;
    },
    [dispatch],
  );
  // A focus that lands on the scroller itself (a click on its empty space) goes to the grid.
  const handleScrollerFocus = useCallback((e: React.FocusEvent) => {
    if (e.target === e.currentTarget) {
      containerRef.current?.focus({ preventScroll: true });
    }
  }, []);
  const handleCellPointerDown = useCallback(
    (index: number) => {
      focus.setFocusedIndex(index);
      containerRef.current?.focus({ preventScroll: true });
    },
    [focus],
  );
  // Screen readers follow the focused cell through `aria-activedescendant`, set here rather than
  // as a prop so a move does not render the grid; it is dropped while that cell is not rendered.
  const idPrefix = useId();
  const updateActiveDescendant = useCallback(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }
    const id = `${idPrefix}-${focus.getFocusedIndex()}`;
    if (showsGridRef.current && document.getElementById(id)) {
      container.setAttribute("aria-activedescendant", id);
    } else {
      container.removeAttribute("aria-activedescendant");
    }
  }, [focus, idPrefix]);
  useEffect(() => focus.subscribe(updateActiveDescendant), [focus, updateActiveDescendant]);
  const handleCellsRendered = useCallback(
    (visible: { rowStartIndex: number; rowStopIndex: number }) => {
      focus.setVisibleRange(
        visible.rowStartIndex * columnCount,
        (visible.rowStopIndex + 1) * columnCount - 1,
      );
      updateActiveDescendant();
      tryOpenPendingMenuRef.current();
    },
    [focus, columnCount, updateActiveDescendant],
  );

  useLayoutEffect(
    () =>
      registerArea("grid", {
        root: () => containerRef.current,
        focus: (index) => {
          if (index !== undefined) {
            focus.setFocusedIndex(index);
          } else if (focus.getFocusedIndex() === -1 && itemCountRef.current > 0) {
            focus.setFocusedIndex(0);
          }
          containerRef.current?.focus();
          // After a mouse action the grid stays where the user scrolled it.
          if (isKeyboardInUseRef.current) {
            scrollToIndexRef.current(focus.getFocusedIndex());
          }
        },
        focusItem: (key) => {
          // A request is a user action: the entry's follow must not undo it.
          followingRef.current = false;
          setIsFollowing(false);
          pendingFocus.current = null;
          requestPendingRef.current = true;
          setFocusRequest({ key, seriesFixed: false });
        },
      }),
    [registerArea, focus],
  );

  // Entering a series focuses its first volume; leaving one focuses its card.
  const target =
    follow === null
      ? -1
      : follow && readingBookIndex >= 0
        ? readingBookIndex
        : restoredIndex >= 0
          ? restoredIndex
          : filteredSortedItems.length > 0
            ? 0
            : -1;
  useLayoutEffect(() => {
    if (!followingRef.current || target < 0) {
      return;
    }
    focus.setFocusedIndex(target);
    // The saved offset may not show the item left (or the first item, when the reading book is
    // not listed); "smart" leaves a visible one alone.
    if (follow === false || readingBookIndex < 0) {
      scrollToIndex(target);
    }
  }, [target, follow, readingBookIndex, focus, scrollToIndex]);

  // DOM focus goes to the grid on entry, by key or by mouse; only the ring depends on the keyboard.
  // Before the first paint, so a keyboard entry paints with the ring at once.
  useLayoutEffect(() => {
    containerRef.current?.focus({ preventScroll: true });
  }, []);

  // The item left is remembered for the next visit. Read at unmount, so a re-sort is honoured;
  // nothing focused (still loading, or empty) keeps the previous one.
  const itemsRef = useRef(filteredSortedItems);
  useLayoutEffect(() => {
    itemsRef.current = filteredSortedItems;
  });
  useEffect(
    () => () => {
      const item = itemsRef.current[focus.getFocusedIndex()];
      if (item) {
        visitMemory.current.focusedItemKey = itemKey(item);
      }
    },
    [focus, visitMemory],
  );

  // A focus request by key (`focusItem`) decides where the focus goes while it is pending.
  const [focusRequest, setFocusRequest] = useState<{ key: string; seriesFixed: boolean } | null>(
    null,
  );
  const requestPendingRef = useRef(false);
  const pendingFocus = useRef<{ key: string } | { index: number } | null>(null);
  const previousSeriesId = useRef(seriesId);
  useLayoutEffect(() => {
    const previous = previousSeriesId.current;
    previousSeriesId.current = seriesId;
    // A focus request by key decides where the focus goes.
    if (previous === seriesId || requestPendingRef.current) {
      return;
    }
    pendingFocus.current = seriesId === null ? { key: `series:${previous}` } : { index: 0 };
  }, [seriesId]);
  // A focus request by key waits for the selected collection's books, then for the item.
  useLayoutEffect(() => {
    if (!focusRequest) {
      return;
    }
    const done = () => {
      requestPendingRef.current = false;
      setFocusRequest(null);
    };
    if (status === "failed") {
      containerRef.current?.focus({ preventScroll: true });
      done();
      return;
    }
    if (!booksAreCurrent) {
      return;
    }
    const index = filteredSortedItems.findIndex((item) => itemKey(item) === focusRequest.key);
    if (index >= 0) {
      if (!grid) {
        return;
      }
      focus.setFocusedIndex(index);
      containerRef.current?.focus({ preventScroll: true });
      scrollToIndex(index);
      done();
      return;
    }
    // The series comes from the loaded books once: the reader's copy may be stale, and a book
    // gone from the library has no series to open.
    if (!focusRequest.seriesFixed) {
      const book = store
        .getState()
        .collection.books.find((b) => `book:${b.id}` === focusRequest.key);
      const wanted = book?.seriesId ?? null;
      if (wanted !== seriesId) {
        setFocusRequest({ ...focusRequest, seriesFixed: true });
        dispatch(setSelectedSeriesId(wanted));
        return;
      }
    }
    if (filteredSortedItems.length > 0) {
      if (!grid) {
        return;
      }
      focus.setFocusedIndex(0);
      containerRef.current?.focus({ preventScroll: true });
      scrollToIndex(0);
    } else {
      containerRef.current?.focus({ preventScroll: true });
    }
    done();
  }, [
    focusRequest,
    status,
    booksAreCurrent,
    filteredSortedItems,
    grid,
    focus,
    scrollToIndex,
    seriesId,
    store,
    dispatch,
  ]);
  useLayoutEffect(() => {
    const pending = pendingFocus.current;
    if (requestPendingRef.current) {
      pendingFocus.current = null;
      return;
    }
    // Waits for the grid too: leaving a series that showed nothing mounts it a render later.
    if (!pending || filteredSortedItems.length === 0 || !grid) {
      return;
    }
    pendingFocus.current = null;
    // While following, the target owns the focus (the reveal also changes the series).
    if (followingRef.current) {
      return;
    }
    const index =
      "index" in pending
        ? pending.index
        : filteredSortedItems.findIndex((item) => itemKey(item) === pending.key);
    if (index >= 0) {
      focus.setFocusedIndex(index);
      scrollToIndex(index);
    }
  }, [filteredSortedItems, grid, focus, scrollToIndex]);

  const handleOpenBook = useCallback((book: BookWithState) => {
    onBookSelectRef.current?.(book);
  }, []);
  const handleToggleBook = useCallback(
    (book: BookWithState) => {
      dispatch(toggleBookSelection(book.id));
    },
    [dispatch],
  );
  const handleRangeToBook = useCallback(
    (book: BookWithState) => {
      if (store.getState().bookshelfSelection.anchorBookId === null) {
        dispatch(toggleBookSelection(book.id));
        return;
      }
      const orderedBookIds = selectOrderedBooks(store.getState()).map((b) => b.id);
      dispatch(selectBookRange({ bookId: book.id, orderedBookIds }));
    },
    [dispatch, store],
  );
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
      const fromItem = filteredSortedItems[from];
      const fromBookId = fromItem?.type === "book" ? fromItem.data.id : null;
      const anchor = effectiveAnchor(state.bookshelfSelection, orderedBookIds, fromBookId);
      const end = shiftRangeEnd(filteredSortedItems, to, anchor);
      if (end !== null) {
        dispatch(extendBookRange({ anchorFallbackId: fromBookId, endBookId: end, orderedBookIds }));
      }
    },
    [dispatch, store, filteredSortedItems],
  );
  const handleSelectAll = useCallback(() => {
    dispatch(selectAllBooks(selectOrderedBooks(store.getState()).map((b) => b.id)));
  }, [dispatch, store]);
  const handleEndShiftRun = useCallback(() => {
    dispatch(endShiftRun());
  }, [dispatch]);

  // The focus goes back to the item a dialog came from, found again by its key.
  const afterCommit = useAfterCommit();
  const gridOrigin = useCallback(
    (index: number): GridOrigin => ({ kind: "grid", key: itemKey(itemsRef.current[index]), index }),
    [],
  );
  /** Where the origin's item is now: its key, else for a book the series card that holds it. */
  const findOrigin = useCallback(
    (origin: GridOrigin) => {
      const items = itemsRef.current;
      const found = items.findIndex((item) => itemKey(item) === origin.key);
      if (found !== -1 || !origin.key.startsWith("book:")) {
        return found;
      }
      const book = store.getState().collection.books.find((b) => `book:${b.id}` === origin.key);
      return book?.seriesId == null
        ? -1
        : items.findIndex((item) => itemKey(item) === `series:${book.seriesId}`);
    },
    [store],
  );
  const restoreGridFocus = useCallback(
    (origin: GridOrigin) => {
      afterCommit(() => {
        restoredOriginRef.current = origin;
        const items = itemsRef.current;
        if (items.length === 0) {
          requestGridFocus();
          return;
        }
        const found = findOrigin(origin);
        requestGridFocus(found !== -1 ? found : Math.min(origin.index, items.length - 1));
      });
    },
    [afterCommit, requestGridFocus, findOrigin],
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
  }, [filteredSortedItems, findOrigin, focus, scrollToIndex]);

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

  // The menus live in one host; the cards open them through stable callbacks.
  const menusRef = useRef<BookshelfContextMenusHandle>(null);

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
    [store, gridOrigin, openDialog],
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
    [store, gridOrigin],
  );
  const tryOpenPendingMenu = useCallback(() => {
    const key = pendingMenuKeyRef.current;
    if (key === null) {
      return;
    }
    const index = itemsRef.current.findIndex((item) => itemKey(item) === key);
    if (index === -1) {
      pendingMenuKeyRef.current = null;
      return;
    }
    const cell = document.getElementById(`${idPrefix}-${index}`);
    if (!cell) {
      return;
    }
    pendingMenuKeyRef.current = null;
    openMenuAtCell(index, cell);
  }, [idPrefix, openMenuAtCell]);
  useLayoutEffect(() => {
    tryOpenPendingMenuRef.current = tryOpenPendingMenu;
  });
  // A menu asked for before another collection began to load belongs to the books left.
  useEffect(() => {
    if (status === "loading") {
      pendingMenuKeyRef.current = null;
    }
  }, [status]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: retry whenever the items change.
  useEffect(() => {
    tryOpenPendingMenu();
  }, [filteredSortedItems, tryOpenPendingMenu]);
  const handleOpenMenu = useCallback(
    (index: number) => {
      // Scrolled first, so a rendered card's menu opens at its new position.
      scrollToIndex(index);
      pendingMenuKeyRef.current = itemKey(itemsRef.current[index]);
      tryOpenPendingMenu();
    },
    [scrollToIndex, tryOpenPendingMenu],
  );

  const pageRows = Math.max(1, Math.floor(viewportHeight / rowHeight));
  const { handleKeyDown: handleGridKeyDown } = useGridKeyboardNavigation({
    items: filteredSortedItems,
    columnCount,
    pageRows,
    grid,
    focus,
    onOpenBook: handleOpenBook,
    onEnterSeries: handleSeriesClick,
    onToggleBook: handleToggleBook,
    onRangeToBook: handleRangeToBook,
    onEscape: handleEscape,
    onLeaveSeries: handleLeaveSeries,
    onShiftMove: handleShiftMove,
    onSelectAll: handleSelectAll,
    onDelete: handleDelete,
    onOpenMenu: handleOpenMenu,
    onEndShiftRun: handleEndShiftRun,
  });
  // Any other key drops a menu still waiting for its card.
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      // A held key repeats; the press it repeats may be the one that asked for the menu.
      if (!e.repeat) {
        pendingMenuKeyRef.current = null;
      }
      handleGridKeyDown(e);
    },
    [handleGridKeyDown],
  );

  const openBookMenu = useCallback((book: BookWithState, e: React.MouseEvent) => {
    menusRef.current?.openBookMenu(book, e);
  }, []);
  const openSeriesMenu = useCallback((series: Series, e: React.MouseEvent) => {
    menusRef.current?.openSeriesMenu(series, e);
  }, []);
  const targetsOf = useCallback(
    (book: BookWithState) => {
      const state = store.getState();
      // Acting on a selected book means acting on the whole selection.
      return selectIsBookSelected(state, book.id)
        ? { books: selectSelectedBooks(state), onSelection: true }
        : { books: [book], onSelection: false };
    },
    [store],
  );

  const bookshelfActions = useMemo(
    () => ({
      openDialog,
      openEditSeriesOrderDialog,
      openRenameSeriesDialog,
      openBookMenu,
      openSeriesMenu,
    }),
    [openDialog, openEditSeriesOrderDialog, openRenameSeriesDialog, openBookMenu, openSeriesMenu],
  );

  const cellProps: BookGridCellProps = useMemo(
    () => ({
      items: filteredSortedItems,
      tags: availableTags,
      size: (bookshelfSettings.gridSize === 0 ? "small" : "medium") as "small" | "medium",
      columnCount,
      onBookClick: handleBookClick,
      onSeriesClick: handleSeriesClick,
      onCellPointerDown: handleCellPointerDown,
      enableAutoScroll: bookshelfSettings.enableAutoScroll,
      horizontalOffset,
      idPrefix,
    }),
    [
      idPrefix,
      filteredSortedItems,
      availableTags,
      bookshelfSettings.gridSize,
      columnCount,
      handleBookClick,
      handleSeriesClick,
      handleCellPointerDown,
      bookshelfSettings.enableAutoScroll,
      horizontalOffset,
    ],
  );

  return (
    <BookshelfActionsContext.Provider value={bookshelfActions}>
      <Stack
        sx={{
          width: "100%",
          height: "100%",
          position: "relative",
        }}
      >
        <BookshelfToolbar />

        <Box
          ref={containerRef}
          data-testid="book-grid-container"
          aria-label={t("bookshelf.grid.label")}
          {...(showsGrid
            ? {
                role: "grid",
                "aria-multiselectable": true,
                "aria-rowcount": rowCount,
                "aria-colcount": columnCount,
              }
            : { role: "group" })}
          tabIndex={0}
          // While another collection loads, the store still holds the books left.
          onKeyDown={isGridReady && status !== "loading" ? handleKeyDown : undefined}
          onFocus={handleContainerFocus}
          onBlur={handleContainerBlur}
          onPointerDown={handleContainerPointerDown}
          sx={{
            width: "100%",
            height: "100%",
            overflow: "auto",
            // Without cards to ring, the container shows the keyboard focus itself.
            "&:focus": {
              outline: !showsGrid && isKeyboardInUse ? "2px solid" : "none",
              outlineColor: "text.primary",
            },
          }}
        >
          {status === "loading" ? (
            <Box
              sx={{
                width: "100%",
                height: "100%",
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
              }}
            >
              <CircularProgress />
            </Box>
          ) : filteredSortedItems.length === 0 ? (
            <Box
              sx={{
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                paddingX: 2,
              }}
            >
              {searchText ? (
                <Typography variant="h6" sx={{ overflowWrap: "anywhere" }}>
                  {t("bookshelf.no-search-results", { searchText })}
                </Typography>
              ) : (
                <Typography variant="h6" sx={{ overflowWrap: "anywhere" }}>
                  {t("bookshelf.no-books")}
                </Typography>
              )}
            </Box>
          ) : isGridReady ? (
            <Box
              sx={{
                width: "100%",
                height: "100%",
              }}
            >
              <GridFocusContext.Provider value={focus}>
                <Grid
                  gridRef={setGrid}
                  // The container above is the grid; this element only scrolls.
                  {...SCROLLER_ONLY}
                  onFocus={handleScrollerFocus}
                  cellComponent={BookGridCell}
                  columnCount={columnCount}
                  columnWidth={columnWidth}
                  rowCount={rowCount}
                  rowHeight={rowHeight}
                  cellProps={cellProps}
                  overscanCount={2}
                  onCellsRendered={handleCellsRendered}
                  // Its real size from the first render, so its first frame is laid out right.
                  defaultWidth={gridWidth}
                  defaultHeight={viewportHeight}
                  defaultScrollTop={defaultScrollTop}
                  style={{ paddingBottom: GRID_BOTTOM_PADDING }}
                />
              </GridFocusContext.Provider>
            </Box>
          ) : null}
        </Box>

        {/* Grid Size Control */}
        <GridSizeControl value={bookshelfSettings.gridSize} onChange={handleGridSizeChange} />

        {/* Floating Action Bar for Selection */}
        <SelectionActionBar />

        <BookshelfDialogs
          dialogType={dialogType}
          dialogBooks={dialogBooks}
          dialogBookIds={dialogBookIds}
          dialogSeriesId={dialogSeriesId}
          onBookDialogClose={handleCloseDialog}
          onSeriesDialogClose={handleCloseSeriesDialog}
          disableRestoreFocus={dialogOrigin.kind === "grid"}
        />

        <BookshelfContextMenus
          ref={menusRef}
          targetsOf={targetsOf}
          restoreFocus={restoreGridFocus}
        />
      </Stack>
    </BookshelfActionsContext.Provider>
  );
}
