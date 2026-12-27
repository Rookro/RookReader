import { isTypingTarget } from "./typingTarget";

/**
 * Keeps the browser's own context menu from opening, except in a text field, where it is the
 * menu to cut, copy and paste. A text field needs nothing of its own for that, wherever it is.
 *
 * @param doc - The document to watch.
 */
export const suppressNativeContextMenu = (doc: Document): void => {
  // Capture phase: a part with its own context menu around the field must not see the event, or it
  // would open that menu instead.
  doc.addEventListener(
    "contextmenu",
    (event) => {
      if (isTypingTarget(event.target)) {
        event.stopPropagation();
      }
    },
    true,
  );
  // Bubble phase: the reader's right-click actions ignore an event that is already prevented.
  doc.addEventListener("contextmenu", (event) => event.preventDefault());
};
