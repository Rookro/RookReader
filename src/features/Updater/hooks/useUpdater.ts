import { debug, error } from "@tauri-apps/plugin-log";
import { openUrl } from "@tauri-apps/plugin-opener";
import { relaunch } from "@tauri-apps/plugin-process";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../../bindings/api";
import { useNotification } from "../../../components/ui/Notification/NotificationContext";

/** The page of a release, without its version. */
const RELEASE_PAGE_BASE = "https://github.com/Rookro/RookReader/releases/tag/v";

/**
 * Lock to prevent the update dialog from being displayed twice in this window; the
 * backend's update prompt lock keeps the other window from showing it too.
 */
let isCheckingGlobal = false;

/**
 * Hook to manage the application updater logic. A manual check opens the dialog; the one at
 * start-up shows a notification, whose buttons open the dialog or do what its main button does.
 */
export function useUpdater() {
  const { t } = useTranslation();
  const { showNotification } = useNotification();
  const [isUpdating, setIsUpdating] = useState(false);
  const [updateProgress, setUpdateProgress] = useState(0);
  const [updateStatus, setUpdateStatus] = useState("");

  const [confirmDialogOpen, setConfirmDialogOpen] = useState(false);
  const [currentUpdate, setCurrentUpdate] = useState<Update | null>(null);
  // Whether the app can install `currentUpdate`, or only show its release page.
  const [canInstall, setCanInstall] = useState(false);

  const [messageDialogOpen, setMessageDialogOpen] = useState(false);
  const [messageDialogTitle, setMessageDialogTitle] = useState("");
  const [messageDialogText, setMessageDialogText] = useState("");
  const [messageDialogIsError, setMessageDialogIsError] = useState(false);

  const showMessage = useCallback((title: string, message: string, isError: boolean = false) => {
    setMessageDialogTitle(title);
    setMessageDialogText(message);
    setMessageDialogIsError(isError);
    setMessageDialogOpen(true);
  }, []);

  const closeMessageDialog = useCallback(() => {
    setMessageDialogOpen(false);
  }, []);

  const holdsPromptRef = useRef(false);
  const releasePrompt = useCallback(() => {
    if (!holdsPromptRef.current) {
      return;
    }
    holdsPromptRef.current = false;
    api.releaseUpdatePrompt().catch((e) => error(`Failed to release the update dialog: ${e}`));
  }, []);

  // Once the hook has unmounted, a check still running must not touch the locks: another
  // instance may hold them by then.
  const mountedRef = useRef(false);

  // Safety net: if the hook unmounts while the global check lock is held (e.g. the
  // confirm dialog was still open), release it so future update checks aren't blocked.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      isCheckingGlobal = false;
      releasePrompt();
    };
  }, [releasePrompt]);

  /**
   * Claims the update prompt from the other window. When that window holds it, says so and
   * frees this window's lock.
   */
  const claimPrompt = useCallback(async (): Promise<boolean> => {
    const claimed = await api.claimUpdatePrompt();
    holdsPromptRef.current = claimed;
    if (!mountedRef.current) {
      releasePrompt();
      return false;
    }
    if (!claimed) {
      debug("Skipping the update dialog because the other window shows it.");
      showMessage(t("updater.dialog-title"), t("updater.already-open"));
      isCheckingGlobal = false;
    }
    return claimed;
  }, [releasePrompt, showMessage, t]);

  /** Takes this window's lock and the prompt, for a button of the notification. */
  const beginPrompt = useCallback(async (): Promise<boolean> => {
    if (isCheckingGlobal || !mountedRef.current) {
      debug("Skipping the update because another check is in progress.");
      return false;
    }
    isCheckingGlobal = true;
    try {
      return await claimPrompt();
    } catch (e) {
      error(`Failed to claim the update dialog: ${e}`);
      if (mountedRef.current) {
        isCheckingGlobal = false;
      }
      return false;
    }
  }, [claimPrompt]);

  const openDialog = useCallback((update: Update, installable: boolean) => {
    setCurrentUpdate(update);
    setCanInstall(installable);
    setConfirmDialogOpen(true);
  }, []);

  /** Downloads and installs the update, then restarts the app. Needs the prompt. */
  const installUpdate = useCallback(
    async (update: Update) => {
      setIsUpdating(true);
      setUpdateStatus(t("updater.downloading"));

      try {
        let downloaded = 0;
        let contentLength = 0;

        await update.downloadAndInstall((event) => {
          switch (event.event) {
            case "Started":
              contentLength = event.data.contentLength || 0;
              debug(`Start downloading update...(total: ${contentLength})`);
              setUpdateStatus(t("updater.downloading"));
              break;
            case "Progress":
              downloaded += event.data.chunkLength;
              if (contentLength > 0) {
                const percent = Math.round((downloaded / contentLength) * 100);
                debug(`Downloading update... (downloaded: ${downloaded}, progress: ${percent}%)`);
                setUpdateProgress(percent);
              }
              break;
            case "Finished":
              debug(`Finished installing update`);
              setUpdateStatus(t("updater.installing"));
              break;
          }
        });

        await relaunch();
      } catch (e) {
        error(`Failed to install update: ${e}`);
        releasePrompt();
        showMessage(
          t("updater.dialog-error-title"),
          t("updater.installing-error", { error: String(e) }),
          true,
        );
      } finally {
        setIsUpdating(false);
        setUpdateProgress(0);
        setUpdateStatus("");
        isCheckingGlobal = false;
      }
    },
    [t, showMessage, releasePrompt],
  );

  /** Opens the release page of `version`; when that fails, shows its address. */
  const openReleasePage = useCallback(
    async (version: string) => {
      const url = `${RELEASE_PAGE_BASE}${version}`;
      try {
        await openUrl(url);
      } catch (e) {
        error(`Failed to open the release page: ${e}`);
        showMessage(t("updater.dialog-title"), t("updater.open-release-page-error", { url }), true);
      }
    },
    [t, showMessage],
  );

  const showDetails = useCallback(
    async (update: Update, installable: boolean) => {
      if (await beginPrompt()) {
        openDialog(update, installable);
      }
    },
    [beginPrompt, openDialog],
  );

  const installNow = useCallback(
    async (update: Update) => {
      if (await beginPrompt()) {
        await installUpdate(update);
      }
    },
    [beginPrompt, installUpdate],
  );

  // The notification keeps the buttons it was shown with, while `t` belongs to one language:
  // its buttons run the newest handlers.
  const noticeHandlersRef = useRef({ showDetails, installNow, openReleasePage });
  useEffect(() => {
    noticeHandlersRef.current = { showDetails, installNow, openReleasePage };
  }, [showDetails, installNow, openReleasePage]);

  const showNotice = useCallback(
    (update: Update, installable: boolean) => {
      const { version } = update;
      showNotification(t("updater.available", { version }), "info", {
        persist: true,
        actions: [
          {
            label: t("updater.details"),
            onClick: () => noticeHandlersRef.current.showDetails(update, installable),
          },
          installable
            ? {
                label: t("updater.dialog-update-label"),
                onClick: () => noticeHandlersRef.current.installNow(update),
                primary: true,
              }
            : {
                label: t("updater.open-release-page"),
                onClick: () => noticeHandlersRef.current.openReleasePage(version),
                primary: true,
              },
        ],
      });
    },
    [showNotification, t],
  );

  const checkForUpdates = useCallback(
    async (manualCheck: boolean = false) => {
      if (isCheckingGlobal) {
        debug("Skipping update check because another check is already in progress.");
        return;
      }
      isCheckingGlobal = true;

      try {
        const installable = await api.canInstallUpdates();

        debug("Checking for updates...");
        const update = await check();
        debug(
          `Update check completed. ${update ? `Update available: ${update.version}` : "No update available"}`,
        );
        if (!mountedRef.current) {
          return;
        }

        if (!update) {
          if (manualCheck) {
            showMessage(t("updater.dialog-title"), t("updater.not-available"));
          }
          isCheckingGlobal = false;
          return;
        }

        if (!manualCheck) {
          showNotice(update, installable);
          isCheckingGlobal = false;
          return;
        }

        if (await claimPrompt()) {
          openDialog(update, installable);
        }
      } catch (e) {
        error(`Failed to check for updates: ${e}`);
        if (!mountedRef.current) {
          return;
        }
        if (manualCheck) {
          showMessage(
            t("updater.dialog-error-title"),
            t("updater.checking-error", { error: String(e) }),
            true,
          );
        }
        isCheckingGlobal = false;
      }
    },
    [claimPrompt, openDialog, showMessage, showNotice, t],
  );

  const handleConfirmUpdate = useCallback(async () => {
    // The button can still be pressed while the dialog leaves.
    if (!confirmDialogOpen || !currentUpdate) {
      return;
    }
    setConfirmDialogOpen(false);
    if (canInstall) {
      await installUpdate(currentUpdate);
      return;
    }

    isCheckingGlobal = false;
    releasePrompt();
    await openReleasePage(currentUpdate.version);
  }, [canInstall, confirmDialogOpen, currentUpdate, installUpdate, openReleasePage, releasePrompt]);

  const handleCancelUpdate = useCallback(() => {
    debug("User cancelled update");
    setConfirmDialogOpen(false);
    isCheckingGlobal = false;
    releasePrompt();
  }, [releasePrompt]);

  return {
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
  };
}
