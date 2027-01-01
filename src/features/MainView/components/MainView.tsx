import { Box, Button, type SxProps, type Theme } from "@mui/material";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import ErrorBoundary from "../../../components/ui/ErrorBoundary/ErrorBoundary";
import ErrorScreen from "../../../components/ui/ErrorBoundary/ErrorScreen";
import { useBeforeClose } from "../../../hooks/useBeforeClose";
import { ViewShownContext } from "../../../hooks/useViewShown";
import { useAppDispatch, useAppSelector } from "../../../store/store";
import BookReader from "../../BookReader/components/BookReader";
import Bookshelf from "../../Bookshelf/components/Bookshelf";
import { useSettingsChange } from "../../Settings/hooks/useSettingsChange";
import UpdaterConfirmDialog from "../../Updater/components/UpdaterConfirmDialog";
import UpdaterMessageDialog from "../../Updater/components/UpdaterMessageDialog";
import UpdaterProgressDialog from "../../Updater/components/UpdaterProgressDialog";
import { useUpdater } from "../../Updater/hooks/useUpdater";
import { useFullscreenSync } from "../hooks/useFullscreenSync";
import { useLibrarySync } from "../hooks/useLibrarySync";
import { useWindowTitle } from "../hooks/useWindowTitle";
import { setActiveView } from "../slice";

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
  useBeforeClose();
  useFullscreenSync();
  useWindowTitle();
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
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
    canInstall,
    handleConfirmUpdate,
    handleCancelUpdate,
    messageDialogOpen,
    messageDialogTitle,
    messageDialogText,
    messageDialogIsError,
    closeMessageDialog,
  } = useUpdater();

  // StrictMode runs the effect twice in development.
  const startupCheckDone = useRef(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: Call once on startup.
  useEffect(() => {
    if (startupCheckDone.current) {
      return;
    }
    startupCheckDone.current = true;
    if (checkUpdateOnStartup ?? true) {
      checkForUpdates(false);
    }
  }, []);

  return (
    <Box sx={sx} data-testid="main-content">
      <ViewShownContext value={activeView === "reader"}>
        <ErrorBoundary
          name="reader"
          resetKey={activeView === "reader"}
          fallback={(retry) => (
            <ErrorScreen message={t("error-screen.reader")} onRetry={retry}>
              <Button
                size="small"
                variant="outlined"
                // A button pressed with Enter or Space clicks with detail 0.
                onClick={(e) => dispatch(setActiveView("bookshelf", e.detail === 0))}
              >
                {t("error-screen.show-bookshelf")}
              </Button>
            </ErrorScreen>
          )}
        >
          <BookReader sx={{ display: activeView === "reader" ? undefined : "none" }} />
        </ErrorBoundary>
      </ViewShownContext>
      <ViewShownContext value={activeView === "bookshelf"}>
        <ErrorBoundary
          name="bookshelf"
          resetKey={activeView === "bookshelf"}
          fallback={(retry) => (
            <ErrorScreen message={t("error-screen.bookshelf")} onRetry={retry}>
              <Button
                size="small"
                variant="outlined"
                onClick={(e) => dispatch(setActiveView("reader", e.detail === 0))}
              >
                {t("error-screen.show-reader")}
              </Button>
            </ErrorScreen>
          )}
        >
          <Bookshelf sx={{ display: activeView === "bookshelf" ? undefined : "none" }} />
        </ErrorBoundary>
      </ViewShownContext>
      <UpdaterProgressDialog
        isUpdating={isUpdating}
        updateProgress={updateProgress}
        updateStatus={updateStatus}
      />
      <UpdaterConfirmDialog
        open={confirmDialogOpen}
        update={currentUpdate}
        canInstall={canInstall}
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
