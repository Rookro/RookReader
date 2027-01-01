import { afterEach, describe, expect, it, vi } from "vitest";
import type { RootState } from "../../../store/store";
import type { ShortcutSettings } from "../../../types/AppSettings";
import { selectBookshelfBindings } from "../../Shortcuts/selectors";
import {
  type BookshelfKeyContext,
  dispatchBookshelfButton,
  dispatchBookshelfKey,
} from "./dispatch";

const runs = (): BookshelfKeyContext["run"] => ({
  toggleReaderBookshelf: vi.fn(),
  toggleFullscreen: vi.fn(),
  nextArea: vi.fn(),
  previousArea: vi.fn(),
  focusSearch: vi.fn(),
  returnToGrid: vi.fn(),
  goToReadingBook: vi.fn(),
  openSettings: vi.fn(),
});

/** The bookshelf's table under these overrides (the defaults for a scope left out). */
const tableOf = (shortcuts: Partial<ShortcutSettings> = {}) =>
  selectBookshelfBindings({
    settings: {
      shortcuts: {
        reader: {},
        sidePane: {},
        bookshelf: {},
        global: {},
        settingsWindow: {},
        ...shortcuts,
      },
    },
  } as unknown as RootState);

const context = (overrides: Partial<BookshelfKeyContext> = {}): BookshelfKeyContext => ({
  bindings: tableOf(),
  isInGrid: () => false,
  isKeyboardFocused: () => false,
  run: runs(),
  ...overrides,
});

/** A keydown as if dispatched on `target`. */
const keyAt = (target: EventTarget, key: string, init: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent("keydown", { key, cancelable: true, ...init });
  Object.defineProperty(event, "target", { value: target });
  return event;
};

const append = <T extends HTMLElement>(element: T): T => {
  document.body.appendChild(element);
  return element;
};
const button = () => append(document.createElement("button"));
const searchBox = () => {
  const element = document.createElement("input");
  element.type = "search";
  return append(element);
};

afterEach(() => {
  document.body.innerHTML = "";
});

