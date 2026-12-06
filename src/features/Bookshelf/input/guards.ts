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

/**
 * Whether a key press is typed into a text field. Unlike the reader's `isTextEntryTarget`, a slider
 * or a checkbox does not count, so the bookshelf's keys still work there.
 *
 * @param target - The event target.
 * @returns `true` for text-like inputs, text areas and content-editable elements.
 */
export const isTypingTarget = (target: EventTarget | null): boolean => {
  const element = target as HTMLElement | null;
  if (element?.tagName === "INPUT") {
    return !NON_TEXT_INPUT_TYPES.has((element as HTMLInputElement).type);
  }
  return element?.tagName === "TEXTAREA" || element?.isContentEditable === true;
};
