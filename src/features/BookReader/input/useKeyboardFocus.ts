import { useCallback, useEffect, useRef } from "react";
import { isButtonTarget } from "./guards";

const isFocusVisibleElement = (target: EventTarget | null): target is HTMLElement =>
  target instanceof HTMLElement && target.matches(":focus-visible");

/**
 * Tracks the element the keyboard focused while `isActive`, and blurs a keyboard-focused button
 * that a primary pointer press lands on, so MUI drops its keyboard highlight.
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
    const onPointerDown = (e: PointerEvent) => {
      const focused = focusedRef.current;
      focusedRef.current = null;
      // MUI keeps a button's keyboard highlight until the button loses focus, and a click keeps the
      // focus of a focused button; blur it so the click focuses it again as a mouse focus.
      if (
        e.button === 0 &&
        focused !== null &&
        isButtonTarget(focused) &&
        e.target instanceof Node &&
        focused.contains(e.target)
      ) {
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
