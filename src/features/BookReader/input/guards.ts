import type { Combo } from "./combo";

/**
 * Whether a key press is being typed into a field rather than sent to the reader.
 *
 * @param target - The event target.
 * @returns `true` for inputs, text areas and content-editable elements.
 */
export const isTextEntryTarget = (target: EventTarget | null): boolean => {
  const element = target as HTMLElement | null;
  return (
    element?.tagName === "INPUT" ||
    element?.tagName === "TEXTAREA" ||
    element?.isContentEditable === true
  );
};

/**
 * Whether a combo can act from a text field: Ctrl/Alt/Meta, Escape or F1–F12, and never an AltGr
 * event, since AltGr characters arrive with Ctrl and Alt held on Windows.
 *
 * @param combo - The key's combo.
 * @param event - The keydown event.
 * @returns `true` when the combo cannot type or edit text.
 */
export const cannotTypeText = (combo: Combo, event: KeyboardEvent): boolean =>
  !event.getModifierState("AltGraph") &&
  (combo.ctrl ||
    combo.alt ||
    combo.meta ||
    combo.key === "Escape" ||
    /^F([1-9]|1[0-2])$/.test(combo.key));

/**
 * Whether a combo holds no modifier.
 *
 * @param combo - The key's combo.
 * @returns `true` without Ctrl, Alt, Shift or Meta.
 */
export const isBare = (combo: Combo): boolean =>
  !combo.ctrl && !combo.alt && !combo.shift && !combo.meta;

/**
 * Whether a key press is `Esc` with no modifier, which a text field takes to clear or revert
 * itself; a modified `Esc` is left to the shortcuts.
 *
 * @param e - A keydown event, native or React's.
 * @returns `true` for `Esc` without Ctrl, Alt, Shift or Meta.
 */
export const isBareEscape = (
  e: Pick<KeyboardEvent, "key" | "ctrlKey" | "altKey" | "shiftKey" | "metaKey">,
): boolean => e.key === "Escape" && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey;

/**
 * Whether a key press is part of an IME composition.
 *
 * @param e - A keydown event.
 * @returns `true` while the IME is composing, including WebKit's `keyCode` 229.
 */
export const isComposing = (e: KeyboardEvent): boolean => e.isComposing || e.keyCode === 229;

/**
 * Whether an event target is the top document's body or root element; another document's
 * (the EPUB iframe's) body does not count.
 *
 * @param target - The event target.
 * @returns `true` for `document.body` and `document.documentElement`.
 */
export const isTopDocumentRoot = (target: EventTarget | null): boolean =>
  target === document.body || target === document.documentElement;

/**
 * Whether an event target is a button (`<button>` or `role="button"`).
 *
 * @param target - The event target.
 * @returns `true` for a `<button>` or an element with `role="button"`.
 */
export const isButtonTarget = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.tagName === "BUTTON" || target.getAttribute("role") === "button");

/**
 * Whether an event target is a combobox (`role="combobox"`, e.g. MUI Select).
 *
 * @param target - The event target.
 * @returns `true` for an element with `role="combobox"`.
 */
export const isComboboxTarget = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && target.getAttribute("role") === "combobox";

/**
 * Whether an event target is a navigable link (`<a href>`).
 *
 * @param target - The event target.
 * @returns `true` for an `<a>` element with an `href` attribute.
 */
export const isLinkTarget = (target: EventTarget | null): boolean =>
  target instanceof HTMLAnchorElement && target.hasAttribute("href");

/**
 * Whether a bare `Space` or `Enter` key activates `target` natively and should yield to it
 * instead of running a bound shortcut.
 *
 * Buttons and comboboxes activate on both `Space` and `Enter`; links activate on `Enter` only.
 *
 * @param target - The event target.
 * @param key - The normalized combo key (`"Space"`, `"Enter"`, etc.).
 * @returns `true` when `key` activates `target`.
 */
export const isKeyActivatedTarget = (target: EventTarget | null, key: string): boolean => {
  if (key === "Space") {
    return isButtonTarget(target) || isComboboxTarget(target);
  }
  if (key === "Enter") {
    return isButtonTarget(target) || isComboboxTarget(target) || isLinkTarget(target);
  }
  return false;
};

/**
 * Whether a keyboard-focused control should be blurred on pointer press so its `:focus-visible`
 * ring stays in sync with `useKeyboardFocus` returning `false`. Text inputs are excluded.
 *
 * @param target - The previously keyboard-focused element.
 * @returns `true` for non-text buttons, comboboxes, and links with `href`.
 */
export const isBlurrableControlTarget = (target: EventTarget | null): boolean =>
  !isTextEntryTarget(target) &&
  (isButtonTarget(target) || isComboboxTarget(target) || isLinkTarget(target));

/**
 * An open Dialog, Menu or Popover anywhere in `doc`; elements inside a hidden (keepMounted)
 * modal do not count.
 *
 * @param doc - The document to search.
 * @returns Whether a modal is open.
 */
export const isModalOpen = (doc: Document): boolean =>
  [...doc.querySelectorAll('[role="dialog"], [role="menu"], .MuiModal-root')].some(
    (el) => !el.closest(".MuiModal-hidden"),
  );

/**
 * Data attribute marking an uncontrolled path input whose unsaved edit should revert to
 * `defaultValue` before a focus-leaving keyboard shortcut blurs it (so blur-to-submit becomes a
 * no-op).
 */
export const REVERT_ON_LEAVE_ATTR = "data-revert-on-leave";

/**
 * Reverts an uncontrolled path input marked with {@link REVERT_ON_LEAVE_ATTR} back to its
 * `defaultValue` before a focus-leaving keyboard shortcut triggers its blur-to-submit handler.
 *
 * @param target - The keydown event target.
 */
export const revertPathInputOnLeave = (target: EventTarget | null): void => {
  if (target instanceof HTMLInputElement && target.hasAttribute(REVERT_ON_LEAVE_ATTR)) {
    target.value = target.defaultValue;
  }
};
