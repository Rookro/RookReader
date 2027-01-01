import { getCurrentWindow } from "@tauri-apps/api/window";
import { error } from "@tauri-apps/plugin-log";
import { useEffect } from "react";
import { commitPendingEdit } from "../../../input/pendingEdits";
import { useAppSelector } from "../../../store/store";
import { selectSettingsWindowBindings } from "../../Shortcuts/selectors";
import { dispatchSettingsWindowKey } from "../input/dispatch";

/**
 * Handles the settings window's keyboard shortcuts, read from the settings.
 *
 * @param stepTab - Moves to the next (`1`) or previous (`-1`) settings tab, wrapping at the ends.
 */
export const useSettingsWindowKeys = (stepTab: (step: 1 | -1) => void): void => {
  const bindings = useAppSelector(selectSettingsWindowBindings);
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
        bindings,
        commitPendingEdit,
        run: { stepTab, close },
      });
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [stepTab, bindings]);
};
