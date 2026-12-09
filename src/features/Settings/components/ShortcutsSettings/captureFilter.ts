import type { ShortcutScope } from "../../../../types/AppSettings";
import {
  comboToNotation,
  keyValueOf,
  mouseButtonName,
  normalizeKey,
  parseCombo,
} from "../../../BookReader/input/combo";
import { isComposing } from "../../../BookReader/input/guards";
import { GRID_BINDINGS } from "../../../Bookshelf/input/bindings";
import { CLICK_SCOPES, MOUSE_SCOPES } from "../../../Shortcuts/shortcuts";

/** What the capture dialog does with an input: record it, refuse it with a note, or ignore it (null). */
export type CaptureResult =
  | { notation: string }
  | { refused: "mouse-scope" | "click-scope" }
  | null;

const CLICK_NAMES: ReadonlyMap<number, string> = new Map([
  [0, "MouseLeft"],
  [2, "MouseRight"],
]);

const modifiersOf = (e: KeyboardEvent | MouseEvent) => ({
  ctrl: e.ctrlKey,
  alt: e.altKey,
  shift: e.shiftKey,
  meta: e.metaKey,
});

/**
 * The input a keydown or mousedown on the capture region records.
 *
 * @param event - The keydown or mousedown event.
 * @param scope - The scope of the command being bound.
 * @returns The input's notation, a click's without a zone; `{ refused: "mouse-scope" }` for a
 * mouse button in a scope without mouse buttons; `{ refused: "click-scope" }` for a right click
 * in a scope without clicks; null for an input that is never recorded (IME, AltGr, key repeat,
 * non-bindable keys, a left click in a scope without clicks, and bare `Tab`, `Shift+Tab` and
 * `Esc`).
 */
export const captureInput = (
  event: KeyboardEvent | MouseEvent,
  scope: ShortcutScope,
): CaptureResult => {
  // `instanceof` is avoided as in `comboOf`.
  if (!("key" in event)) {
    const click = CLICK_NAMES.get(event.button);
    if (click) {
      if (!CLICK_SCOPES.has(scope)) {
        // A left click there only focuses the region.
        return event.button === 2 ? { refused: "click-scope" } : null;
      }
      return { notation: comboToNotation({ key: click, ...modifiersOf(event) }) };
    }
    const button = mouseButtonName(event.button);
    if (!button) {
      return null;
    }
    if (!MOUSE_SCOPES.has(scope)) {
      return { refused: "mouse-scope" };
    }
    return { notation: comboToNotation({ key: button, ...modifiersOf(event) }) };
  }
  if (isComposing(event) || event.repeat || event.getModifierState("AltGraph")) {
    return null;
  }
  const combo = { key: normalizeKey(keyValueOf(event)), ...modifiersOf(event) };
  if (
    !combo.ctrl &&
    !combo.alt &&
    !combo.meta &&
    (combo.key === "Tab" || (combo.key === "Escape" && !combo.shift))
  ) {
    return null;
  }
  const notation = comboToNotation(combo);
  return parseCombo(notation) ? { notation } : null;
};

const LIST_KEYS = [
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Home",
  "End",
  "PageUp",
  "PageDown",
  "Enter",
  "Space",
  "ContextMenu",
];

// `useListKeyboardNavigation` handles its keys bare or with Shift alone.
const LIST_COMBOS = [...LIST_KEYS, ...LIST_KEYS.map((key) => `Shift+${key}`), "Shift+F10"];

const BOOKSHELF_COMBOS = [
  ...GRID_BINDINGS.map((binding) => binding.combo),
  "Shift+ContextMenu",
  "Escape",
];

const OWNED_BY_LISTS: Readonly<Record<ShortcutScope, ReadonlySet<string>>> = {
  reader: new Set(),
  sidePane: new Set(LIST_COMBOS),
  bookshelf: new Set(BOOKSHELF_COMBOS),
  global: new Set([...LIST_COMBOS, ...BOOKSHELF_COMBOS]),
  settingsWindow: new Set(["ArrowUp", "ArrowDown", "Home", "End", "Space", "Enter"]),
};

/**
 * Whether a focused list, the book grid or a tab list in the scope keeps its own action for an
 * input, so a binding of it does not act there.
 *
 * @param scope - The scope of the command being bound.
 * @param notation - The input, in canonical notation.
 * @returns True when the capture dialog should warn.
 */
export const listKeyWarning = (scope: ShortcutScope, notation: string): boolean =>
  OWNED_BY_LISTS[scope].has(notation);
