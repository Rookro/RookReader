import ArrowBack from "@mui/icons-material/ArrowBack";
import ArrowDownward from "@mui/icons-material/ArrowDownward";
import ArrowForward from "@mui/icons-material/ArrowForward";
import ArrowUpward from "@mui/icons-material/ArrowUpward";
import Home from "@mui/icons-material/Home";
import Refresh from "@mui/icons-material/Refresh";
import Search from "@mui/icons-material/Search";
import {
  Box,
  IconButton,
  InputAdornment,
  MenuItem,
  OutlinedInput,
  Select,
  type SelectChangeEvent,
  Stack,
} from "@mui/material";
import { dirname, homeDir } from "@tauri-apps/api/path";
import { warn } from "@tauri-apps/plugin-log";
import type React from "react";
import { useCallback, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import SortOrderLabel, { SORT_ORDERS } from "../../../../components/ui/SortOrderLabel";
import Tooltip from "../../../../components/ui/Tooltip";
import { isBareEscape, isComposing } from "../../../../input/guards";
import { useAppDispatch, useAppSelector, useAppStore } from "../../../../store/store";
import type { SortOrder } from "../../../../types/AppSettings";
import { releaseMouseFocus } from "../../../../utils/releaseMouseFocus";
import { updateSettings } from "../../../Settings/slice";
import { useShortcutHint } from "../../../Shortcuts/useShortcutHint";
import { loadDirectory, setSearchText } from "../../fileNavigatorSlice";
import { usePathBox } from "../../hooks/usePathBox";
import { REVERT_ON_LEAVE_ATTR } from "../../input/revertOnLeave";
import { useFileNavigatorCommands } from "./useFileNavigatorCommands";

/** Props for {@link NavBar}. */
export interface NavBarProps {
  /** The search field's input, which the panel focuses while a search hides every entry. */
  searchInputRef?: React.Ref<HTMLInputElement>;
  /** The path box's input, which the panel focuses and reverts. */
  pathInputRef?: React.Ref<HTMLInputElement>;
}

/** The chosen sort order in the box: short, as the row has no room for the names of the list. */
function SortValue({ sortOrder }: { sortOrder: SortOrder }) {
  const { t } = useTranslation();
  const Arrow = sortOrder.endsWith("_asc") ? ArrowUpward : ArrowDownward;
  return (
    <>
      <Box
        component="span"
        aria-hidden
        sx={{ display: "flex", alignItems: "center", gap: "2px", whiteSpace: "nowrap" }}
      >
        {sortOrder.startsWith("name")
          ? t("book-reader.file-navigator.sort-order.name")
          : t("book-reader.file-navigator.sort-order.date")}
        <Arrow sx={{ fontSize: 16 }} />
      </Box>
      {/* Screen readers get the full name: the arrow alone does not tell which date is first. */}
      <Box
        component="span"
        sx={{
          position: "absolute",
          width: "1px",
          height: "1px",
          overflow: "hidden",
          clipPath: "inset(50%)",
        }}
      >
        <SortOrderLabel sortOrder={sortOrder} />
      </Box>
    </>
  );
}

/**
 * Navigation bar component for File navigator component.
 */
export default function NavBar({ searchInputRef, pathInputRef }: NavBarProps) {
  const { t } = useTranslation();
  const history = useAppSelector((state) => state.fileNavigator.history);
  const historyIndex = useAppSelector((state) => state.fileNavigator.historyIndex);
  const searchText = useAppSelector((state) => state.fileNavigator.searchText);
  const fileNavigatorSettings = useAppSelector((state) => state.settings.fileNavigator);
  const dispatch = useAppDispatch();
  const store = useAppStore();
  const { goHome, goBack, goForward, refresh } = useFileNavigatorCommands();
  const homeHint = useShortcutHint({ scope: "sidePane", command: "fileNavigatorHome" });
  const backHint = useShortcutHint({ scope: "sidePane", command: "fileNavigatorBack" });
  const forwardHint = useShortcutHint({ scope: "sidePane", command: "fileNavigatorForward" });
  const upHint = useShortcutHint({ scope: "sidePane", command: "fileNavigatorParentFolder" });
  const refreshHint = useShortcutHint({ scope: "sidePane", command: "fileNavigatorRefresh" });

  const currentPath = history[historyIndex] ?? "";
  const canGoBack = historyIndex > 0;
  const canGoForward = history.length - historyIndex > 1;

  // Load the home folder once on startup when no folder has been opened yet. Re-check
  // `historyIndex` after awaiting `homeDir()` so a concurrent restore or drop wins.
  useEffect(() => {
    if (historyIndex !== -1) {
      return;
    }
    let cancelled = false;
    const loadInitialDir = async () => {
      const dirPath = fileNavigatorSettings.homeDirectory || (await homeDir());
      if (cancelled || store.getState().fileNavigator.historyIndex !== -1) {
        return;
      }
      dispatch(loadDirectory({ dirPath }));
    };
    loadInitialDir();
    return () => {
      cancelled = true;
    };
  }, [historyIndex, fileNavigatorSettings.homeDirectory, dispatch, store]);

  const { handleSubmit, handleBlur } = usePathBox({
    currentPath,
    errorContext: "explorer",
    onPath: (path) => {
      dispatch(setSearchText(""));
      dispatch(loadDirectory({ dirPath: path }));
    },
  });

  // With no edit to revert, Esc is left to the side pane's keys, which return to the reader.
  const handlePathKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (isBareEscape(e) && e.currentTarget.value !== currentPath && !isComposing(e.nativeEvent)) {
        e.preventDefault();
        e.currentTarget.value = currentPath;
      }
    },
    [currentPath],
  );

  const handleHomeClicked = useCallback(
    (e: React.MouseEvent<HTMLButtonElement>) => {
      releaseMouseFocus(e);
      goHome();
    },
    [goHome],
  );

  const handleParentClicked = useCallback(
    async (e: React.MouseEvent<HTMLButtonElement>) => {
      releaseMouseFocus(e);
      try {
        const parentDir = await dirname(history[historyIndex]);
        dispatch(loadDirectory({ dirPath: parentDir }));
      } catch (e) {
        warn(`Failed to get parent directory of ${history[historyIndex]}. Error: ${e}.`);
      }
    },
    [dispatch, history, historyIndex],
  );

  const handleRefreshClicked = useCallback(
    (e: React.MouseEvent<HTMLButtonElement>) => {
      releaseMouseFocus(e);
      refresh();
    },
    [refresh],
  );

  const handleSearchTextChanged = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      dispatch(setSearchText(e.target.value));
    },
    [dispatch],
  );

  // With nothing to clear, Esc is left to the side pane's keys, which return to the reader.
  const handleSearchKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLElement>) => {
      if (isBareEscape(e) && searchText !== "" && !isComposing(e.nativeEvent)) {
        e.preventDefault();
        dispatch(setSearchText(""));
      }
    },
    [dispatch, searchText],
  );

  const handleBackClicked = useCallback(
    (e: React.MouseEvent<HTMLButtonElement>) => {
      releaseMouseFocus(e);
      goBack();
    },
    [goBack],
  );

  const handleForwardClicked = useCallback(
    (e: React.MouseEvent<HTMLButtonElement>) => {
      releaseMouseFocus(e);
      goForward();
    },
    [goForward],
  );

  const handleSortOrderChanged = useCallback(
    (event: SelectChangeEvent) => {
      dispatch(
        updateSettings({
          key: "fileNavigator",
          value: { sortOrder: event.target.value as SortOrder },
        }),
      );
    },
    [dispatch],
  );

  // A mouse pick or a click outside the menu leaves focus on the select, which would keep the
  // reader's keys in the side pane; the menu restores that focus as it closes, so it is released
  // once the menu is gone.
  const sortSelectRef = useRef<HTMLDivElement>(null);
  const sortClosedByMouse = useRef(false);
  const handleSortClosed = useCallback((e: React.SyntheticEvent) => {
    sortClosedByMouse.current = "detail" in e && typeof e.detail === "number" && e.detail > 0;
  }, []);
  const handleSortMenuExited = useCallback(() => {
    const focused = document.activeElement;
    if (
      sortClosedByMouse.current &&
      focused instanceof HTMLElement &&
      sortSelectRef.current?.contains(focused)
    ) {
      focused.blur();
    }
  }, []);

  const sortOrderLabel = t("book-reader.file-navigator.sort-order.label");

  return (
    <Stack>
      <Box component="form" onSubmit={handleSubmit} sx={{ flexGrow: 1 }}>
        <OutlinedInput
          // Force DOM recreation to update the initial value on external state changes.
          key={currentPath}
          name="path"
          inputRef={pathInputRef}
          defaultValue={currentPath}
          onKeyDown={handlePathKeyDown}
          onBlur={handleBlur}
          size="small"
          fullWidth
          inputProps={{
            "aria-label": t("book-reader.file-navigator.path-label"),
            [REVERT_ON_LEAVE_ATTR]: "",
          }}
          sx={{
            "& .MuiOutlinedInput-input": {
              padding: "4px 8px",
            },
          }}
        />
      </Box>
      <Box
        sx={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          "& .MuiIconButton-root": {
            color: (theme) => theme.palette.primary.main,
          },
          "& .MuiIconButton-root.Mui-disabled": {
            color: (theme) => theme.palette.action.disabled,
          },
        }}
      >
        <Tooltip title={homeHint.tooltip(t("book-reader.file-navigator.home"))}>
          <IconButton
            onClick={handleHomeClicked}
            aria-label={t("book-reader.file-navigator.home")}
            aria-keyshortcuts={homeHint.aria}
          >
            <Home />
          </IconButton>
        </Tooltip>
        <Tooltip title={backHint.tooltip(t("common.back"))} describeChild>
          <span>
            <IconButton
              onClick={handleBackClicked}
              disabled={!canGoBack}
              aria-label={t("common.back")}
              aria-keyshortcuts={canGoBack ? backHint.aria : undefined}
            >
              <ArrowBack />
            </IconButton>
          </span>
        </Tooltip>
        <Tooltip title={forwardHint.tooltip(t("common.forward"))} describeChild>
          <span>
            <IconButton
              onClick={handleForwardClicked}
              disabled={!canGoForward}
              aria-label={t("common.forward")}
              aria-keyshortcuts={canGoForward ? forwardHint.aria : undefined}
            >
              <ArrowForward />
            </IconButton>
          </span>
        </Tooltip>
        <Tooltip title={upHint.tooltip(t("common.up"))}>
          <IconButton
            onClick={handleParentClicked}
            aria-label={t("common.up")}
            aria-keyshortcuts={upHint.aria}
          >
            <ArrowUpward />
          </IconButton>
        </Tooltip>
        <Tooltip title={refreshHint.tooltip(t("common.refresh"))}>
          <IconButton
            onClick={handleRefreshClicked}
            aria-label={t("common.refresh")}
            aria-keyshortcuts={refreshHint.aria}
          >
            <Refresh />
          </IconButton>
        </Tooltip>
        <Select
          ref={sortSelectRef}
          size="small"
          value={fileNavigatorSettings.sortOrder}
          sx={{
            // As high as the path and search boxes around it.
            "& .MuiSelect-select.MuiOutlinedInput-input": {
              display: "flex",
              alignItems: "center",
              minHeight: 0,
              height: 31,
              boxSizing: "border-box",
              padding: "0 28px 0 8px",
              fontSize: "0.875rem",
            },
            "& .MuiSelect-icon": { right: "4px" },
          }}
          renderValue={(sortOrder) => <SortValue sortOrder={sortOrder} />}
          onChange={handleSortOrderChanged}
          onClose={handleSortClosed}
          inputProps={{ "aria-label": sortOrderLabel }}
          MenuProps={{
            slotProps: {
              transition: { onExited: handleSortMenuExited },
              list: { "aria-label": sortOrderLabel },
            },
          }}
        >
          {SORT_ORDERS.map((sortOrder) => (
            <MenuItem key={sortOrder} value={sortOrder}>
              <SortOrderLabel sortOrder={sortOrder} />
            </MenuItem>
          ))}
        </Select>
      </Box>
      <OutlinedInput
        type="search"
        inputRef={searchInputRef}
        inputProps={{ "aria-label": t("book-reader.file-navigator.search-label") }}
        placeholder={t("book-reader.file-navigator.search-placeholder")}
        value={searchText}
        onChange={handleSearchTextChanged}
        onKeyDown={handleSearchKeyDown}
        size="small"
        fullWidth
        sx={{
          paddingLeft: "4px",
          "& .MuiOutlinedInput-input": {
            padding: "4px 8px 4px 4px",
          },
        }}
        startAdornment={
          <InputAdornment position="start" sx={{ marginRight: "0px" }}>
            <Search />
          </InputAdornment>
        }
      />
    </Stack>
  );
}
