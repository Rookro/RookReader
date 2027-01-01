import { getCurrentWindow } from "@tauri-apps/api/window";
import { error } from "@tauri-apps/plugin-log";
import { useCallback } from "react";
import { useAppStore } from "../../../store/store";
import { fullscreenChanged } from "../slice";

/**
 * Turns the window's full screen on or off.
 *
 * @returns A function that stays the same and toggles full screen. A window that refuses is
 *   logged and leaves the state as it was.
 */
export const useToggleFullscreen = (): (() => Promise<void>) => {
  const store = useAppStore();
  return useCallback(async () => {
    const isFullscreen = !store.getState().view.isFullscreen;
    try {
      await getCurrentWindow().setFullscreen(isFullscreen);
      store.dispatch(fullscreenChanged(isFullscreen));
    } catch (e) {
      error(`Failed to turn full screen ${isFullscreen ? "on" : "off"}: ${e}`);
    }
  }, [store]);
};
