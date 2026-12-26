import { WebviewWindow } from "@tauri-apps/api/webviewWindow";
import { error } from "@tauri-apps/plugin-log";

/**
 * Opens the settings window, or brings it to the front if it is already open.
 *
 * @param title - Localized title shown in the window's title bar.
 * @param byKeyboard - Whether a keyboard shortcut or key press triggered opening the window.
 * @param backgroundColor - The theme's background, painted before the window's page draws so
 * it does not open white.
 */
export async function openSettingsWindow(
  title: string,
  byKeyboard: boolean,
  backgroundColor: string,
): Promise<void> {
  try {
    const existing = await WebviewWindow.getByLabel("settings");
    if (existing) {
      await existing.unminimize();
      await existing.setFocus();
      return;
    }
  } catch (e) {
    error(`Failed to bring the settings window to the front: ${e}`);
    return;
  }

  const settingsWindow = new WebviewWindow("settings", {
    url: byKeyboard ? "/#/settings?keyboard=1" : "/#/settings",
    title,
    parent: "main",
    width: 940,
    height: 640,
    minWidth: 640,
    minHeight: 480,
    // Fits the window into the working area of a small screen.
    preventOverflow: true,
    resizable: true,
    center: true,
    backgroundColor,
  });
  // Creation failures arrive as this event; the constructor itself never throws.
  void settingsWindow.once("tauri://error", (event) => {
    error(`Failed to open the settings window: ${JSON.stringify(event.payload)}`);
  });
}

/**
 * Reports whether the settings window's URL hash marks a keyboard-triggered open.
 *
 * @param hash - The window location hash.
 * @returns True when the hash query includes `keyboard=1`.
 */
export function wasSettingsOpenedByKeyboard(hash: string): boolean {
  const queryIndex = hash.indexOf("?");
  if (queryIndex === -1) {
    return false;
  }
  return new URLSearchParams(hash.slice(queryIndex + 1)).get("keyboard") === "1";
}
