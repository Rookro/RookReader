import ArrowBack from "@mui/icons-material/ArrowBack";
import ArrowForward from "@mui/icons-material/ArrowForward";
import LocalLibrary from "@mui/icons-material/LocalLibrary";
import LooksOne from "@mui/icons-material/LooksOne";
import LooksTwo from "@mui/icons-material/LooksTwo";
import Settings from "@mui/icons-material/Settings";
import ViewColumn from "@mui/icons-material/ViewColumn";
import { Box, IconButton, OutlinedInput, Toolbar, useTheme } from "@mui/material";
import { debug } from "@tauri-apps/plugin-log";
import type React from "react";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import ReadingDirectionIcon from "../../../components/ui/ReadingDirectionIcon";
import Tooltip from "../../../components/ui/Tooltip";
import { useAppDispatch, useAppSelector } from "../../../store/store";
import { openSettingsWindow } from "../../../utils/WindowOpener";
import { setActiveView } from "../../MainView/slice";
import { updateSettings } from "../../Settings/slice";
import { useShortcutHint } from "../../Shortcuts/useShortcutHint";
import { usePathBox } from "../hooks/usePathBox";
import { useReadingDirection } from "../hooks/useReadingDirection";
import { isBareEscape, isComposing, REVERT_ON_LEAVE_ATTR } from "../input/guards";
import {
  goBackBookHistory,
  goForwardBookHistory,
  openBook,
  toggleReadingDirection,
  toggleSpreadShift,
} from "../slice";
import BookmarkToggleButton from "./BookmarkToggleButton";

/**
 * Toolbar of the reader: back/forward, path input, and view controls.
 */
