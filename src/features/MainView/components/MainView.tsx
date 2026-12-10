import { Box, type SxProps, type Theme } from "@mui/material";
import { useEffect } from "react";
import { useFlushReadingStateOnClose } from "../../../hooks/useFlushReadingStateOnClose";
import { ViewShownContext } from "../../../hooks/useViewShown";
import { useAppSelector } from "../../../store/store";
import BookReader from "../../BookReader/components/BookReader";
import Bookshelf from "../../Bookshelf/components/Bookshelf";
import { useSettingsChange } from "../../Settings/hooks/useSettingsChange";
import UpdaterConfirmDialog from "../../Updater/components/UpdaterConfirmDialog";
import UpdaterMessageDialog from "../../Updater/components/UpdaterMessageDialog";
import UpdaterProgressDialog from "../../Updater/components/UpdaterProgressDialog";
import { useUpdater } from "../../Updater/hooks/useUpdater";
import { useLibrarySync } from "../hooks/useLibrarySync";
import { useWindowTitle } from "../hooks/useWindowTitle";

/**
 * Props for the main content component
 */
export interface MainContentProps {
  /** Styles for the main content component */
  sx?: SxProps<Theme>;
}

/**
 * Main content component
 */
export default function MainContent({ sx }: MainContentProps) {
  useSettingsChange();
  useLibrarySync();
  useFlushReadingStateOnClose();
  useWindowTitle();
  const activeView = useAppSelector((state) => state.view.activeView);
  const checkUpdateOnStartup = useAppSelector(
    (state) => state.settings.startup.checkUpdateOnStartup,
  );
  const {
    checkForUpdates,
    isUpdating,
    updateProgress,
    updateStatus,
    confirmDialogOpen,
    currentUpdate,
    handleConfirmUpdate,
    handleCancelUpdate,
    messageDialogOpen,
    messageDialogTitle,
    messageDialogText,
    messageDialogIsError,
    closeMessageDialog,
  } = useUpdater();

  // biome-ignore lint/correctness/useExhaustiveDependencies: Call once on startup.
  useEffect(() => {
    if (checkUpdateOnStartup ?? true) {
      checkForUpdates(false);
    }
  }, []);

  return (
    <Box sx={sx} data-testid="main-content">
      <ViewShownContext value={activeView === "reader"}>
        <BookReader sx={{ display: activeView === "reader" ? undefined : "none" }} />
      </ViewShownContext>
      <ViewShownContext value={activeView === "bookshelf"}>
        <Bookshelf
          isActive={activeView === "bookshelf"}
          sx={{ display: activeView === "bookshelf" ? undefined : "none" }}
        />
      </ViewShownContext>
      <UpdaterProgressDialog
        isUpdating={isUpdating}
        updateProgress={updateProgress}
        updateStatus={updateStatus}
      />
      <UpdaterConfirmDialog
        open={confirmDialogOpen}
        update={currentUpdate}
        onConfirm={handleConfirmUpdate}
        onCancel={handleCancelUpdate}
      />
      <UpdaterMessageDialog
        open={messageDialogOpen}
        title={messageDialogTitle}
        message={messageDialogText}
        isError={messageDialogIsError}
        onClose={closeMessageDialog}
      />
    </Box>
  );
}
