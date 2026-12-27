import { isTypingTarget } from "../../../utils/typingTarget";
import { type Binding, findAction } from "../../BookReader/input/bindings";
import { comboOf } from "../../BookReader/input/combo";
import type { ActionSource } from "../../BookReader/input/dispatch";
import {
  cannotTypeText,
  isBare,
  isComposing,
  isKeyActivatedTarget,
  isModalOpen,
} from "../../BookReader/input/guards";
import type { BookshelfAction } from "./bindings";

/** What the bookshelf's input dispatcher needs when a key or mouse button arrives. */
export interface BookshelfKeyContext {
  /** The bookshelf's bindings: the fixed `Escape` row first, then the shared and bookshelf ones. */
  bindings: readonly Binding<BookshelfAction>[];
  /** Whether the target is inside the grid (its own handler owns Esc there). */
  isInGrid: (target: EventTarget | null) => boolean;
  /** Whether the target received its current focus from the keyboard. */
  isKeyboardFocused: (target: EventTarget | null) => boolean;
  /** The action for each binding. */
  run: Record<BookshelfAction, (source: ActionSource) => void>;
}

// Actions that act from a text field too, on a combo that cannot type.
const FROM_TEXT_FIELDS: ReadonlySet<BookshelfAction> = new Set<BookshelfAction>([
  "nextArea",
  "previousArea",
  "focusSearch",
  "openSettings",
]);

/**
 * Runs the bookshelf's window-level binding for a key. Nothing acts while a modal is open, during
 * IME composition, or when a component already handled the key. Bare `Space` and `Enter` on a
 * button or combobox reached with the keyboard, and bare `Enter` on a keyboard-focused link, are
 * left to the control. From a text field only a combo that
 * cannot type acts, and only for the navigation, search and settings actions. A handled key gets
 * `preventDefault()`, and a held one acts once.
 *
 * @param event - The keydown.
 * @param ctx - The bookshelf's bindings, state and actions.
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
  if (
    isBare(combo) &&
    isKeyActivatedTarget(event.target, combo.key) &&
    ctx.isKeyboardFocused(event.target)
  ) {
    return false;
  }
  const action = findAction(combo, ctx.bindings);
  if (!action) {
    return false;
  }
  if (
    isTypingTarget(event.target) &&
    !(FROM_TEXT_FIELDS.has(action) && cannotTypeText(combo, event))
  ) {
    return false;
  }
  if (action === "returnToGrid" && ctx.isInGrid(event.target)) {
    return false;
  }
  event.preventDefault();
  if (!event.repeat) {
    ctx.run[action]({ byKeyboard: true });
  }
  return true;
};

/**
 * Runs the bookshelf's binding for a mouse button (middle, back or forward), pressed on
 * `mousedown`. Nothing acts while a modal is open or when a component already handled the press.
 * A handled press gets `preventDefault()`.
 *
 * @param event - The mousedown.
 * @param ctx - The bookshelf's bindings, state and actions.
 * @returns Whether the press was handled.
 */
export const dispatchBookshelfButton = (event: MouseEvent, ctx: BookshelfKeyContext): boolean => {
  if (event.defaultPrevented || isModalOpen(document)) {
    return false;
  }
  const combo = comboOf(event);
  if (!combo) {
    return false;
  }
  const action = findAction(combo, ctx.bindings);
  if (!action) {
    return false;
  }
  event.preventDefault();
  ctx.run[action]({ byKeyboard: false });
  return true;
};
