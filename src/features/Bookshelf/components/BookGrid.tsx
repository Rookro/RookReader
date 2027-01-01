import { Box, CircularProgress, Stack } from "@mui/material";
import { createSelector } from "@reduxjs/toolkit";
import { type RefObject, useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Grid, useGridCallbackRef } from "react-window";
import type { BookWithState } from "../../../domain/entities";
import { useAfterCommit } from "../../../hooks/useAfterCommit";
import { mouseButtonName } from "../../../input/combo";
import { type RootState, useAppSelector } from "../../../store/store";
import { useBookshelfKeyboard } from "../BookshelfKeyboardContext";
import { useBookshelfDialogs } from "../hooks/useBookshelfDialogs";
import { useGridFocusReturn } from "../hooks/useGridFocusReturn";
import { useGridFocusRing } from "../hooks/useGridFocusRing";
import { useGridFocusTarget } from "../hooks/useGridFocusTarget";
import { useGridKeyboardNavigation } from "../hooks/useGridKeyboardNavigation";
import { GRID_BOTTOM_PADDING, useGridLayout } from "../hooks/useGridLayout";
import { useGridMenus } from "../hooks/useGridMenus";
import type { GridScrollPosition } from "../hooks/useGridScrollMemory";
import { useGridSelection } from "../hooks/useGridSelection";
import { useGridVisit } from "../hooks/useGridVisit";
import { selectGridItems } from "../selectors";
import BookGridCell, { type BookGridCellProps } from "./BookGridCell";
import { BookshelfActionsContext } from "./BookshelfActionsContext";
import BookshelfContextMenus from "./BookshelfContextMenus";
import BookshelfEmptyState from "./BookshelfEmptyState";
import BookshelfToolbar from "./BookshelfToolbar";
import BookshelfDialogs from "./Dialog/BookshelfDialogs";
import { GridFocusContext } from "./GridFocusContext";
import SelectionActionBar from "./SelectionActionBar";
import type { CardSize } from "./TagDots";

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

