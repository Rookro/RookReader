import { getCurrentWindow } from "@tauri-apps/api/window";
import { error } from "@tauri-apps/plugin-log";
import { useEffect } from "react";
import { dispatchSettingsWindowKey } from "../input/dispatch";
import { commitPendingEdit } from "../pendingEdits";

/**
 * Handles the settings window's keyboard shortcuts (`Ctrl+Tab`, `Ctrl+Shift+Tab`, `Esc`, `Ctrl+W`).
 *
 * @param stepTab - Moves to the next (`1`) or previous (`-1`) settings tab, wrapping at the ends.
 */
export const useSettingsWindowKeys = (stepTab: (step: 1 | -1) => void): void => {
  useEffect(() => {
    const close = () => {
      void getCurrentWindow()
        .close()
        .catch((e) => {
          error(`Failed to close the settings window: ${e}`);
        });
    };
    const onKeyDown = (event: KeyboardEvent) => {
      dispatchSettingsWindowKey(event, {
        commitPendingEdit,
        run: { stepTab, close },
      });
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [stepTab]);
};
