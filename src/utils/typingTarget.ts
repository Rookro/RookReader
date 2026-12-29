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
 * Whether an event target is a text field. Unlike `isTextEntryTarget` in `src/input/guards.ts`,
 * a slider or a checkbox does not count.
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
