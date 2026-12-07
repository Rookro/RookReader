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

const NON_TEXT_INPUT_TYPES = new Set([
  "button",
  "checkbox",
  "color",
  "file",
  "hidden",
  "image",
  "radio",
  "range",
  "reset",
  "submit",
]);

const isTextEntry = (el: Element): boolean => {
  if (el instanceof HTMLTextAreaElement) {
    return true;
  }
  if (el instanceof HTMLInputElement) {
    return !NON_TEXT_INPUT_TYPES.has(el.type);
  }
  return el instanceof HTMLElement && el.isContentEditable === true;
};

let installed: (() => void) | null = null;

/**
 * Tracks input modality (`"none"`, `"pointer"`, `"keyboard"`) to keep `matches(":focus-visible")`
 * accurate on WebKitGTK: before any input it defers to the engine, after a pointer press it
 * suppresses inherited matches on non-text-entry elements, and after a key press it matches the
 * active element while the document has focus.
 *
 * @returns A cleanup that restores `matches`; a no-op when the shim was already installed.
 */
export const installFocusVisibleShim = (): (() => void) => {
  if (installed !== null) {
    return () => {};
  }
  const original = Element.prototype.matches;
  let modality: "none" | "pointer" | "keyboard" = "none";
  const onKeyDown = (e: KeyboardEvent) => {
    if (isSyntheticKeyEvent(e) || e.isComposing || e.keyCode === 229 || NON_INPUT_KEYS.has(e.key)) {
      return;
    }
    modality = "keyboard";
  };
  const onPointerDown = () => {
    modality = "pointer";
  };
  window.addEventListener("keydown", onKeyDown, true);
  window.addEventListener("pointerdown", onPointerDown, true);
  Element.prototype.matches = function (this: Element, selectors: string): boolean {
    if (selectors !== ":focus-visible") {
      return original.call(this, selectors);
    }
    switch (modality) {
      case "none":
        return original.call(this, selectors);
      case "pointer":
        return isTextEntry(this) && original.call(this, selectors);
      case "keyboard": {
        if (original.call(this, selectors)) {
          return true;
        }
        const doc = this.ownerDocument;
        return this === doc.activeElement && doc.hasFocus();
      }
    }
  } as Element["matches"];
  const cleanup = () => {
    if (installed !== cleanup) {
      return;
    }
    Element.prototype.matches = original;
    window.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("pointerdown", onPointerDown, true);
    modality = "none";
    installed = null;
  };
  installed = cleanup;
  return cleanup;
};
