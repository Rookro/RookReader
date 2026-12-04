import { Box, CircularProgress, Stack, Typography, useTheme } from "@mui/material";
import { createSelector } from "@reduxjs/toolkit";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Grid, useGridCallbackRef } from "react-window";
import type { BookWithState, Series } from "../../../domain/entities";
import { useResizeObserver } from "../../../hooks/useResizeObserver";
import { type RootState, useAppDispatch, useAppSelector } from "../../../store/store";
import { updateSettings } from "../../Settings/slice";
import { useBookSelection } from "../hooks/useBookSelection";
import { useBookshelfDialogs } from "../hooks/useBookshelfDialogs";
import { useGridKeyboardNavigation } from "../hooks/useGridKeyboardNavigation";
import { useReadingBookIndex } from "../hooks/useReadingBookIndex";
import { useRevealReadingBook } from "../hooks/useRevealReadingBook";
import { useScrollToReadingBook } from "../hooks/useScrollToReadingBook";
import { selectGridItems } from "../selectors";
import { setSelectedSeriesId } from "../seriesSlice";
import { setSearchText } from "../slice";
import BookGridCell, { type BookGridCellProps } from "./BookGridCell";
import { BookshelfActionsContext } from "./BookshelfActionsContext";
import BookshelfContextMenus, { type BookshelfContextMenusHandle } from "./BookshelfContextMenus";
import BookshelfToolbar from "./BookshelfToolbar";
import BookshelfDialogs from "./Dialog/BookshelfDialogs";
import FloatingActionBar from "./FloatingActionBar";
import { createGridFocusStore, GridFocusContext } from "./GridFocusContext";
import GridSizeControl from "./GridSizeControl";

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
    (state: RootState) => state.view.activeView,
    (state: RootState) => state.reader.isLoading,
  ],
  (
    bookshelfSettings,
    searchText,
    status,
    availableTags,
    readingBook,
    activeView,
    isReaderLoading,
  ) => ({
    bookshelfSettings,
    searchText,
    status,
    availableTags,
    readingBook,
    activeView,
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
}

/** Book grid component */
export default function BookGrid({ onBookSelect, isLayoutReady = true }: BookGridProps) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { selectedBookIds, clearSelection, handleSelectionClick } = useBookSelection();

  const {
    bookshelfSettings,
    searchText,
    status,
    availableTags,
    readingBook,
    activeView,
    isReaderLoading,
  } = useAppSelector(selectBookGridState);
  const filteredSortedItems = useAppSelector(selectGridItems);

  const containerRef = useRef<HTMLDivElement>(null);
  const containerWidth = useResizeObserver(containerRef, 100, isLayoutReady);
  const isGridReady = isLayoutReady && containerWidth > 0;

  const [grid, setGrid] = useGridCallbackRef(null);
  const {
    dialogType,
    dialogBooks,
    dialogBookIds,
    editSeriesOrderSeriesId,
    openDialog,
    openEditSeriesOrderDialog,
    closeDialog,
  } = useBookshelfDialogs();

  const currentGridSize = useMemo(
    () => GRID_SIZES[bookshelfSettings.gridSize],
    [bookshelfSettings.gridSize],
  );

  const allBooks = useMemo(() => {
    return filteredSortedItems
      .filter((item): item is { type: "book"; data: BookWithState } => item.type === "book")
      .map((item) => item.data);
  }, [filteredSortedItems]);

  const handleGridSizeChange = useCallback(
    (newValue: number) => {
      dispatch(updateSettings({ key: "bookshelf", value: { gridSize: newValue } }));
    },
    [dispatch],
  );

  const handleCloseDialog = useCallback(() => {
    closeDialog();
    clearSelection();
  }, [closeDialog, clearSelection]);

  const isBookshelfActive = activeView === "bookshelf";
  const collectionId = useAppSelector((state) => state.collection.selectedId);
  const tagId = useAppSelector((state) => state.tag.selectedId);
  const seriesId = useAppSelector((state) => state.series.selectedId);
  // A selection made in one view would act on books the user can no longer see.
  // biome-ignore lint/correctness/useExhaustiveDependencies: clear whenever the shown books change.
  useEffect(() => {
    if (isBookshelfActive) {
      clearSelection();
    }
  }, [isBookshelfActive, collectionId, tagId, seriesId, searchText, clearSelection]);

  const handleBookClick = useCallback(
    (book: BookWithState, e: React.MouseEvent | React.KeyboardEvent) => {
      handleSelectionClick(book, e as React.MouseEvent, allBooks, onBookSelect);
    },
    [allBooks, onBookSelect, handleSelectionClick],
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

  useRevealReadingBook();
  const readingBookIndex = useReadingBookIndex(readingBook, filteredSortedItems);
  useScrollToReadingBook({
    grid,
    items: filteredSortedItems,
    readingBook,
    readingBookIndex,
    columnCount,
    gridWidth,
    activeView,
    isReaderLoading,
  });

  const [focus] = useState(createGridFocusStore);
  const { handleKeyDown } = useGridKeyboardNavigation({
    items: filteredSortedItems,
    columnCount,
    grid,
    focus,
    onBookActivate: handleBookClick,
    onSeriesActivate: handleSeriesClick,
  });

  const getSelectedBooks = useCallback(
    () => allBooks.filter((b) => selectedBookIds.has(b.id)),
    [selectedBookIds, allBooks],
  );

  // The menus live in one host; the cards open them through these stable callbacks.
  const menusRef = useRef<BookshelfContextMenusHandle>(null);
  const openBookMenu = useCallback((book: BookWithState, e: React.MouseEvent) => {
    menusRef.current?.openBookMenu(book, e);
  }, []);
  const openSeriesMenu = useCallback((series: Series, e: React.MouseEvent) => {
    menusRef.current?.openSeriesMenu(series, e);
  }, []);
  // Read when a menu opens, so the host's prop never changes.
  const selectionRef = useRef({ selectedBookIds, getSelectedBooks });
  useLayoutEffect(() => {
    selectionRef.current = { selectedBookIds, getSelectedBooks };
  });
  const targetsOf = useCallback((book: BookWithState) => {
    const { selectedBookIds, getSelectedBooks } = selectionRef.current;
    // Acting on a selected book means acting on the whole selection.
    return selectedBookIds.has(book.id) ? getSelectedBooks() : [book];
  }, []);

  const bookshelfActions = useMemo(
    () => ({
      openDialog,
      openEditSeriesOrderDialog,
      getSelectedBooks,
      openBookMenu,
      openSeriesMenu,
    }),
    [openDialog, openEditSeriesOrderDialog, getSelectedBooks, openBookMenu, openSeriesMenu],
  );

  const cellProps: BookGridCellProps = useMemo(
    () => ({
      items: filteredSortedItems,
      tags: availableTags,
      size: (bookshelfSettings.gridSize === 0 ? "small" : "medium") as "small" | "medium",
      columnCount,
      onBookClick: handleBookClick,
      onSeriesClick: handleSeriesClick,
      enableAutoScroll: bookshelfSettings.enableAutoScroll,
      horizontalOffset,
    }),
    [
      filteredSortedItems,
      availableTags,
      bookshelfSettings.gridSize,
      columnCount,
      handleBookClick,
      handleSeriesClick,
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
          aria-label="book-grid-container"
          tabIndex={0}
          onKeyDown={isGridReady ? handleKeyDown : undefined}
          sx={{
            width: "100%",
            height: "100%",
            overflow: "auto",
            "&:focus": {
              outline: "none",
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
                  cellComponent={BookGridCell}
                  columnCount={columnCount}
                  columnWidth={columnWidth}
                  rowCount={rowCount}
                  rowHeight={rowHeight}
                  cellProps={cellProps}
                  overscanCount={2}
                  style={{
                    // Prevent overlap with bottom floating buttons and action bar
                    paddingBottom: "60px",
                  }}
                />
              </GridFocusContext.Provider>
            </Box>
          ) : null}
        </Box>

        {/* Grid Size Control */}
        <GridSizeControl value={bookshelfSettings.gridSize} onChange={handleGridSizeChange} />

        {/* Floating Action Bar for Selection */}
        <FloatingActionBar
          selectionCount={selectedBookIds.size}
          onClear={clearSelection}
          onSetCollections={() => openDialog("set-collections", getSelectedBooks())}
          onSetTags={() => openDialog("set-tags", getSelectedBooks())}
          onSetSeries={() => openDialog("set-series", getSelectedBooks())}
          onDelete={() => openDialog("delete-books", getSelectedBooks())}
        />

        <BookshelfDialogs
          dialogType={dialogType}
          dialogBooks={dialogBooks}
          dialogBookIds={dialogBookIds}
          editSeriesOrderSeriesId={editSeriesOrderSeriesId}
          onBookDialogClose={handleCloseDialog}
          onEditSeriesOrderClose={closeDialog}
        />

        <BookshelfContextMenus ref={menusRef} targetsOf={targetsOf} />
      </Stack>
    </BookshelfActionsContext.Provider>
  );
}
