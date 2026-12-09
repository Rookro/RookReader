import { MODIFIER_KEYS } from "./combo";

/** Tells a right-button `contextmenu` from one the keyboard opened. */
export interface RightClickTracker {
  /** Whether a `contextmenu` came from the right button: the first one, with its own button, after a right press and no non-modifier key since. */
  isRightClick: (e: MouseEvent) => boolean;
  /** Removes the tracker's listeners. */
  detach: () => void;
}

/**
 * Tracks right-button presses on a window or document. WebKitGTK reports the right button for
 * a `contextmenu` the Menu key or `Shift+F10` opened, so the event's `button` alone cannot tell
 * it from a click; on both engines the right button's `mousedown` comes before its `contextmenu`.
 * Each press counts for the next `contextmenu` on the target only, whether or not it is checked.
 *
 * @param target - The window or document whose `contextmenu` events will be checked.
 * @returns The tracker, listening in the capture phase until it is detached.
 */
export const trackRightClicks = (target: Window | Document): RightClickTracker => {
  let pressed = false;
  let rightClick: Event | null = null;
  const onMouseDown: EventListener = (e) => {
    pressed = (e as MouseEvent).button === 2;
  };
  // A held modifier repeats its keydown on Windows, where `contextmenu` follows the release.
  const onKeyDown: EventListener = (e) => {
    if (!MODIFIER_KEYS.includes((e as KeyboardEvent).key)) {
      pressed = false;
    }
  };
  const onContextMenu: EventListener = (e) => {
    rightClick = (e as MouseEvent).button === 2 && pressed ? e : null;
    pressed = false;
  };
  target.addEventListener("mousedown", onMouseDown, true);
  target.addEventListener("keydown", onKeyDown, true);
  target.addEventListener("contextmenu", onContextMenu, true);
  return {
    isRightClick: (e) => e === rightClick,
    detach: () => {
      target.removeEventListener("mousedown", onMouseDown, true);
      target.removeEventListener("keydown", onKeyDown, true);
      target.removeEventListener("contextmenu", onContextMenu, true);
    },
  };
};