/** The card size of each value of the size setting. */
const CARD_SIZES: readonly CardSize[] = ["small", "medium", "large"];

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

  // The items of the last commit, for the handlers and the hooks below.
  const itemsRef = useRef(filteredSortedItems);
  useLayoutEffect(() => {
    itemsRef.current = filteredSortedItems;
  });

  const containerRef = useRef<HTMLDivElement>(null);
  const layout = useGridLayout({
    containerRef,
    isLayoutReady,
    gridSize: bookshelfSettings.gridSize,
    itemCount: filteredSortedItems.length,
  });
  const {
    isGridReady,
    columnWidth,
    rowHeight,
    columnCount,
    rowCount,
    gridWidth,
    viewportHeight,
    horizontalOffset,
    pageRows,
  } = layout;
  const showsGrid = isGridReady && status !== "loading" && filteredSortedItems.length > 0;
  const showsEmptyState = booksAreCurrent && filteredSortedItems.length === 0;

  const [grid, setGrid] = useGridCallbackRef(null);
  const dialogs = useBookshelfDialogs();
  const {
    dialogType,
    dialogBooks,
    dialogBookIds,
    dialogSeriesId,
    dialogOrigin,
    openDialog,
    openEditSeriesOrderDialog,
    openRenameSeriesDialog,
  } = dialogs;

  const { isKeyboardInUse, requestGridFocus } = useBookshelfKeyboard();

  const [isAddBooksOpen, setIsAddBooksOpen] = useState(false);
  const handleAddBooks = useCallback(() => setIsAddBooksOpen(true), []);
  // Once the grid has the books that took the button's place, or the ring would have none to go to.
  const afterCommit = useAfterCommit();
  const handleLeaveEmptyState = useCallback(
    () => afterCommit(() => requestGridFocus()),
    [afterCommit, requestGridFocus],
  );

  // The effects of these hooks depend on this order; each hook says what it needs from another.
  const visit = useGridVisit({
    items: filteredSortedItems,
    grid,
    layout,
    showsGrid,
    levelKey,
    readingBook,
    isReaderLoading,
    scrollMemory,
  });

  const {
    focus,
    idPrefix,
    isKeyboardInUseRef,
    setContainerFocused,
    handleScrollerFocus,
    handleCellPointerDown,
    reportVisibleRows,
  } = useGridFocusRing({ containerRef, showsGrid, columnCount });

  const { scrollToIndex } = useGridFocusTarget({
    containerRef,
    grid,
    items: filteredSortedItems,
    itemsRef,
    columnCount,
    status,
    booksAreCurrent,
    collectionId,
    seriesId,
    focus,
    isKeyboardInUseRef,
    visit,
  });

  const {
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
  } = useGridSelection({ items: filteredSortedItems, onBookSelect });

  const { gridOrigin, restoreGridFocus, handleCloseDialog, handleCloseSeriesDialog } =
    useGridFocusReturn({ items: filteredSortedItems, itemsRef, focus, scrollToIndex, dialogs });

  const {
    menusRef,
    openBookMenu,
    openSeriesMenu,
    targetsOf,
    handleDelete,
    handleOpenMenu,
    openWaitingMenu,
    cancelWaitingMenu,
  } = useGridMenus({
    items: filteredSortedItems,
    itemsRef,
    status,
    idPrefix,
    scrollToIndex,
    gridOrigin,
    openDialog,
  });

  const handleContainerFocus = useCallback(
    (e: React.FocusEvent) => {
      if (e.target === e.currentTarget) {
        setContainerFocused(true);
      }
    },
    [setContainerFocused],
  );
  const handleContainerBlur = useCallback(
    (e: React.FocusEvent) => {
      if (e.target === e.currentTarget) {
        setContainerFocused(false);
        handleEndShiftRun();
        cancelWaitingMenu();
      }
    },
    [setContainerFocused, handleEndShiftRun, cancelWaitingMenu],
  );
  const handleContainerPointerDown = useCallback(
    (e: React.PointerEvent) => {
      // A bindable mouse button is the window's, not the grid's.
      if (mouseButtonName(e.button) !== null) {
        return;
      }
      handleEndShiftRun();
      cancelWaitingMenu();
    },
    [handleEndShiftRun, cancelWaitingMenu],
  );
  const handleCellsRendered = useCallback(
    (visible: { rowStartIndex: number; rowStopIndex: number }) => {
      reportVisibleRows(visible);
      openWaitingMenu();
    },
    [reportVisibleRows, openWaitingMenu],
  );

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
        cancelWaitingMenu();
      }
      handleGridKeyDown(e);
    },
    [handleGridKeyDown, cancelWaitingMenu],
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
      size: CARD_SIZES[bookshelfSettings.gridSize],
      columnCount,
      onBookClick: handleBookClick,
      onMarkClick: handleMarkClick,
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
      handleMarkClick,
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
        <BookshelfToolbar
          isAddBooksOpen={isAddBooksOpen}
          onAddBooksOpenChange={setIsAddBooksOpen}
        />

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
          // Tab goes straight to the button of the empty state; the focus can still be put here.
          tabIndex={showsEmptyState ? -1 : 0}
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
          ) : showsEmptyState ? (
            <BookshelfEmptyState onAddBooks={handleAddBooks} onLeave={handleLeaveEmptyState} />
          ) : showsGrid ? (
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
                  defaultScrollTop={visit.defaultScrollTop}
                  style={{ paddingBottom: GRID_BOTTOM_PADDING }}
                />
              </GridFocusContext.Provider>
            </Box>
          ) : null}
        </Box>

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
          onOpenBook={handleOpenBook}
          onOpenSeries={handleSeriesClick}
        />
      </Stack>
    </BookshelfActionsContext.Provider>
  );
}
