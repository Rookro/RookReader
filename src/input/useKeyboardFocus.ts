import { useCallback, useEffect, useRef } from "react";
import { isBlurrableControlTarget } from "./guards";

const isFocusVisibleElement = (target: EventTarget | null): target is HTMLElement =>
  target instanceof HTMLElement && target.matches(":focus-visible");

/**
 * Tracks the element the keyboard focused while `isActive`, and blurs a keyboard-focused
 * interactive control (button, combobox, or link) on any pointer press so its visual focus ring
 * drops at the same moment shortcuts stop yielding to it.
 *
 * The focus is recorded at `focusin`: `:focus-visible` read later can change, since the Linux
 * focus-visible shim flips the modality on keydown.
 *
 * @param isActive - Whether the view is shown; the window listeners are attached only then.
 * @returns Whether a target is the element the keyboard focused, and still holds the focus.
 */
export const useKeyboardFocus = (isActive: boolean): ((target: EventTarget | null) => boolean) => {
  const focusedRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isActive) {
      return;
    }
    focusedRef.current = isFocusVisibleElement(document.activeElement)
      ? document.activeElement
      : null;
    const onFocusIn = (e: FocusEvent) => {
      focusedRef.current = isFocusVisibleElement(e.target) ? e.target : null;
    };
    const onFocusOut = () => {
      focusedRef.current = null;
    };
    const onPointerDown = () => {
      const focused = focusedRef.current;
      focusedRef.current = null;
      // Drop keyboard focus from interactive controls on any pointer press so the visible focus
      // ring disappears in lockstep with `isKeyboardFocused` turning false.
      if (focused !== null && isBlurrableControlTarget(focused)) {
        focused.blur();
      }
    };
    document.addEventListener("focusin", onFocusIn, true);
    document.addEventListener("focusout", onFocusOut, true);
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      focusedRef.current = null;
      document.removeEventListener("focusin", onFocusIn, true);
      document.removeEventListener("focusout", onFocusOut, true);
      window.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [isActive]);

  return useCallback((target) => target !== null && target === focusedRef.current, []);
};
