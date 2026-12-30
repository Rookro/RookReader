import { error } from "@tauri-apps/plugin-log";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useNotification } from "../../../components/ui/Notification/NotificationContext";
import type { BookWithState } from "../../../domain/entities";
import { archivesAround } from "../../../utils/ArchivePathUtils";

/**
 * Shows a book's file in its folder, in Explorer or the file manager; for a book that is a folder
 * inside an archive, the archive. Tells when neither can be shown.
 *
 * Nothing is checked beforehand, which could hang on a network drive.
 *
 * @returns The function that shows a book's file.
 */
export function useRevealBook(): (book: BookWithState) => Promise<void> {
  const { t } = useTranslation();
  const { showNotification } = useNotification();

  return useCallback(
    async (book: BookWithState) => {
      let failure: unknown;
      for (const path of [book.filePath, ...archivesAround(book.filePath)]) {
        try {
          await revealItemInDir(path);
          return;
        } catch (e) {
          failure = e;
        }
      }
      error(`Failed to show the file of book ${book.id}: ${String(failure)}`);
      showNotification(t("bookshelf.menu.open-file-location-error"), "error");
    },
    [t, showNotification],
  );
}
