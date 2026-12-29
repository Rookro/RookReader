import AccessTime from "@mui/icons-material/AccessTime";
import Add from "@mui/icons-material/Add";
import Edit from "@mui/icons-material/Edit";
import Home from "@mui/icons-material/Home";
import LibraryAddOutlined from "@mui/icons-material/LibraryAddOutlined";
import MenuBook from "@mui/icons-material/MenuBook";
import Search from "@mui/icons-material/Search";
import Settings from "@mui/icons-material/Settings";
import Sort from "@mui/icons-material/Sort";
import SortByAlpha from "@mui/icons-material/SortByAlpha";
import {
  Box,
  Breadcrumbs,
  Button,
  IconButton,
  InputAdornment,
  Link,
  MenuItem,
  OutlinedInput,
  Select,
  type SelectChangeEvent,
  Stack,
  Toolbar,
  Typography,
  useTheme,
} from "@mui/material";
import { debug } from "@tauri-apps/plugin-log";
import {
  type ChangeEvent,
  type KeyboardEvent,
  memo,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
} from "react";
import { useTranslation } from "react-i18next";
import DropOverlay from "../../../components/ui/DropOverlay";
import Tooltip from "../../../components/ui/Tooltip";
import { useWindowDrop } from "../../../hooks/useWindowDrop";
import { isComposing } from "../../../input/guards";
import { useAppDispatch, useAppSelector, useAppStore } from "../../../store/store";
import type { SortOrder } from "../../../types/AppSettings";
import { openSettingsWindow } from "../../../utils/WindowOpener";
import FullscreenButton from "../../MainView/components/FullscreenButton";
import { updateSettings } from "../../Settings/slice";
import { useShortcutHint } from "../../Shortcuts/useShortcutHint";
import { useBookshelfKeyboard } from "../BookshelfKeyboardContext";
import { useAddBooksToBookshelf } from "../hooks/useAddBooksToBookshelf";
import { selectGridItems } from "../selectors";
import { setSelectedSeriesId } from "../seriesSlice";
import { setSearchText } from "../slice";
import { useBookshelfActions } from "./BookshelfActionsContext";
import BookAdditionToBookshelfDialog from "./Dialog/BookAdditionToBookshelfDialog";
import GridSizeControl from "./GridSizeControl";

/** The width of the bar, not of the window, decides: the left pane can be widened. */
const NARROW = "@container (max-width: 599.95px)";
const HIDDEN_WHEN_NARROW = { [NARROW]: { display: "none" } };
const ICON_ONLY_WHEN_NARROW = {
  [NARROW]: { minWidth: 0, width: 32, paddingX: 0, "& .MuiButton-startIcon": { margin: 0 } },
};

/** Props for the BookshelfToolbar component */
export interface BookshelfToolbarProps {
  /** Whether the Add books dialog is open; the empty grid has a button for it too. */
  isAddBooksOpen: boolean;
  /** Opens and closes the Add books dialog. Must be stable. */
  onAddBooksOpenChange: (isOpen: boolean) => void;
}

