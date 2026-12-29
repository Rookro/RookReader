import { getCurrentWindow } from "@tauri-apps/api/window";
import { error } from "@tauri-apps/plugin-log";

/**
 * Gives a full-screen window its own size and position back. A failure is logged, and the
 * promise resolves all the same, so that it never keeps a window from closing.
 */
export const leaveFullscreen = async (): Promise<void> => {
  try {
    const appWindow = getCurrentWindow();
    if (await appWindow.isFullscreen()) {
      await appWindow.setFullscreen(false);
    }
  } catch (e) {
    error(`Failed to leave full screen: ${e}`);
  }
};
