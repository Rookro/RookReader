import type { Binding } from "../../BookReader/input/bindings";

/** An action the bookshelf performs on a key pressed anywhere in it. */
export type BookshelfAction =
  | "showReader"
  | "nextArea"
  | "previousArea"
  | "focusSearch"
  | "returnToGrid"
  | "goToReadingBook"
  | "openSettings";

/** The bookshelf's window-level bindings, active while the bookshelf is shown. */
export const BOOKSHELF_BINDINGS: readonly Binding<BookshelfAction>[] = [
  { combo: "L", action: "showReader" },
  { combo: "F6", action: "nextArea" },
  { combo: "Shift+F6", action: "previousArea" },
  { combo: "Ctrl+F", action: "focusSearch" },
  { combo: "Escape", action: "returnToGrid" },
  { combo: "R", action: "goToReadingBook" },
  { combo: "Ctrl+,", action: "openSettings" },
];

/** An action the book grid performs on a key pressed while it has focus. */
export type GridAction =
  | "left"
  | "right"
  | "up"
  | "down"
  | "first"
  | "last"
  | "pageUp"
  | "pageDown"
  | "open"
  | "toggle"
  | "range"
  | "escape"
  | "leaveSeries"
  | "selectLeft"
  | "selectRight"
  | "selectUp"
  | "selectDown"
  | "selectFirst"
  | "selectLast"
  | "selectPageUp"
  | "selectPageDown"
  | "selectAll"
  | "delete"
  | "menu";

/** The book grid's bindings; matched exactly (no Shift fallback). */
export const GRID_BINDINGS: readonly Binding<GridAction>[] = [
  { combo: "ArrowLeft", action: "left" },
  { combo: "ArrowRight", action: "right" },
  { combo: "ArrowUp", action: "up" },
  { combo: "ArrowDown", action: "down" },
  { combo: "Home", action: "first" },
  { combo: "End", action: "last" },
  { combo: "PageUp", action: "pageUp" },
  { combo: "PageDown", action: "pageDown" },
  { combo: "Enter", action: "open" },
  { combo: "Space", action: "toggle" },
  { combo: "Ctrl+Space", action: "toggle" },
  { combo: "Ctrl+Enter", action: "toggle" },
  { combo: "Shift+Enter", action: "range" },
  { combo: "Shift+Space", action: "range" },
  { combo: "Escape", action: "escape" },
  { combo: "Backspace", action: "leaveSeries" },
  { combo: "Alt+ArrowLeft", action: "leaveSeries" },
  { combo: "Alt+ArrowUp", action: "leaveSeries" },
  { combo: "Shift+ArrowLeft", action: "selectLeft" },
  { combo: "Shift+ArrowRight", action: "selectRight" },
  { combo: "Shift+ArrowUp", action: "selectUp" },
  { combo: "Shift+ArrowDown", action: "selectDown" },
  { combo: "Shift+Home", action: "selectFirst" },
  { combo: "Shift+End", action: "selectLast" },
  { combo: "Shift+PageUp", action: "selectPageUp" },
  { combo: "Shift+PageDown", action: "selectPageDown" },
  { combo: "Ctrl+A", action: "selectAll" },
  { combo: "Delete", action: "delete" },
  { combo: "ContextMenu", action: "menu" },
  { combo: "Shift+F10", action: "menu" },
];

/** Actions that act again while their key is held. */
export const REPEATABLE_GRID_ACTIONS: ReadonlySet<GridAction> = new Set<GridAction>([
  "left",
  "right",
  "up",
  "down",
  "first",
  "last",
  "pageUp",
  "pageDown",
  "selectLeft",
  "selectRight",
  "selectUp",
  "selectDown",
  "selectFirst",
  "selectLast",
  "selectPageUp",
  "selectPageDown",
]);
