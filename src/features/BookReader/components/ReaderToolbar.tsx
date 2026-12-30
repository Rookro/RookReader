import ArrowBack from "@mui/icons-material/ArrowBack";
import ArrowForward from "@mui/icons-material/ArrowForward";
import Settings from "@mui/icons-material/Settings";
import { Box, Divider, IconButton, Toolbar, useTheme } from "@mui/material";
import { debug } from "@tauri-apps/plugin-log";
import type React from "react";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import BookshelfIcon from "../../../components/ui/BookshelfIcon";
import ReadingDirectionIcon from "../../../components/ui/ReadingDirectionIcon";
import SpreadIcon from "../../../components/ui/SpreadIcon";
import SpreadShiftIcon from "../../../components/ui/SpreadShiftIcon";
import Tooltip from "../../../components/ui/Tooltip";
import { useAppDispatch, useAppSelector } from "../../../store/store";
import { openSettingsWindow } from "../../../utils/WindowOpener";
import FullscreenButton from "../../MainView/components/FullscreenButton";
import { setActiveView } from "../../MainView/slice";
import { updateSettings } from "../../Settings/slice";
import { useShortcutHint } from "../../Shortcuts/useShortcutHint";
import { useReadingDirection } from "../hooks/useReadingDirection";
import {
  goBackBookHistory,
  goForwardBookHistory,
  toggleReadingDirection,
  toggleSpreadShift,
} from "../slice";
import BookmarkToggleButton from "./BookmarkToggleButton";
import BookTitleBox from "./BookTitleBox";
import LoupeToggleButton from "./LoupeToggleButton";

/** Sets the buttons for the page view apart from their neighbours. */
const GroupDivider = () => (
  <Divider orientation="vertical" flexItem sx={{ marginX: 0.5, marginY: 1 }} />
);

/** Tells that the open book is a novel, which is a beta feature. */
const BetaMark = () => {
  const { t } = useTranslation();
  return (
    <Tooltip title={t("book-reader.novel-beta.description")} describeChild>
      <Box
        component="span"
        sx={{
          display: "inline-flex",
          alignItems: "center",
          boxSizing: "border-box",
          flexShrink: 0,
          height: 20,
          marginX: 1,
          paddingX: 1,
          border: 1,
          borderRadius: "10px",
          color: "text.secondary",
          fontSize: 12,
          whiteSpace: "nowrap",
          cursor: "default",
        }}
      >
        {t("book-reader.novel-beta.label")}
      </Box>
    </Tooltip>
  );
};

/**
 * Toolbar of the reader: back/forward, the book's title and path, and view controls.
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
  const canGoBack = useAppSelector((state) => state.reader.historyIndex > 0);
  const canGoForward = useAppSelector(
    (state) => state.reader.history.length - state.reader.historyIndex > 1,
  );
  const isNovel = useAppSelector((state) => state.reader.isNovel);
  const isSpreadShifted = useAppSelector((state) => state.reader.isSpreadShifted);
  const dispatch = useAppDispatch();

  // A novel reports its own direction and cannot be switched; comics follow the setting.
  const isRtl = useReadingDirection() === "rtl";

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
          <BookshelfIcon />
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
      <BookTitleBox />
      {isNovel && <BetaMark />}
      <BookmarkToggleButton />
      <GroupDivider />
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
            <SpreadIcon isSpread={enableSpread} />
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
            <SpreadShiftIcon isShifted={isSpreadShifted} />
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
      <LoupeToggleButton />
      <GroupDivider />
      <FullscreenButton />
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
