import AccessTime from "@mui/icons-material/AccessTime";
import Add from "@mui/icons-material/Add";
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
  Tooltip,
  Typography,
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
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import DropOverlay from "../../../components/ui/DropOverlay";
import { useWindowDrop } from "../../../hooks/useWindowDrop";
import { useAppDispatch, useAppSelector, useAppStore } from "../../../store/store";
import type { SortOrder } from "../../../types/AppSettings";
import { openSettingsWindow } from "../../../utils/WindowOpener";
import { isComposing } from "../../BookReader/input/guards";
import { updateSettings } from "../../Settings/slice";
import { useShortcutHint } from "../../Shortcuts/useShortcutHint";
import { useBookshelfKeyboard } from "../BookshelfKeyboardContext";
import { useAddBooksToBookshelf } from "../hooks/useAddBooksToBookshelf";
import { selectGridItems } from "../selectors";
import { setSelectedSeriesId } from "../seriesSlice";
import { setSearchText } from "../slice";
import { useBookshelfActions } from "./BookshelfActionsContext";
import BookAdditionToBookshelfDialog from "./Dialog/BookAdditionToBookshelfDialog";

/** Toolbar of the bookshelf: search, sort, add books, and the series breadcrumb */
const BookshelfToolbar = memo(function BookshelfToolbar() {
  const { t } = useTranslation();
  const openSettings = useShortcutHint({ scope: "global", command: "openSettings" });
  const goToReading = useShortcutHint({ scope: "bookshelf", command: "goToReadingBook" });
  const dispatch = useAppDispatch();
  // Read when a key needs it, so a progress event does not render the toolbar.
  const store = useAppStore();
  const sortLabelId = useId();
  const bookshelfSettings = useAppSelector((state) => state.settings.bookshelf);
  const searchText = useAppSelector((state) => state.collection.searchText);
  const { selectedId: selectedSeriesId, series } = useAppSelector((state) => state.series);
  const { openEditSeriesOrderDialog } = useBookshelfActions();
  const { registerArea, requestGridFocus, goToReadingBook } = useBookshelfKeyboard();
  const hasReadingBook = useAppSelector(
    (state) => state.reader.book !== null && !state.reader.isLoading,
  );

  const selectedSeries = useMemo(() => {
    return series.find((s) => s.id === selectedSeriesId);
  }, [series, selectedSeriesId]);

  const [isAddBookDialogOpen, setIsAddBookDialogOpen] = useState(false);

  const handleSettingsClicked = useCallback(
    async (e: React.MouseEvent<HTMLButtonElement>) => {
      debug("Settings button clicked in bookshelf.");
      await openSettingsWindow(t("common.settings"), e.detail === 0);
    },
    [t],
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

  const handleAddClicked = useCallback((_e: React.MouseEvent) => {
    setIsAddBookDialogOpen(true);
  }, []);

  const handleEditOrderClicked = useCallback(() => {
    if (selectedSeriesId !== null) {
      openEditSeriesOrderDialog(selectedSeriesId, { kind: "pointer" });
    }
  }, [openEditSeriesOrderDialog, selectedSeriesId]);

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
  const takesDrop = !isAddBookDialogOpen;
  const isDragging = useWindowDrop(handleAddBooks, takesDrop);
  const dropTargetName =
    collections.find((collection) => collection.id === collectionId)?.name ??
    t("bookshelf.collection.all-books");

  const handleContextMenu = useCallback((e: React.MouseEvent<HTMLElement>) => {
    e.stopPropagation();
  }, []);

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
      <Toolbar variant="dense" disableGutters sx={{ minHeight: "40px" }}>
        <OutlinedInput
          type="search"
          size="small"
          placeholder={t("bookshelf.search-placeholder")}
          fullWidth
          value={searchText}
          sx={{
            marginLeft: "16px",
            marginRight: "4px",
            paddingLeft: "4px",
            "& .MuiOutlinedInput-input": {
              padding: "4px 8px 4px 4px",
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
          onContextMenu={handleContextMenu}
        />
        <Tooltip title={t("common.settings")}>
          <IconButton
            onClick={handleSettingsClicked}
            aria-label={t("common.settings")}
            aria-keyshortcuts={openSettings.aria}
          >
            <Settings />
          </IconButton>
        </Tooltip>
      </Toolbar>
      <Toolbar variant="dense" disableGutters sx={{ paddingBottom: 1, justifyContent: "flex-end" }}>
        {selectedSeriesId !== null && (
          <Breadcrumbs
            aria-label={t("bookshelf.breadcrumb-label")}
            sx={{
              flex: 1,
              minWidth: 0,
              marginLeft: "16px",
              marginRight: 1,
              "& .MuiBreadcrumbs-ol": {
                flexWrap: "nowrap",
              },
              "& .MuiBreadcrumbs-li:last-of-type": {
                minWidth: 0,
              },
            }}
          >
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
              onClick={handleBackToBookshelf}
            >
              <Home sx={{ marginRight: "4px" }} fontSize="small" />
              {t("bookshelf.title")}
            </Link>
            <Typography color="text.primary" noWrap>
              {selectedSeries?.name ?? "..."}
            </Typography>
          </Breadcrumbs>
        )}
        {/* describeChild: the span must not be named; the button has its own name. */}
        <Tooltip
          title={
            goToReading.key
              ? t("common.shortcut-tooltip", {
                  label: t("bookshelf.go-to-reading-book-tooltip"),
                  key: goToReading.key,
                })
              : t("bookshelf.go-to-reading-book-tooltip")
          }
          describeChild
        >
          {/* A disabled button gets no pointer events, so the span shows the tooltip. */}
          <Box component="span" sx={{ flexShrink: 0, marginRight: 1 }}>
            <Button
              variant="outlined"
              size="small"
              color="secondary"
              startIcon={<MenuBook />}
              sx={{ borderRadius: 50, whiteSpace: "nowrap" }}
              disabled={!hasReadingBook}
              aria-keyshortcuts={goToReading.aria}
              onClick={goToReadingBook}
            >
              {t("bookshelf.go-to-reading-book")}
            </Button>
          </Box>
        </Tooltip>
        {selectedSeriesId === null && (
          <>
            <Typography id={sortLabelId} variant="body2" sx={{ alignContent: "center" }}>
              {t("bookshelf.sort.title")}
            </Typography>
            <Select
              labelId={sortLabelId}
              size="small"
              autoWidth
              sx={{ marginX: 1 }}
              value={bookshelfSettings.sortOrder}
              onChange={handleSortOrderChanged}
            >
              <MenuItem value="name_asc">
                <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                  <SortByAlpha fontSize="small" />
                  <Typography variant="body2">{t("bookshelf.sort.name-asc")}</Typography>
                </Box>
              </MenuItem>
              <MenuItem value="name_desc">
                <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                  <SortByAlpha fontSize="small" />
                  <Typography variant="body2">{t("bookshelf.sort.name-desc")}</Typography>
                </Box>
              </MenuItem>
              <MenuItem value="date_asc">
                <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                  <AccessTime fontSize="small" />
                  <Typography variant="body2">{t("bookshelf.sort.date-asc")}</Typography>
                </Box>
              </MenuItem>
              <MenuItem value="date_desc">
                <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                  <AccessTime fontSize="small" />
                  <Typography variant="body2">{t("bookshelf.sort.date-desc")}</Typography>
                </Box>
              </MenuItem>
            </Select>
          </>
        )}
        {selectedSeriesId !== null && (
          <Button
            variant="outlined"
            startIcon={<Sort />}
            sx={{ borderRadius: 50, marginRight: 1 }}
            onClick={handleEditOrderClicked}
          >
            {t("bookshelf.series.edit-order.title")}
          </Button>
        )}
        {selectedSeriesId === null && (
          <Button
            variant="contained"
            startIcon={<Add />}
            sx={{ borderRadius: 50, marginRight: 1 }}
            onClick={handleAddClicked}
          >
            {t("bookshelf.add-books")}
          </Button>
        )}
      </Toolbar>
      <BookAdditionToBookshelfDialog
        open={isAddBookDialogOpen}
        onClose={() => setIsAddBookDialogOpen(false)}
        onAddBooks={handleAddBooks}
      />
      <DropOverlay
        open={isDragging}
        message={
          selectedSeriesId !== null
            ? t("bookshelf.drop-to-add-to-series", { name: selectedSeries?.name ?? "" })
            : t("bookshelf.drop-to-add", { name: dropTargetName })
        }
        icon={LibraryAddOutlined}
        // Sits below the toolbar rows, over the book grid only.
        sx={{ top: toolbarRef.current?.offsetHeight ?? 0 }}
      />
    </Stack>
  );
});

export default BookshelfToolbar;
