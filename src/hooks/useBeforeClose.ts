import type { UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect } from "react";
import { useAppStore } from "../store/store";
import { leaveFullscreen } from "../utils/fullscreen";

/**
 * Writes the pending reading position and leaves full screen before the window closes.
 *
 * Tauri destroys the window only after the close-requested handler resolves, so awaiting
 * the write here is what makes the last page turn survive a close. The window-state plugin
 * saves a full-screen window's size like any other, so the window takes its own size back
 * first. Once a handler is registered the window is destroyed from here, which needs
 * `core:window:allow-destroy` in the capability; without it the close button does nothing.
 */
export const useBeforeClose = () => {
  const store = useAppStore();
  useEffect(() => {
    const unlisten: Promise<UnlistenFn> = getCurrentWindow().onCloseRequested(async () => {
      await store.flushReadingState();
      await leaveFullscreen();
    });
    return () => {
      unlisten.then((fn) => fn());
    };
  }, [store]);
};