describe("dispatchBookshelfKey", () => {
  it("L shows the reader", () => {
    const ctx = context();
    const event = keyAt(button(), "l");
    expect(dispatchBookshelfKey(event, ctx)).toBe(true);
    expect(ctx.run.toggleReaderBookshelf).toHaveBeenCalledOnce();
    expect(event.defaultPrevented).toBe(true);
  });

  it("Shift+L shows the reader", () => {
    const ctx = context();
    expect(dispatchBookshelfKey(keyAt(button(), "L", { shiftKey: true }), ctx)).toBe(true);
    expect(ctx.run.toggleReaderBookshelf).toHaveBeenCalledOnce();
  });

  it("Ctrl+L does nothing", () => {
    const ctx = context();
    expect(dispatchBookshelfKey(keyAt(button(), "l", { ctrlKey: true }), ctx)).toBe(false);
    expect(ctx.run.toggleReaderBookshelf).not.toHaveBeenCalled();
  });

  it("L in the search box is typed, not handled", () => {
    const ctx = context();
    const event = keyAt(searchBox(), "l");
    expect(dispatchBookshelfKey(event, ctx)).toBe(false);
    expect(event.defaultPrevented).toBe(false);
    expect(ctx.run.toggleReaderBookshelf).not.toHaveBeenCalled();
  });

  it("Backspace in the search box is not handled", () => {
    const event = keyAt(searchBox(), "Backspace");
    expect(dispatchBookshelfKey(event, context())).toBe(false);
    expect(event.defaultPrevented).toBe(false);
  });

  it("F6 works from the search box", () => {
    const ctx = context();
    expect(dispatchBookshelfKey(keyAt(searchBox(), "F6"), ctx)).toBe(true);
    expect(ctx.run.nextArea).toHaveBeenCalledOnce();
    expect(dispatchBookshelfKey(keyAt(searchBox(), "F6", { shiftKey: true }), ctx)).toBe(true);
    expect(ctx.run.previousArea).toHaveBeenCalledOnce();
  });

  it("Ctrl+F works from the search box", () => {
    const ctx = context();
    const event = keyAt(searchBox(), "f", { ctrlKey: true });
    expect(dispatchBookshelfKey(event, ctx)).toBe(true);
    expect(ctx.run.focusSearch).toHaveBeenCalledOnce();
    expect(event.defaultPrevented).toBe(true);
  });

  it("Esc in the grid is left to the grid", () => {
    const grid = button();
    const ctx = context({ isInGrid: (target) => target === grid });
    const event = keyAt(grid, "Escape");
    expect(dispatchBookshelfKey(event, ctx)).toBe(false);
    expect(event.defaultPrevented).toBe(false);
    expect(ctx.run.returnToGrid).not.toHaveBeenCalled();
  });

  it("Esc on a left-pane button returns to the grid", () => {
    const ctx = context();
    expect(dispatchBookshelfKey(keyAt(button(), "Escape"), ctx)).toBe(true);
    expect(ctx.run.returnToGrid).toHaveBeenCalledOnce();
  });

  it("nothing acts while a dialog is open", () => {
    const dialog = append(document.createElement("div"));
    dialog.setAttribute("role", "dialog");
    const ctx = context();
    expect(dispatchBookshelfKey(keyAt(button(), "l"), ctx)).toBe(false);
    expect(ctx.run.toggleReaderBookshelf).not.toHaveBeenCalled();
  });

  it("nothing acts during IME composition", () => {
    const ctx = context();
    expect(dispatchBookshelfKey(keyAt(button(), "l", { isComposing: true }), ctx)).toBe(false);
    expect(dispatchBookshelfKey(keyAt(button(), "F6", { keyCode: 229 }), ctx)).toBe(false);
    expect(ctx.run.toggleReaderBookshelf).not.toHaveBeenCalled();
    expect(ctx.run.nextArea).not.toHaveBeenCalled();
  });

  it("a repeated L is consumed without switching again", () => {
    const ctx = context();
    const event = keyAt(button(), "l", { repeat: true });
    expect(dispatchBookshelfKey(event, ctx)).toBe(true);
    expect(event.defaultPrevented).toBe(true);
    expect(ctx.run.toggleReaderBookshelf).not.toHaveBeenCalled();
  });

  it("R and Shift+R go to the reading book once per press", () => {
    const ctx = context();
    expect(dispatchBookshelfKey(keyAt(button(), "r"), ctx)).toBe(true);
    expect(dispatchBookshelfKey(keyAt(button(), "R", { shiftKey: true }), ctx)).toBe(true);
    expect(dispatchBookshelfKey(keyAt(button(), "r", { repeat: true }), ctx)).toBe(true);
    expect(ctx.run.goToReadingBook).toHaveBeenCalledTimes(2);
  });

  it("Ctrl+R and R in the search box do not go to the reading book", () => {
    const ctx = context();
    expect(dispatchBookshelfKey(keyAt(button(), "r", { ctrlKey: true }), ctx)).toBe(false);
    const typed = keyAt(searchBox(), "r");
    expect(dispatchBookshelfKey(typed, ctx)).toBe(false);
    expect(typed.defaultPrevented).toBe(false);
    expect(ctx.run.goToReadingBook).not.toHaveBeenCalled();
  });

  it("an F6 the grid already prevented is ignored", () => {
    const ctx = context();
    const event = keyAt(button(), "F6");
    event.preventDefault();
    expect(dispatchBookshelfKey(event, ctx)).toBe(false);
    expect(ctx.run.nextArea).not.toHaveBeenCalled();
  });

  it("Ctrl+, opens settings from the grid", () => {
    const grid = button();
    const ctx = context({ isInGrid: (target) => target === grid });
    const event = keyAt(grid, ",", { ctrlKey: true });
    expect(dispatchBookshelfKey(event, ctx)).toBe(true);
    expect(event.defaultPrevented).toBe(true);
    expect(ctx.run.openSettings).toHaveBeenCalledOnce();
  });

  it("Ctrl+, opens settings from the search box", () => {
    const ctx = context();
    const event = keyAt(searchBox(), ",", { ctrlKey: true });
    expect(dispatchBookshelfKey(event, ctx)).toBe(true);
    expect(event.defaultPrevented).toBe(true);
    expect(ctx.run.openSettings).toHaveBeenCalledOnce();
  });

  it("Ctrl+, does nothing while a dialog is open", () => {
    const dialog = append(document.createElement("div"));
    dialog.setAttribute("role", "dialog");
    const ctx = context();
    const event = keyAt(button(), ",", { ctrlKey: true });
    expect(dispatchBookshelfKey(event, ctx)).toBe(false);
    expect(event.defaultPrevented).toBe(false);
    expect(ctx.run.openSettings).not.toHaveBeenCalled();
  });

  it("a rebound global key acts in the bookshelf, and the default no longer does", () => {
    const ctx = context({ bindings: tableOf({ global: { toggleReaderBookshelf: ["K"] } }) });
    expect(dispatchBookshelfKey(keyAt(button(), "k"), ctx)).toBe(true);
    expect(ctx.run.toggleReaderBookshelf).toHaveBeenCalledWith({ byKeyboard: true });
    expect(dispatchBookshelfKey(keyAt(button(), "l"), ctx)).toBe(false);
    expect(ctx.run.toggleReaderBookshelf).toHaveBeenCalledOnce();
  });

  it("a rebound bookshelf key acts", () => {
    const ctx = context({ bindings: tableOf({ bookshelf: { goToReadingBook: ["G"] } }) });
    expect(dispatchBookshelfKey(keyAt(button(), "g"), ctx)).toBe(true);
    expect(dispatchBookshelfKey(keyAt(button(), "r"), ctx)).toBe(false);
    expect(ctx.run.goToReadingBook).toHaveBeenCalledOnce();
  });

  it("the Shift fallback still works for L and R", () => {
    const ctx = context();
    expect(dispatchBookshelfKey(keyAt(button(), "L", { shiftKey: true }), ctx)).toBe(true);
    expect(dispatchBookshelfKey(keyAt(button(), "R", { shiftKey: true }), ctx)).toBe(true);
    expect(ctx.run.toggleReaderBookshelf).toHaveBeenCalledOnce();
    expect(ctx.run.goToReadingBook).toHaveBeenCalledOnce();
  });

  it("the fixed Escape wins over a global Escape binding", () => {
    const ctx = context({ bindings: tableOf({ global: { openSettings: ["Escape"] } }) });
    expect(dispatchBookshelfKey(keyAt(button(), "Escape"), ctx)).toBe(true);
    expect(ctx.run.returnToGrid).toHaveBeenCalledOnce();
    expect(ctx.run.openSettings).not.toHaveBeenCalled();
  });

  it("F6, Shift+F6 and Ctrl+F still act from the search box", () => {
    const ctx = context();
    expect(dispatchBookshelfKey(keyAt(searchBox(), "F6"), ctx)).toBe(true);
    expect(dispatchBookshelfKey(keyAt(searchBox(), "F6", { shiftKey: true }), ctx)).toBe(true);
    expect(dispatchBookshelfKey(keyAt(searchBox(), "f", { ctrlKey: true }), ctx)).toBe(true);
    expect(ctx.run.nextArea).toHaveBeenCalledOnce();
    expect(ctx.run.previousArea).toHaveBeenCalledOnce();
    expect(ctx.run.focusSearch).toHaveBeenCalledOnce();
  });

  it("F11 turns full screen on or off, from the search box too", () => {
    const ctx = context();
    expect(dispatchBookshelfKey(keyAt(button(), "F11"), ctx)).toBe(true);
    expect(dispatchBookshelfKey(keyAt(searchBox(), "F11"), ctx)).toBe(true);
    expect(ctx.run.toggleFullscreen).toHaveBeenCalledTimes(2);
  });

  it("openSettings on a plain key does not act from the search box, on Ctrl+O it does", () => {
    const plain = context({ bindings: tableOf({ global: { openSettings: ["O"] } }) });
    const typed = keyAt(searchBox(), "o");
    expect(dispatchBookshelfKey(typed, plain)).toBe(false);
    expect(typed.defaultPrevented).toBe(false);
    const chord = context({ bindings: tableOf({ global: { openSettings: ["Ctrl+O"] } }) });
    expect(dispatchBookshelfKey(keyAt(searchBox(), "o", { ctrlKey: true }), chord)).toBe(true);
  });

  it("toggleReaderBookshelf and goToReadingBook on a Ctrl combo do not act from the search box", () => {
    const ctx = context({
      bindings: tableOf({
        global: { toggleReaderBookshelf: ["Ctrl+L"] },
        bookshelf: { goToReadingBook: ["Ctrl+R"] },
      }),
    });
    expect(dispatchBookshelfKey(keyAt(searchBox(), "l", { ctrlKey: true }), ctx)).toBe(false);
    expect(dispatchBookshelfKey(keyAt(searchBox(), "r", { ctrlKey: true }), ctx)).toBe(false);
    expect(ctx.run.toggleReaderBookshelf).not.toHaveBeenCalled();
    expect(ctx.run.goToReadingBook).not.toHaveBeenCalled();
  });

  it("Space and Enter on a keyboard-focused toolbar button are left to it", () => {
    const target = button();
    const bindings = tableOf({ global: { openSettings: ["Enter"] } });
    const focused = context({ bindings, isKeyboardFocused: (t) => t === target });
    const event = keyAt(target, "Enter");
    expect(dispatchBookshelfKey(event, focused)).toBe(false);
    expect(event.defaultPrevented).toBe(false);
    expect(focused.run.openSettings).not.toHaveBeenCalled();

    const clicked = context({ bindings });
    expect(dispatchBookshelfKey(keyAt(target, "Enter"), clicked)).toBe(true);
    expect(clicked.run.openSettings).toHaveBeenCalledOnce();
  });

  it("Shift+Enter and Shift+Space on a keyboard-focused button still act", () => {
    const target = button();
    const bindings = tableOf({
      global: { openSettings: ["Shift+Enter"] },
      bookshelf: { goToReadingBook: ["Shift+Space"] },
    });
    const focused = context({ bindings, isKeyboardFocused: (t) => t === target });
    const enter = keyAt(target, "Enter", { shiftKey: true });
    expect(dispatchBookshelfKey(enter, focused)).toBe(true);
    expect(enter.defaultPrevented).toBe(true);
    expect(focused.run.openSettings).toHaveBeenCalledOnce();
    expect(dispatchBookshelfKey(keyAt(target, " ", { shiftKey: true }), focused)).toBe(true);
    expect(focused.run.goToReadingBook).toHaveBeenCalledOnce();
  });

  it("Space on a keyboard-focused button is left to it when bound", () => {
    const target = button();
    const bindings = tableOf({ bookshelf: { goToReadingBook: ["Space"] } });
    const focused = context({ bindings, isKeyboardFocused: (t) => t === target });
    expect(dispatchBookshelfKey(keyAt(target, " "), focused)).toBe(false);
    expect(focused.run.goToReadingBook).not.toHaveBeenCalled();

    const clicked = context({ bindings });
    expect(dispatchBookshelfKey(keyAt(target, " "), clicked)).toBe(true);
    expect(clicked.run.goToReadingBook).toHaveBeenCalledOnce();
  });

  it("leaves Space and Enter to a keyboard-focused combobox, and Enter only to a link", () => {
    const bindings = tableOf({
      bookshelf: { goToReadingBook: ["Space"] },
      global: { openSettings: ["Enter"] },
    });

    const combobox = append(document.createElement("div"));
    combobox.setAttribute("role", "combobox");
    const focusedCombobox = context({ bindings, isKeyboardFocused: (t) => t === combobox });
    expect(dispatchBookshelfKey(keyAt(combobox, " "), focusedCombobox)).toBe(false);
    expect(dispatchBookshelfKey(keyAt(combobox, "Enter"), focusedCombobox)).toBe(false);
    expect(focusedCombobox.run.goToReadingBook).not.toHaveBeenCalled();
    expect(focusedCombobox.run.openSettings).not.toHaveBeenCalled();

    const link = append(document.createElement("a"));
    link.href = "https://example.com";
    const focusedLink = context({ bindings, isKeyboardFocused: (t) => t === link });
    expect(dispatchBookshelfKey(keyAt(link, "Enter"), focusedLink)).toBe(false);
    expect(focusedLink.run.openSettings).not.toHaveBeenCalled();
    expect(dispatchBookshelfKey(keyAt(link, " "), focusedLink)).toBe(true);
    expect(focusedLink.run.goToReadingBook).toHaveBeenCalledOnce();
  });
});

describe("dispatchBookshelfButton", () => {
  const press = (button: number, init: MouseEventInit = {}) =>
    new MouseEvent("mousedown", { button, cancelable: true, ...init });

  it("runs a bound mouse button with byKeyboard false", () => {
    const ctx = context({
      bindings: tableOf({ global: { toggleReaderBookshelf: ["MouseBack"] } }),
    });
    const event = press(3);
    expect(dispatchBookshelfButton(event, ctx)).toBe(true);
    expect(event.defaultPrevented).toBe(true);
    expect(ctx.run.toggleReaderBookshelf).toHaveBeenCalledWith({ byKeyboard: false });
  });

  it("ignores an unbound button, the primary button and an open modal", () => {
    const ctx = context({
      bindings: tableOf({ global: { toggleReaderBookshelf: ["MouseBack"] } }),
    });
    expect(dispatchBookshelfButton(press(4), ctx)).toBe(false);
    expect(dispatchBookshelfButton(press(0), ctx)).toBe(false);
    const dialog = append(document.createElement("div"));
    dialog.setAttribute("role", "dialog");
    expect(dispatchBookshelfButton(press(3), ctx)).toBe(false);
    expect(ctx.run.toggleReaderBookshelf).not.toHaveBeenCalled();
  });
});
