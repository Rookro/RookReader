import { getCurrentWindow } from "@tauri-apps/api/window";
import { error } from "@tauri-apps/plugin-log";
import { useEffect } from "react";
import { useAppDispatch } from "../../../store/store";
import { fullscreenChanged } from "../slice";

/**
 * Keeps `view.isFullscreen` on what the window is: asked at the start, since a reload keeps the
 * window, and after each resize, since full screen can also end from outside the app.
 */
export const useFullscreenSync = (): void => {
  const dispatch = useAppDispatch();
  useEffect(() => {
    const appWindow = getCurrentWindow();
    const sync = async () => {
      try {
        dispatch(fullscreenChanged(await appWindow.isFullscreen()));
      } catch (e) {
        error(`Failed to ask the window for full screen: ${e}`);
      }
    };
    void sync();
    const unlisten = appWindow.onResized(sync);
    return () => {
      unlisten.then((fn) => fn());
    };
  }, [dispatch]);
};
