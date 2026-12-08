import ArrowBack from "@mui/icons-material/ArrowBack";
import ArrowForward from "@mui/icons-material/ArrowForward";
import LocalLibrary from "@mui/icons-material/LocalLibrary";
import LooksOne from "@mui/icons-material/LooksOne";
import LooksTwo from "@mui/icons-material/LooksTwo";
import Settings from "@mui/icons-material/Settings";
import ViewColumn from "@mui/icons-material/ViewColumn";
import { Box, IconButton, OutlinedInput, Toolbar, Tooltip } from "@mui/material";
import { debug } from "@tauri-apps/plugin-log";
import type React from "react";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import ReadingDirectionIcon from "../../../components/ui/ReadingDirectionIcon";
import { useAppDispatch, useAppSelector } from "../../../store/store";
import { openSettingsWindow } from "../../../utils/WindowOpener";
import { setActiveView } from "../../MainView/slice";
import { updateSettings } from "../../Settings/slice";
import { useShortcutHint } from "../../Shortcuts/useShortcutHint";
import { useReadingDirection } from "../hooks/useReadingDirection";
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
  const toggleShelf = useShortcutHint({ scope: "global", command: "toggleReaderBookshelf" });
  const openSettings = useShortcutHint({ scope: "global", command: "openSettings" });
  const enableSpread = useAppSelector((state) => state.settings.reader.comic.enableSpread);
  const currentPath = useAppSelector(
    (state) => state.reader.history[state.reader.historyIndex] ?? "",
  );
  const canGoBack = useAppSelector((state) => state.reader.historyIndex > 0);
  const canGoForward = useAppSelector(
    (state) => state.reader.history.length - state.reader.historyIndex > 1,
  );
  const isNovel = useAppSelector((state) => state.reader.isNovel);
  const isSpreadShifted = useAppSelector((state) => state.reader.isSpreadShifted);
  const dispatch = useAppDispatch();

  // A novel reports its own direction and cannot be switched; comics follow the setting.
  const isRtl = useReadingDirection() === "rtl";

  const formAction = useCallback(
    (formData: FormData) => {
      const inputPath = formData.get("path")?.toString();

      if (inputPath && inputPath !== currentPath) {
        dispatch(openBook({ path: inputPath, origin: null }));
      }
    },
    [dispatch, currentPath],
  );

  const handleBlur = useCallback((e: React.FocusEvent<HTMLInputElement>) => {
    e.currentTarget.form?.requestSubmit();
  }, []);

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
      await openSettingsWindow(t("common.settings"), e.detail === 0);
    },
    [t],
  );

  const handleContextMenu = useCallback((e: React.MouseEvent<HTMLElement>) => {
    e.stopPropagation();
  }, []);

  return (
    <Toolbar variant="dense" disableGutters sx={{ minHeight: "40px" }}>
      <Tooltip
        title={
          toggleShelf.key
            ? t("common.shortcut-tooltip", {
                label: t("book-reader.move-to-bookshelf"),
                key: toggleShelf.key,
              })
            : t("book-reader.move-to-bookshelf")
        }
      >
        <IconButton
          onClick={handleLibraryClicked}
          aria-label="library"
          aria-keyshortcuts={toggleShelf.aria}
        >
          <LocalLibrary />
        </IconButton>
      </Tooltip>
      <Tooltip title={t("common.back")}>
        <span>
          <IconButton onClick={handleBackClicked} disabled={!canGoBack} aria-label="back">
            <ArrowBack />
          </IconButton>
        </span>
      </Tooltip>
      <Tooltip title={t("common.forward")}>
        <span>
          <IconButton onClick={handleForwardClicked} disabled={!canGoForward} aria-label="forward">
            <ArrowForward />
          </IconButton>
        </span>
      </Tooltip>
      <Box component="form" action={formAction} sx={{ flexGrow: 1 }}>
        <OutlinedInput
          // Force DOM recreation to update the initial value on external state changes.
          key={currentPath}
          name="path"
          defaultValue={currentPath}
          onContextMenu={handleContextMenu}
          onBlur={handleBlur}
          size="small"
          fullWidth
          inputProps={{ "aria-label": "container-path-input" }}
          sx={{
            bgcolor: (theme) => theme.palette.background.default,
            "& .MuiOutlinedInput-input": {
              padding: "4px 8px",
            },
          }}
        />
      </Box>
      <BookmarkToggleButton />
      <Tooltip title={t("book-reader.toggle-spread")}>
        <IconButton onClick={handleSwitchTwoPagedClicked} aria-label="toggle-two-paged">
          {enableSpread ? <LooksTwo /> : <LooksOne />}
        </IconButton>
      </Tooltip>
      <Tooltip
        title={isSpreadShifted ? t("book-reader.reset-spread") : t("book-reader.shift-spread")}
      >
        <span>
          <IconButton
            onClick={handleShiftSpreadClicked}
            disabled={!enableSpread}
            color={isSpreadShifted ? "primary" : "default"}
            aria-label="shift-spread"
          >
            <ViewColumn />
          </IconButton>
        </span>
      </Tooltip>
      <Tooltip
        title={
          isNovel
            ? t("book-reader.direction-auto")
            : isRtl
              ? t("book-reader.switch-to-ltr")
              : t("book-reader.switch-to-rtl")
        }
      >
        <span>
          <IconButton
            onClick={handleSwitchDirectionClicked}
            disabled={isNovel}
            aria-label="toggle-direction"
          >
            <ReadingDirectionIcon direction={isRtl ? "rtl" : "ltr"} />
          </IconButton>
        </span>
      </Tooltip>
      <Tooltip title={t("common.settings")}>
        <IconButton
          onClick={handleSettingsClicked}
          aria-label="settings"
          aria-keyshortcuts={openSettings.aria}
        >
          <Settings />
        </IconButton>
      </Tooltip>
    </Toolbar>
  );
}
