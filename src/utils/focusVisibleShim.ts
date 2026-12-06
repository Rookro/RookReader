import { isSyntheticKeyEvent } from "./syntheticKeyEvent";

const NON_INPUT_KEYS = new Set([
  "Control",
  "Alt",
  "Shift",
  "Meta",
  "AltGraph",
  "CapsLock",
  "NumLock",
  "ScrollLock",
  "Super",
  "Hyper",
  "Fn",
  "FnLock",
  "Symbol",
  "SymbolLock",
]);

let installed: (() => void) | null = null;

/**
 * Makes `matches(":focus-visible")` true for the focused element while the keyboard is in use.
 * WebKitGTK stops matching it for script-moved focus after a mouse click, which hides MUI's
 * keyboard highlight; MUI asks only through this call.
 *
 * @returns A cleanup that restores `matches`; a no-op when the shim was already installed.
 */
export const installFocusVisibleShim = (): (() => void) => {
  if (installed !== null) {
    return () => {};
  }
  const original = Element.prototype.matches;
  let keyboard = false;
  const onKeyDown = (e: KeyboardEvent) => {
    if (isSyntheticKeyEvent(e) || e.isComposing || e.keyCode === 229 || NON_INPUT_KEYS.has(e.key)) {
      return;
    }
    keyboard = true;
  };
  const onPointerDown = () => {
    keyboard = false;
  };
  window.addEventListener("keydown", onKeyDown, true);
  window.addEventListener("pointerdown", onPointerDown, true);
  Element.prototype.matches = function (this: Element, selectors: string): boolean {
    if (original.call(this, selectors)) {
      return true;
    }
    if (selectors !== ":focus-visible") {
      return false;
    }
    const doc = this.ownerDocument;
    return keyboard && this === doc.activeElement && doc.hasFocus();
  } as Element["matches"];
  const cleanup = () => {
    if (installed !== cleanup) {
      return;
    }
    Element.prototype.matches = original;
    window.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("pointerdown", onPointerDown, true);
    keyboard = false;
    installed = null;
  };
  installed = cleanup;
  return cleanup;
};
