import { MODIFIER_KEYS } from "./combo";

/** Tells a right-button `contextmenu` from one the keyboard opened. */
export interface RightClickTracker {
  /** Whether a `contextmenu` came from the right button: its own button, and a right press since the last non-modifier key. */
  isRightClick: (e: MouseEvent) => boolean;
  /** Removes the tracker's listeners. */
  detach: () => void;
}

/**
 * Tracks right-button presses on a window or document. WebKitGTK reports the right button for
 * a `contextmenu` the Menu key or `Shift+F10` opened, so the event's `button` alone cannot tell
 * it from a click; on both engines the right button's `mousedown` comes before its `contextmenu`.
 *
 * @param target - The window or document whose `contextmenu` events will be checked.
 * @returns The tracker, listening in the capture phase until it is detached.
 */
export const trackRightClicks = (target: Window | Document): RightClickTracker => {
  let pressed = false;
  const onMouseDown: EventListener = (e) => {
    pressed = (e as MouseEvent).button === 2;
  };
  // A held modifier repeats its keydown on Windows, where `contextmenu` follows the release.
  const onKeyDown: EventListener = (e) => {
    if (!MODIFIER_KEYS.includes((e as KeyboardEvent).key)) {
      pressed = false;
    }
  };
  target.addEventListener("mousedown", onMouseDown, true);
  target.addEventListener("keydown", onKeyDown, true);
  return {
    isRightClick: (e) => e.button === 2 && pressed,
    detach: () => {
      target.removeEventListener("mousedown", onMouseDown, true);
      target.removeEventListener("keydown", onKeyDown, true);
    },
  };
};
