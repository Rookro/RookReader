import { findAction } from "../../BookReader/input/bindings";
import { comboOf } from "../../BookReader/input/combo";
import { isComposing, isModalOpen } from "../../BookReader/input/guards";
import { BOOKSHELF_BINDINGS, type BookshelfAction } from "./bindings";
import { isTypingTarget } from "./guards";

/** What the bookshelf's key dispatcher needs when a key arrives. */
export interface BookshelfKeyContext {
  /** Whether the target is inside the grid (its own handler owns Esc there). */
  isInGrid: (target: EventTarget | null) => boolean;
  /** The action for each binding. */
  run: Record<BookshelfAction, () => void>;
}

// Keys that act from a text field too.
const FROM_TEXT_FIELDS: ReadonlySet<BookshelfAction> = new Set<BookshelfAction>([
  "nextArea",
  "previousArea",
  "focusSearch",
  "openSettings",
]);

/**
 * Runs the bookshelf's window-level binding for a key. Nothing acts while a modal is open, during
 * IME composition, or when a component already handled the key; only `F6`, `Shift+F6`, `Ctrl+F`
 * and `Ctrl+,` act from a text field. A handled key gets `preventDefault()`, and a held one acts
 * once.
 *
 * @param event - The keydown.
 * @param ctx - The bookshelf's state and actions.
 * @returns Whether the key was handled.
 */
export const dispatchBookshelfKey = (event: KeyboardEvent, ctx: BookshelfKeyContext): boolean => {
  if (event.defaultPrevented || isModalOpen(document) || isComposing(event)) {
    return false;
  }
  const combo = comboOf(event);
  if (!combo) {
    return false;
  }
  const action = findAction(combo, BOOKSHELF_BINDINGS);
  if (!action) {
    return false;
  }
  if (isTypingTarget(event.target) && !FROM_TEXT_FIELDS.has(action)) {
    return false;
  }
  if (action === "returnToGrid" && ctx.isInGrid(event.target)) {
    return false;
  }
  event.preventDefault();
  if (!event.repeat) {
    ctx.run[action]();
  }
  return true;
};
