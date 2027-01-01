import { error } from "@tauri-apps/plugin-log";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../../bindings/api";
import { useNotification } from "../../../components/ui/Notification/NotificationContext";

/**
 * Tells the reader, once per page load, why the app runs on the default settings: start-up
 * could not read the settings file, or found it damaged and replaced it. Renders nothing.
 */
export default function SettingsFileNotifier() {
  const { t } = useTranslation();
  const { showNotification } = useNotification();
  // The effect runs again when the language changes; the question is asked once.
  const asked = useRef(false);

  useEffect(() => {
    if (asked.current) {
      return;
    }
    asked.current = true;
    api.settingsFileProblem().then(
      (problem) => {
        if (!problem) {
          return;
        }
        let message = t("settings.file-unreadable");
        if (problem.kind === "damaged") {
          message = problem.keptAs
            ? t("settings.file-damaged-kept", { file: problem.keptAs })
            : t("settings.file-damaged");
        }
        showNotification(message, "warning", { persist: true });
      },
      (e) => {
        error(`Failed to ask about the settings file: ${e}`);
      },
    );
  }, [showNotification, t]);

  return null;
}