/** Toolbar of the bookshelf: search, sort, add books, and the series breadcrumb */
const BookshelfToolbar = memo(function BookshelfToolbar({
  isAddBooksOpen,
  onAddBooksOpenChange,
}: BookshelfToolbarProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const openSettings = useShortcutHint({ scope: "global", command: "openSettings" });
  const goToReading = useShortcutHint({ scope: "bookshelf", command: "goToReadingBook" });
  const dispatch = useAppDispatch();
  // Read when a key needs it, so a progress event does not render the toolbar.
  const store = useAppStore();
  const sortLabelId = useId();
  const bookshelfSettings = useAppSelector((state) => state.settings.bookshelf);
  const searchText = useAppSelector((state) => state.collection.searchText);
  const isFullscreen = useAppSelector((state) => state.view.isFullscreen);
  const { selectedId: selectedSeriesId, series } = useAppSelector((state) => state.series);
  const { openEditSeriesOrderDialog, openRenameSeriesDialog } = useBookshelfActions();
  const { registerArea, requestGridFocus, goToReadingBook } = useBookshelfKeyboard();
  const hasReadingBook = useAppSelector(
    (state) => state.reader.book !== null && !state.reader.isLoading,
  );

  const selectedSeries = useMemo(() => {
    return series.find((s) => s.id === selectedSeriesId);
  }, [series, selectedSeriesId]);

  const handleSettingsClicked = useCallback(
    async (e: React.MouseEvent<HTMLButtonElement>) => {
      debug("Settings button clicked in bookshelf.");
      await openSettingsWindow(
        t("common.settings"),
        e.detail === 0,
        theme.palette.background.paper,
      );
    },
    [t, theme],
  );

  const handleBackToBookshelf = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      dispatch(setSelectedSeriesId(null));
      // This button goes with the series; the focus must not drop to the body.
      requestGridFocus();
    },
    [dispatch, requestGridFocus],
  );

  const handleSearchKeyDown = useCallback(
    (e: KeyboardEvent<HTMLInputElement>) => {
      if (isComposing(e.nativeEvent) || e.ctrlKey || e.altKey || e.shiftKey || e.metaKey) {
        return;
      }
      if (e.key === "Enter") {
        if (selectGridItems(store.getState()).length > 0) {
          e.preventDefault();
          if (!e.repeat) {
            requestGridFocus(0);
          }
        }
      } else if (e.key === "Escape") {
        // Once per press: a held Esc clears the text but does not leave the box too.
        e.preventDefault();
        if (e.repeat) {
          return;
        }
        if (store.getState().collection.searchText) {
          dispatch(setSearchText(""));
        } else {
          requestGridFocus();
        }
      }
    },
    [dispatch, store, requestGridFocus],
  );

  const handleSearchTextChanged = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      dispatch(setSearchText(e.target.value));
    },
    [dispatch],
  );

  const handleSortOrderChanged = useCallback(
    (e: SelectChangeEvent) => {
      dispatch(
        updateSettings({ key: "bookshelf", value: { sortOrder: e.target.value as SortOrder } }),
      );
    },
    [dispatch],
  );

  const handleGridSizeChange = useCallback(
    (gridSize: number) => {
      dispatch(updateSettings({ key: "bookshelf", value: { gridSize } }));
    },
    [dispatch],
  );

  const handleAddClicked = useCallback(
    (_e: React.MouseEvent) => {
      onAddBooksOpenChange(true);
    },
    [onAddBooksOpenChange],
  );

  const addBooks = useAddBooksToBookshelf();
  const handleAddBooks = useCallback(
    (paths: string[]) => {
      void addBooks(paths);
    },
    [addBooks],
  );

  const collectionId = useAppSelector((state) => state.collection.selectedId);
  const collections = useAppSelector((state) => state.collection.collections);
  // While the Add books dialog is open, it takes the drop itself.
  const takesDrop = !isAddBooksOpen;
  const isDragging = useWindowDrop(handleAddBooks, takesDrop);
  // "..." while the name is not known, as in the breadcrumb.
  const collectionName =
    collectionId === null
      ? t("bookshelf.collection.all-books")
      : (collections.find((collection) => collection.id === collectionId)?.name ?? "...");
  const seriesName = selectedSeries?.name ?? "...";

  const toolbarRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  useEffect(
    () =>
      registerArea("topBar", {
        root: () => toolbarRef.current,
        focus: () => {
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
        },
      }),
    [registerArea],
  );

  return (
    <Stack ref={toolbarRef}>
      {/* The rows only: a container would hold the overlay below inside itself. */}
      <Box sx={{ containerType: "inline-size" }}>
        <Toolbar
          variant="dense"
          disableGutters
          sx={{ minHeight: "40px", paddingLeft: "16px", gap: 1 }}
        >
          <OutlinedInput
            type="search"
            size="small"
            placeholder={t("bookshelf.search-placeholder")}
            fullWidth
            value={searchText}
            sx={{
              minWidth: 0,
              paddingLeft: "4px",
              "& .MuiOutlinedInput-input": {
                padding: "4px 8px 4px 4px",
                textOverflow: "ellipsis",
              },
              backgroundColor: "background.paper",
            }}
            startAdornment={
              <InputAdornment position="start" sx={{ marginRight: "0px" }}>
                <Search />
              </InputAdornment>
            }
            inputRef={searchInputRef}
            inputProps={{ "aria-label": t("bookshelf.search-label") }}
            onKeyDown={handleSearchKeyDown}
            onChange={handleSearchTextChanged}
          />
          {/* describeChild: the span must not be named; the button has its own name. */}
          <Tooltip
            title={goToReading.tooltip(t("bookshelf.go-to-reading-book-tooltip"))}
            describeChild
          >
            {/* A disabled button gets no pointer events, so the span shows the tooltip. */}
            <Box component="span" sx={{ flexShrink: 0 }}>
              <Button
                variant="outlined"
                size="small"
                color="secondary"
                startIcon={<MenuBook />}
                sx={{
                  borderRadius: 50,
                  height: 32,
                  whiteSpace: "nowrap",
                  ...ICON_ONLY_WHEN_NARROW,
                }}
                aria-label={t("bookshelf.go-to-reading-book")}
                disabled={!hasReadingBook}
                aria-keyshortcuts={hasReadingBook ? goToReading.aria : undefined}
                onClick={goToReadingBook}
              >
                <Box component="span" sx={HIDDEN_WHEN_NARROW}>
                  {t("bookshelf.go-to-reading-book")}
                </Box>
              </Button>
            </Box>
          </Tooltip>
          <Button
            variant="contained"
            size="small"
            startIcon={<Add />}
            sx={{ borderRadius: 50, height: 32, flexShrink: 0, whiteSpace: "nowrap" }}
            onClick={handleAddClicked}
          >
            {t("bookshelf.add-books")}
          </Button>
          {/* Only then: full screen is for reading, but the window's own buttons are gone here. */}
          {isFullscreen && <FullscreenButton />}
          <Tooltip title={openSettings.tooltip(t("common.settings"))}>
            <IconButton
              onClick={handleSettingsClicked}
              aria-label={t("common.settings")}
              aria-keyshortcuts={openSettings.aria}
            >
              <Settings />
            </IconButton>
          </Tooltip>
        </Toolbar>
        <Toolbar
          variant="dense"
          disableGutters
          sx={{
            minHeight: "40px",
            paddingBottom: 1,
            paddingLeft: "16px",
            paddingRight: 1,
            gap: 1,
            justifyContent: "flex-end",
          }}
        >
          {selectedSeriesId !== null && (
            <Breadcrumbs
              aria-label={t("bookshelf.breadcrumb-label")}
              sx={{
                flex: 1,
                minWidth: 0,
                "& .MuiBreadcrumbs-ol": {
                  flexWrap: "nowrap",
                },
                "& .MuiBreadcrumbs-li:last-of-type": {
                  minWidth: 0,
                },
              }}
            >
              <Tooltip title={t("bookshelf.title")}>
                <Link
                  component="button"
                  type="button"
                  underline="hover"
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    cursor: "pointer",
                    color: "inherit",
                    font: "inherit",
                    whiteSpace: "nowrap",
                  }}
                  aria-label={t("bookshelf.title")}
                  onClick={handleBackToBookshelf}
                >
                  <Home fontSize="small" />
                  <Box component="span" sx={{ marginLeft: "4px", ...HIDDEN_WHEN_NARROW }}>
                    {t("bookshelf.title")}
                  </Box>
                </Link>
              </Tooltip>
              <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                {/* describeChild: a paragraph must not be named. */}
                <Tooltip title={selectedSeries?.name ?? ""} describeChild>
                  <Typography noWrap sx={{ color: "text.primary" }}>
                    {seriesName}
                  </Typography>
                </Tooltip>
                {selectedSeries && (
                  <Tooltip title={t("bookshelf.series.rename-title")}>
                    <IconButton
                      size="small"
                      aria-label={t("bookshelf.series.rename-title")}
                      sx={{ color: "text.secondary" }}
                      onClick={() => openRenameSeriesDialog(selectedSeries.id, { kind: "pointer" })}
                    >
                      <Edit sx={{ fontSize: 16 }} />
                    </IconButton>
                  </Tooltip>
                )}
              </Box>
            </Breadcrumbs>
          )}
          {selectedSeriesId === null && (
            <>
              <Typography id={sortLabelId} variant="body2" noWrap sx={{ flexShrink: 0 }}>
                {t("bookshelf.sort.title")}
              </Typography>
              <Select
                labelId={sortLabelId}
                size="small"
                autoWidth
                sx={{ height: 32, minWidth: 0 }}
                value={bookshelfSettings.sortOrder}
                onChange={handleSortOrderChanged}
              >
                <MenuItem value="name_asc">
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <SortByAlpha fontSize="small" />
                    <Typography variant="body2" noWrap>
                      {t("bookshelf.sort.name-asc")}
                    </Typography>
                  </Box>
                </MenuItem>
                <MenuItem value="name_desc">
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <SortByAlpha fontSize="small" />
                    <Typography variant="body2" noWrap>
                      {t("bookshelf.sort.name-desc")}
                    </Typography>
                  </Box>
                </MenuItem>
                <MenuItem value="date_asc">
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <AccessTime fontSize="small" />
                    <Typography variant="body2" noWrap>
                      {t("bookshelf.sort.date-asc")}
                    </Typography>
                  </Box>
                </MenuItem>
                <MenuItem value="date_desc">
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <AccessTime fontSize="small" />
                    <Typography variant="body2" noWrap>
                      {t("bookshelf.sort.date-desc")}
                    </Typography>
                  </Box>
                </MenuItem>
              </Select>
            </>
          )}
          {selectedSeries && (
            <Button
              variant="outlined"
              size="small"
              startIcon={<Sort />}
              sx={{ borderRadius: 50, height: 32, flexShrink: 0, whiteSpace: "nowrap" }}
              onClick={() => openEditSeriesOrderDialog(selectedSeries.id, { kind: "pointer" })}
            >
              {t("bookshelf.series.edit-order.button")}
            </Button>
          )}
          <Typography variant="body2" noWrap sx={{ flexShrink: 0, ...HIDDEN_WHEN_NARROW }}>
            {t("bookshelf.grid-size.title")}
          </Typography>
          <GridSizeControl value={bookshelfSettings.gridSize} onChange={handleGridSizeChange} />
        </Toolbar>
      </Box>
      <BookAdditionToBookshelfDialog
        destination={
          selectedSeriesId !== null
            ? t("bookshelf.book-addition.destination-series", { name: seriesName })
            : t("bookshelf.book-addition.destination", { name: collectionName })
        }
        open={isAddBooksOpen}
        onClose={() => onAddBooksOpenChange(false)}
        onAddBooks={handleAddBooks}
      />
      <DropOverlay
        open={isDragging}
        message={
          selectedSeriesId !== null
            ? t("bookshelf.drop-to-add-to-series", { name: seriesName })
            : t("bookshelf.drop-to-add", { name: collectionName })
        }
        icon={LibraryAddOutlined}
        // Sits below the toolbar rows, over the book grid only.
        sx={{ top: toolbarRef.current?.offsetHeight ?? 0 }}
      />
    </Stack>
  );
});

export default BookshelfToolbar;
