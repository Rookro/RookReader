import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { error } from "@tauri-apps/plugin-log";
import { useEffect } from "react";

/**
 * Keeps this window's background (window and webview layers) in the given color.
 *
 * The main window is painted for the theme before it is shown. Following later theme changes
 * keeps a resized window from showing edges in the old theme's color.
 *
 * @param color - The theme's `background.paper`.
 */
export function useWindowBackground(color: string): void {
  useEffect(() => {
    getCurrentWebviewWindow()
      .setBackgroundColor(color)
      .catch((e) => error(`Failed to set the window background: ${String(e)}`));
  }, [color]);
}