export default function ReaderToolbar() {
  const { t } = useTranslation();
  const theme = useTheme();
  const toggleShelf = useShortcutHint({ scope: "global", command: "toggleReaderBookshelf" });
  const openSettings = useShortcutHint({ scope: "global", command: "openSettings" });
  const historyBack = useShortcutHint({ scope: "reader", command: "historyBack" });
  const historyForward = useShortcutHint({ scope: "reader", command: "historyForward" });
  const toggleSpread = useShortcutHint({ scope: "reader", command: "toggleSpread" });
  const shiftSpread = useShortcutHint({ scope: "reader", command: "shiftSpread" });
  const toggleDirection = useShortcutHint({ scope: "reader", command: "toggleDirection" });
  const enableSpread = useAppSelector((state) => state.settings.reader.comic.enableSpread);
  const currentPath = useAppSelector(
    (state) => state.reader.history[state.reader.historyIndex] ?? "",
  );
  const loadFailed = useAppSelector((state) => state.reader.loadFailed);
  const origin = useAppSelector((state) => state.reader.origin);
  const canGoBack = useAppSelector((state) => state.reader.historyIndex > 0);
  const canGoForward = useAppSelector(
    (state) => state.reader.history.length - state.reader.historyIndex > 1,
  );
  const isNovel = useAppSelector((state) => state.reader.isNovel);
  const isSpreadShifted = useAppSelector((state) => state.reader.isSpreadShifted);
  const dispatch = useAppDispatch();

  // A novel reports its own direction and cannot be switched; comics follow the setting.
  const isRtl = useReadingDirection() === "rtl";

  const { handleSubmit, handleBlur } = usePathBox({
    currentPath,
    errorContext: "open-container",
    onPath: (path) => dispatch(openBook({ path, origin: null })),
    onCurrentPath: (input) => {
      if (loadFailed) {
        dispatch(openBook({ path: currentPath, origin }));
        // Another path remounts the box, which drops its focus; the page keys need that here too.
        input.blur();
      }
    },
  });

  const handlePathKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (isBareEscape(e) && !isComposing(e.nativeEvent)) {
        e.preventDefault();
        if (e.currentTarget.value !== currentPath) {
          e.currentTarget.value = currentPath;
        } else {
          e.currentTarget.blur();
        }
      }
    },
    [currentPath],
  );

  const handleSwitchTwoPagedClicked = useCallback(
    (_e: React.MouseEvent<HTMLButtonElement>) => {
      dispatch(
        updateSettings({
          key: "reader",
          value: { comic: { enableSpread: !enableSpread } },
        }),
      );
    },
    [dispatch, enableSpread],
  );

  const handleShiftSpreadClicked = useCallback(() => {
    dispatch(toggleSpreadShift());
  }, [dispatch]);

  const handleSwitchDirectionClicked = useCallback(
    (_e: React.MouseEvent<HTMLButtonElement>) => {
      dispatch(toggleReadingDirection());
    },
    [dispatch],
  );

  const handleLibraryClicked = useCallback(
    (e: React.MouseEvent<HTMLButtonElement>) => {
      // A button pressed with Enter or Space clicks with detail 0.
      dispatch(setActiveView("bookshelf", e.detail === 0));
    },
    [dispatch],
  );

  const handleBackClicked = useCallback(
    (_e: React.MouseEvent<HTMLButtonElement>) => {
      dispatch(goBackBookHistory());
    },
    [dispatch],
  );

  const handleForwardClicked = useCallback(
    (_e: React.MouseEvent<HTMLButtonElement>) => {
      dispatch(goForwardBookHistory());
    },
    [dispatch],
  );

  const handleSettingsClicked = useCallback(
    async (e: React.MouseEvent<HTMLButtonElement>) => {
      debug("handleSettingsClicked");
      await openSettingsWindow(
        t("common.settings"),
        e.detail === 0,
        theme.palette.background.paper,
      );
    },
    [t, theme],
  );

  const handleContextMenu = useCallback((e: React.MouseEvent<HTMLElement>) => {
    e.stopPropagation();
  }, []);

  const shiftSpreadLabel = isSpreadShifted
    ? t("book-reader.reset-spread")
    : t("book-reader.shift-spread");
  const directionLabel = isNovel
    ? t("book-reader.direction-auto")
    : t(isRtl ? "book-reader.switch-to-ltr" : "book-reader.switch-to-rtl");

  return (
    <Toolbar variant="dense" disableGutters sx={{ minHeight: "40px" }}>
      <Tooltip title={toggleShelf.tooltip(t("book-reader.move-to-bookshelf"))}>
        <IconButton
          onClick={handleLibraryClicked}
          aria-label={t("book-reader.move-to-bookshelf")}
          data-testid="reader-to-bookshelf"
          aria-keyshortcuts={toggleShelf.aria}
        >
          <LocalLibrary />
        </IconButton>
      </Tooltip>
      <Tooltip title={historyBack.tooltip(t("common.back"))} describeChild>
        <span>
          <IconButton
            onClick={handleBackClicked}
            disabled={!canGoBack}
            aria-label={t("common.back")}
            data-testid="reader-back"
            aria-keyshortcuts={canGoBack ? historyBack.aria : undefined}
          >
            <ArrowBack />
          </IconButton>
        </span>
      </Tooltip>
      <Tooltip title={historyForward.tooltip(t("common.forward"))} describeChild>
        <span>
          <IconButton
            onClick={handleForwardClicked}
            disabled={!canGoForward}
            aria-label={t("common.forward")}
            data-testid="reader-forward"
            aria-keyshortcuts={canGoForward ? historyForward.aria : undefined}
          >
            <ArrowForward />
          </IconButton>
        </span>
      </Tooltip>
      <Box component="form" onSubmit={handleSubmit} sx={{ flexGrow: 1 }}>
        <OutlinedInput
          // Force DOM recreation to update the initial value on external state changes.
          key={currentPath}
          name="path"
          defaultValue={currentPath}
          onContextMenu={handleContextMenu}
          onKeyDown={handlePathKeyDown}
          onBlur={handleBlur}
          size="small"
          fullWidth
          inputProps={{
            "aria-label": t("book-reader.path-label"),
            "data-testid": "reader-path",
            [REVERT_ON_LEAVE_ATTR]: "",
          }}
          sx={{
            bgcolor: (theme) => theme.palette.background.default,
            "& .MuiOutlinedInput-input": {
              padding: "4px 8px",
            },
          }}
        />
      </Box>
      <BookmarkToggleButton />
      {/* The spread and direction keys do nothing in a novel, so its buttons show none. */}
      <Tooltip
        title={
          isNovel
            ? t("book-reader.toggle-spread")
            : toggleSpread.tooltip(t("book-reader.toggle-spread"))
        }
        describeChild
      >
        <span>
          <IconButton
            onClick={handleSwitchTwoPagedClicked}
            disabled={isNovel}
            aria-label={t("book-reader.toggle-spread")}
            data-testid="reader-toggle-spread"
            aria-keyshortcuts={isNovel ? undefined : toggleSpread.aria}
          >
            {enableSpread ? <LooksTwo /> : <LooksOne />}
          </IconButton>
        </span>
      </Tooltip>
      <Tooltip
        title={isNovel ? shiftSpreadLabel : shiftSpread.tooltip(shiftSpreadLabel)}
        describeChild
      >
        <span>
          <IconButton
            onClick={handleShiftSpreadClicked}
            disabled={!enableSpread || isNovel}
            color={isSpreadShifted ? "primary" : "default"}
            aria-label={shiftSpreadLabel}
            aria-keyshortcuts={enableSpread && !isNovel ? shiftSpread.aria : undefined}
          >
            <ViewColumn />
          </IconButton>
        </span>
      </Tooltip>
      <Tooltip
        title={isNovel ? directionLabel : toggleDirection.tooltip(directionLabel)}
        describeChild
      >
        <span>
          <IconButton
            onClick={handleSwitchDirectionClicked}
            disabled={isNovel}
            aria-label={directionLabel}
            data-testid="reader-toggle-direction"
            aria-keyshortcuts={isNovel ? undefined : toggleDirection.aria}
          >
            <ReadingDirectionIcon direction={isRtl ? "rtl" : "ltr"} />
          </IconButton>
        </span>
      </Tooltip>
      <Tooltip title={openSettings.tooltip(t("common.settings"))}>
        <IconButton
          onClick={handleSettingsClicked}
          aria-label={t("common.settings")}
          data-testid="reader-settings"
          aria-keyshortcuts={openSettings.aria}
        >
          <Settings />
        </IconButton>
      </Tooltip>
    </Toolbar>
  );
}
