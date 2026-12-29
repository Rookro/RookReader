import { afterEach, describe, expect, it, vi } from "vitest";
import { BY_SIDE_READER_SHORTCUTS } from "../../../test/factories";
import { createBasePreloadedState } from "../../../test/utils";
import type { ShortcutSettings } from "../../../types/AppSettings";
import { selectReaderBindings, selectSidePaneBindings } from "../../Shortcuts/selectors";
import type { FileNavigatorCommand } from "../../Shortcuts/shortcuts";
import type { PageMove } from "../hooks/usePageNavigation";
import {
  type CommonActions,
  clickPosition,
  type DispatchContext,
  dispatchReaderInput,
} from "./dispatch";
import { REVERT_ON_LEAVE_ATTR } from "./revertOnLeave";
import type { PointerPosition, ReaderActions } from "./types";

const key = (k: string, init: KeyboardEventInit = {}) =>
  ({
    kind: "key",
    event: new KeyboardEvent("keydown", { key: k, cancelable: true, ...init }),
  }) as const;

const button = (b: number, inReadingArea = true, init: MouseEventInit = {}) =>
  ({
    kind: "button",
    event: new MouseEvent("mousedown", { button: b, cancelable: true, ...init }),
    inReadingArea,
  }) as const;

const click = (b: "left" | "right", clientX: number, init: MouseEventInit = {}) =>
  ({
    kind: "click",
    button: b,
    event: new MouseEvent(b === "left" ? "click" : "contextmenu", { cancelable: true, ...init }),
    at: { clientX, clientY: 0 },
  }) as const;

const KEYBOARD = { byKeyboard: true };
const POINTER = { byKeyboard: false };

const commonActions = (): CommonActions => ({
  toggleSpread: vi.fn(),
  shiftSpread: vi.fn(),
  toggleDirection: vi.fn(),
  toggleBookmark: vi.fn(),
  toggleSidePane: vi.fn(),
  historyBack: vi.fn(),
  historyForward: vi.fn(),
  nextBook: vi.fn(),
  previousBook: vi.fn(),
  toggleReaderBookshelf: vi.fn(),
  toggleFullscreen: vi.fn(),
  openSettings: vi.fn(),
  returnToReader: vi.fn(),
  nextSidePanel: vi.fn(),
  previousSidePanel: vi.fn(),
  enterPane: vi.fn(),
});

/** The reader's and the side pane's tables for the given stored overrides. */
const tables = (
  stored: Partial<ShortcutSettings> = {},
): Pick<DispatchContext, "readerBindings" | "sidePaneBindings"> => {
  const state = createBasePreloadedState();
  state.settings.shortcuts = { ...state.settings.shortcuts, ...stored };
  return {
    readerBindings: selectReaderBindings(state),
    sidePaneBindings: selectSidePaneBindings(state),
  };
};

const sidePane = (
  overrides: Partial<DispatchContext["sidePane"]> = {},
): DispatchContext["sidePane"] => ({
  isHidden: false,
  isOverlayOpen: false,
  isKeyboardInPane: () => false,
  recoverFocus: vi.fn(),
  hasPanelCommand: () => false,
  runPanelCommand: vi.fn(),
  ...overrides,
});

const ctx: DispatchContext = {
  isReaderActive: true,
  isFullscreen: false,
  direction: "ltr",
  readingArea: () => ({ left: 0, width: 100 }),
  ...tables(),
  reader: null,
  common: commonActions(),
  sidePane: sidePane(),
  isKeyboardFocused: () => false,
};

const reader = () => ({
  nextPage: vi.fn<PageMove>(() => true),
  previousPage: vi.fn<PageMove>(() => true),
  firstPage: vi.fn<() => void>(),
  lastPage: vi.fn<() => void>(),
  toggleLoupe: vi.fn<(at?: PointerPosition) => void>(),
});

afterEach(() => {
  document.body.innerHTML = "";
});

/** Appends an element inside a side-pane container in the body. */
const paneElement = (tagName = "button") => {
  const pane = document.createElement("div");
  pane.setAttribute("data-side-pane", "");
  const element = document.createElement(tagName);
  pane.appendChild(element);
  document.body.appendChild(pane);
  return element;
};

/** Sets an input event's target, as if it had been dispatched there. */
const at = <T extends { event: Event }>(target: EventTarget, input: T): T => {
  Object.defineProperty(input.event, "target", { value: target });
  return input;
};

describe("dispatchReaderInput: L", () => {
  it("switches to the bookshelf with L, once per press", () => {
    const common = commonActions();
    const input = key("l");
    expect(dispatchReaderInput(input, { ...ctx, common })).toBe(true);
    expect(input.event.defaultPrevented).toBe(true);
    const repeat = key("l", { repeat: true });
    expect(dispatchReaderInput(repeat, { ...ctx, common })).toBe(true);
    expect(repeat.event.defaultPrevented).toBe(true);
    expect(common.toggleReaderBookshelf).toHaveBeenCalledOnce();
    expect(common.toggleReaderBookshelf).toHaveBeenCalledWith(KEYBOARD);
  });
});

describe("dispatchReaderInput: Ctrl+PageDown and Ctrl+PageUp", () => {
  it("opens the next and previous book while a book loads, once per press", () => {
    const common = commonActions();
    expect(dispatchReaderInput(key("PageDown", { ctrlKey: true }), { ...ctx, common })).toBe(true);
    expect(
      dispatchReaderInput(key("PageDown", { ctrlKey: true, repeat: true }), { ...ctx, common }),
    ).toBe(true);
    expect(dispatchReaderInput(key("PageUp", { ctrlKey: true }), { ...ctx, common })).toBe(true);

    expect(common.nextBook).toHaveBeenCalledOnce();
    expect(common.nextBook).toHaveBeenCalledWith(KEYBOARD);
    expect(common.previousBook).toHaveBeenCalledOnce();
  });
});

describe("dispatchReaderInput: Ctrl+,", () => {
  it("opens settings with Ctrl+, when the reader is active", () => {
    const common = commonActions();
    const input = key(",", { ctrlKey: true });
    expect(dispatchReaderInput(input, { ...ctx, common })).toBe(true);
    expect(input.event.defaultPrevented).toBe(true);
    expect(common.openSettings).toHaveBeenCalledOnce();
  });

  it("opens settings with Ctrl+, from a side-pane text field", () => {
    const common = commonActions();
    const input = at(paneElement("input"), key(",", { ctrlKey: true }));
    expect(dispatchReaderInput(input, { ...ctx, common })).toBe(true);
    expect(input.event.defaultPrevented).toBe(true);
    expect(common.openSettings).toHaveBeenCalledOnce();
  });

  it("opens settings with Ctrl+, from a text field outside the side pane while ignoring other keys", () => {
    const common = commonActions();
    const pathBox = document.createElement("input");
    document.body.appendChild(pathBox);

    const openInput = at(pathBox, key(",", { ctrlKey: true }));
    expect(dispatchReaderInput(openInput, { ...ctx, common })).toBe(true);
    expect(openInput.event.defaultPrevented).toBe(true);
    expect(common.openSettings).toHaveBeenCalledOnce();

    const otherInput = at(pathBox, key("s"));
    expect(dispatchReaderInput(otherInput, { ...ctx, common })).toBe(false);
    expect(otherInput.event.defaultPrevented).toBe(false);
    expect(common.toggleSpread).not.toHaveBeenCalled();
  });

  it("opens settings once when Ctrl+, is held", () => {
    const common = commonActions();
    expect(dispatchReaderInput(key(",", { ctrlKey: true }), { ...ctx, common })).toBe(true);
    const repeat = key(",", { ctrlKey: true, repeat: true });
    expect(dispatchReaderInput(repeat, { ...ctx, common })).toBe(true);
    expect(repeat.event.defaultPrevented).toBe(true);
    expect(common.openSettings).toHaveBeenCalledOnce();
  });
});

describe("dispatchReaderInput: page keys and clicks", () => {
  it("turns pages left/right by direction", () => {
    const ltr = reader();
    dispatchReaderInput(key("ArrowLeft"), { ...ctx, reader: ltr });
    expect(ltr.previousPage).toHaveBeenCalledTimes(1);
    dispatchReaderInput(key("ArrowRight"), { ...ctx, reader: ltr });
    expect(ltr.nextPage).toHaveBeenCalledTimes(1);

    const rtl = reader();
    dispatchReaderInput(key("ArrowLeft"), { ...ctx, direction: "rtl", reader: rtl });
    expect(rtl.nextPage).toHaveBeenCalledTimes(1);
    dispatchReaderInput(key("ArrowRight"), { ...ctx, direction: "rtl", reader: rtl });
    expect(rtl.previousPage).toHaveBeenCalledTimes(1);
  });

  it("calls a key's move with no argument", () => {
    const r = reader();
    dispatchReaderInput(key("ArrowRight"), { ...ctx, reader: r });
    expect(r.nextPage).toHaveBeenCalledWith();
  });

  it("prevents the default of a handled key", () => {
    const input = key("ArrowRight");
    expect(dispatchReaderInput(input, { ...ctx, reader: reader() })).toBe(true);
    expect(input.event.defaultPrevented).toBe(true);
  });

  it("repeats a held page key", () => {
    const r = reader();
    dispatchReaderInput(key("ArrowRight", { repeat: true }), { ...ctx, reader: r });
    expect(r.nextPage).toHaveBeenCalledTimes(1);
  });

  it("ignores Ctrl+ArrowLeft", () => {
    const r = reader();
    expect(dispatchReaderInput(key("ArrowLeft", { ctrlKey: true }), { ...ctx, reader: r })).toBe(
      false,
    );
    expect(r.previousPage).not.toHaveBeenCalled();
  });

  it("does nothing for other keys", () => {
    const r = reader();
    expect(dispatchReaderInput(key("Enter"), { ...ctx, reader: r })).toBe(false);
    expect(r.nextPage).not.toHaveBeenCalled();
    expect(r.previousPage).not.toHaveBeenCalled();
  });

  it.each([20, 80])(
    "turns forward on a left click at %i anywhere and back on a right click, with no argument",
    (clientX) => {
      const r = reader();
      expect(dispatchReaderInput(click("left", clientX), { ...ctx, reader: r })).toBe(true);
      expect(r.nextPage).toHaveBeenCalledWith();
      dispatchReaderInput(click("right", clientX), { ...ctx, reader: r });
      expect(r.previousPage).toHaveBeenCalledWith();
    },
  );

  it.each([
    { direction: "rtl", clientX: 20, move: "nextPage" },
    { direction: "rtl", clientX: 80, move: "previousPage" },
    { direction: "ltr", clientX: 20, move: "previousPage" },
    { direction: "ltr", clientX: 80, move: "nextPage" },
  ] as const)(
    "turns by side: a left click at $clientX in $direction calls $move with no argument",
    ({ direction, clientX, move }) => {
      const r = reader();
      expect(
        dispatchReaderInput(click("left", clientX), {
          ...ctx,
          ...tables({ reader: BY_SIDE_READER_SHORTCUTS }),
          direction,
          reader: r,
        }),
      ).toBe(true);
      expect(r[move]).toHaveBeenCalledTimes(1);
      expect(r[move]).toHaveBeenCalledWith();
      expect(r[move === "nextPage" ? "previousPage" : "nextPage"]).not.toHaveBeenCalled();
    },
  );

  it.each([20, 80])("goes back on a right click at %i by side", (clientX) => {
    const r = reader();
    dispatchReaderInput(click("right", clientX), {
      ...ctx,
      ...tables({ reader: BY_SIDE_READER_SHORTCUTS }),
      reader: r,
    });
    expect(r.previousPage).toHaveBeenCalledWith();
    expect(r.nextPage).not.toHaveBeenCalled();
  });

  it("ignores a left click by side when no reading area is registered", () => {
    const r = reader();
    expect(
      dispatchReaderInput(click("left", 20), {
        ...ctx,
        ...tables({ reader: BY_SIDE_READER_SHORTCUTS }),
        readingArea: () => null,
        reader: r,
      }),
    ).toBe(false);
    expect(r.nextPage).not.toHaveBeenCalled();
    expect(r.previousPage).not.toHaveBeenCalled();
  });

  it("ignores input while the reader view is not active", () => {
    const r = reader();
    expect(
      dispatchReaderInput(key("ArrowLeft"), { ...ctx, isReaderActive: false, reader: r }),
    ).toBe(false);
    expect(r.previousPage).not.toHaveBeenCalled();
  });

  it("ignores a click while the reader view is not active", () => {
    const r = reader();
    expect(
      dispatchReaderInput(click("left", 20), { ...ctx, isReaderActive: false, reader: r }),
    ).toBe(false);
    expect(r.nextPage).not.toHaveBeenCalled();
  });

  it("ignores a click while a modal is open", () => {
    const modal = document.createElement("div");
    modal.className = "MuiModal-root";
    document.body.appendChild(modal);
    const r = reader();
    expect(dispatchReaderInput(click("left", 20), { ...ctx, reader: r })).toBe(false);
    expect(r.nextPage).not.toHaveBeenCalled();
  });

  it("ignores a click a component already handled", () => {
    const r = reader();
    const input = click("right", 20);
    input.event.preventDefault();
    expect(dispatchReaderInput(input, { ...ctx, reader: r })).toBe(false);
    expect(r.previousPage).not.toHaveBeenCalled();
  });

  it("ignores input that a component already handled", () => {
    const r = reader();
    const input = key("ArrowLeft");
    input.event.preventDefault();
    expect(dispatchReaderInput(input, { ...ctx, reader: r })).toBe(false);
    expect(r.previousPage).not.toHaveBeenCalled();
  });

  it("ignores input while a menu is open", () => {
    const menu = document.createElement("div");
    menu.setAttribute("role", "menu");
    document.body.appendChild(menu);
    const r = reader();
    expect(dispatchReaderInput(key("ArrowLeft"), { ...ctx, reader: r })).toBe(false);
    expect(r.previousPage).not.toHaveBeenCalled();
  });
});

describe("dispatchReaderInput: page and common keys", () => {
  it.each([
    { name: "Space", k: " ", init: {}, move: "nextPage" },
    { name: "PageDown", k: "PageDown", init: {}, move: "nextPage" },
    { name: "ArrowDown", k: "ArrowDown", init: {}, move: "nextPage" },
    { name: "Shift+ArrowDown", k: "ArrowDown", init: { shiftKey: true }, move: "nextPage" },
    { name: "Shift+Space", k: " ", init: { shiftKey: true }, move: "previousPage" },
    { name: "PageUp", k: "PageUp", init: {}, move: "previousPage" },
    { name: "ArrowUp", k: "ArrowUp", init: {}, move: "previousPage" },
  ] as const)("$name → $move", ({ k, init, move }) => {
    const r = reader();
    expect(dispatchReaderInput(key(k, init), { ...ctx, reader: r })).toBe(true);
    expect(r[move]).toHaveBeenCalledWith();
    expect(r[move === "nextPage" ? "previousPage" : "nextPage"]).not.toHaveBeenCalled();
  });

  it.each([
    { name: "S", k: "s", init: {}, action: "toggleSpread" },
    { name: "Shift+S", k: "S", init: { shiftKey: true }, action: "shiftSpread" },
    { name: "D", k: "d", init: {}, action: "toggleDirection" },
    { name: "B", k: "b", init: {}, action: "toggleBookmark" },
    { name: "P", k: "p", init: {}, action: "toggleSidePane" },
  ] as const)("$name → $action", ({ k, init, action }) => {
    const common = commonActions();
    const input = key(k, init);
    expect(dispatchReaderInput(input, { ...ctx, reader: reader(), common })).toBe(true);
    expect(common[action]).toHaveBeenCalledTimes(1);
    expect(input.event.defaultPrevented).toBe(true);
    for (const [name, fn] of Object.entries(common)) {
      if (name !== action) {
        expect(fn).not.toHaveBeenCalled();
      }
    }
  });

  it("runs a common action while no reader is registered", () => {
    const common = commonActions();
    expect(dispatchReaderInput(key("p"), { ...ctx, common })).toBe(true);
    expect(common.toggleSidePane).toHaveBeenCalledTimes(1);
  });

  it("does not repeat a held toggle key, but still claims it", () => {
    const common = commonActions();
    const input = key("s", { repeat: true });
    expect(dispatchReaderInput(input, { ...ctx, reader: reader(), common })).toBe(true);
    expect(common.toggleSpread).not.toHaveBeenCalled();
    expect(input.event.defaultPrevented).toBe(true);
  });

  it("repeats a held Space", () => {
    const r = reader();
    dispatchReaderInput(key(" ", { repeat: true }), { ...ctx, reader: r });
    expect(r.nextPage).toHaveBeenCalledTimes(1);
  });

  it.each([
    { k: "Home", jump: "firstPage" },
    { k: "End", jump: "lastPage" },
  ] as const)("$k → $jump, also while held", ({ k, jump }) => {
    const r = reader();
    const input = key(k);
    expect(dispatchReaderInput(input, { ...ctx, reader: r })).toBe(true);
    expect(input.event.defaultPrevented).toBe(true);
    dispatchReaderInput(key(k, { repeat: true }), { ...ctx, reader: r });
    expect(r[jump]).toHaveBeenCalledTimes(2);
    expect(r.nextPage).not.toHaveBeenCalled();
    expect(r.previousPage).not.toHaveBeenCalled();
  });

  it("does nothing for Home and End while no reader is registered, but claims them", () => {
    const common = commonActions();
    for (const k of ["Home", "End"]) {
      const input = key(k);
      expect(dispatchReaderInput(input, { ...ctx, common })).toBe(true);
      expect(input.event.defaultPrevented).toBe(true);
    }
    for (const fn of Object.values(common)) {
      expect(fn).not.toHaveBeenCalled();
    }
  });
});

describe("dispatchReaderInput: side buttons", () => {
  it.each([
    { b: 3, action: "historyBack" },
    { b: 4, action: "historyForward" },
  ] as const)("button $b → $action, anywhere in the reader view", ({ b, action }) => {
    for (const inReadingArea of [true, false]) {
      const common = commonActions();
      const input = button(b, inReadingArea);
      expect(dispatchReaderInput(input, { ...ctx, reader: reader(), common })).toBe(true);
      expect(input.event.defaultPrevented).toBe(true);
      expect(common[action]).toHaveBeenCalledTimes(1);
    }
  });

  it("goes back in the history while no reader is registered", () => {
    const common = commonActions();
    expect(dispatchReaderInput(button(3), { ...ctx, common })).toBe(true);
    expect(common.historyBack).toHaveBeenCalledTimes(1);
  });
});

describe("dispatchReaderInput: wheel", () => {
  it("passes the gesture's steps on to the move and returns its result", () => {
    const r = reader();
    r.previousPage.mockReturnValue(false);
    const wheel = { kind: "wheel", steps: 2, crossBook: false } as const;
    expect(dispatchReaderInput({ ...wheel, direction: 1 }, { ...ctx, reader: r })).toBe(true);
    expect(r.nextPage).toHaveBeenCalledWith({ steps: 2, crossBook: false });
    expect(dispatchReaderInput({ ...wheel, direction: -1 }, { ...ctx, reader: r })).toBe(false);
    expect(r.previousPage).toHaveBeenCalledWith({ steps: 2, crossBook: false });
  });

  it("returns false for the wheel while no reader is registered", () => {
    expect(
      dispatchReaderInput({ kind: "wheel", direction: 1, steps: 1, crossBook: true }, ctx),
    ).toBe(false);
  });
});

describe("dispatchReaderInput: loupe", () => {
  /** A comic whose loupe is bound to `notation`, with other reader overrides from `stored`. */
  const withLoupe = (
    notation: string,
    r: ReaderActions | null = reader(),
    stored: ShortcutSettings["reader"] = {},
  ): DispatchContext => ({
    ...ctx,
    ...tables({ reader: { ...stored, toggleLoupe: [notation] } }),
    reader: r,
  });

  it("acts like any command in a comic: a key toggles it, a button toggles it at the pointer", () => {
    const r = reader();
    const keyInput = key("m");
    expect(dispatchReaderInput(keyInput, withLoupe("M", r))).toBe(true);
    expect(keyInput.event.defaultPrevented).toBe(true);
    expect(r.toggleLoupe).toHaveBeenCalledWith();

    const buttonInput = button(1, true, { ctrlKey: true, clientX: 50, clientY: 60 });
    expect(dispatchReaderInput(buttonInput, withLoupe("Ctrl+MouseMiddle", r))).toBe(true);
    expect(buttonInput.event.defaultPrevented).toBe(true);
    expect(r.toggleLoupe).toHaveBeenLastCalledWith({ clientX: 50, clientY: 60 });
  });

  it("toggles with the default middle button over the reading area", () => {
    const r = reader();
    expect(
      dispatchReaderInput(button(1, true, { clientX: 5, clientY: 6 }), { ...ctx, reader: r }),
    ).toBe(true);
    expect(r.toggleLoupe).toHaveBeenCalledWith({ clientX: 5, clientY: 6 });
  });

  it("falls back to the unmodified click outside a modified click's half", () => {
    const r = reader();
    const ctxWith = withLoupe("Ctrl+MouseLeft@left", r);
    expect(dispatchReaderInput(click("left", 75, { ctrlKey: true }), ctxWith)).toBe(true);
    expect(r.nextPage).toHaveBeenCalledWith();
    expect(r.toggleLoupe).not.toHaveBeenCalled();

    const input = click("left", 25, { ctrlKey: true });
    expect(dispatchReaderInput(input, ctxWith)).toBe(true);
    expect(r.toggleLoupe).toHaveBeenCalledWith(input.at);
    expect(r.nextPage).toHaveBeenCalledOnce();
  });

  it("yields a click bound to the loupe in a novel, without falling through", () => {
    const { toggleLoupe: _, ...novel } = reader();
    expect(
      dispatchReaderInput(
        click("left", 25, { ctrlKey: true }),
        withLoupe("Ctrl+MouseLeft@left", novel),
      ),
    ).toBe(false);
    expect(novel.nextPage).not.toHaveBeenCalled();
    expect(novel.previousPage).not.toHaveBeenCalled();
  });

  it("yields in a novel, which has no loupe", () => {
    const { toggleLoupe: _, ...novel } = reader();
    for (const input of [key("m"), button(1)]) {
      expect(
        dispatchReaderInput(input, withLoupe(input.kind === "key" ? "M" : "MouseMiddle", novel)),
      ).toBe(false);
      expect(input.event.defaultPrevented).toBe(false);
    }
  });

  it("yields its button outside the reading area", () => {
    const r = reader();
    const input = button(1, false);
    expect(dispatchReaderInput(input, withLoupe("MouseMiddle", r))).toBe(false);
    expect(input.event.defaultPrevented).toBe(false);
    expect(r.toggleLoupe).not.toHaveBeenCalled();
  });

  it("does nothing on the middle button once the loupe is unbound", () => {
    const r = reader();
    const input = button(1);
    expect(
      dispatchReaderInput(input, { ...ctx, ...tables({ reader: { toggleLoupe: [] } }), reader: r }),
    ).toBe(false);
    expect(input.event.defaultPrevented).toBe(false);
    expect(r.toggleLoupe).not.toHaveBeenCalled();
  });

  it("toggles once for a held loupe key", () => {
    const r = reader();
    dispatchReaderInput(key("m"), withLoupe("M", r));
    const held = key("m", { repeat: true });
    expect(dispatchReaderInput(held, withLoupe("M", r))).toBe(true);
    expect(held.event.defaultPrevented).toBe(true);
    expect(r.toggleLoupe).toHaveBeenCalledOnce();
  });

  it("should handle complex keyboard shortcut", () => {
    const r = reader();
    dispatchReaderInput(key("l", { ctrlKey: true, shiftKey: true }), withLoupe("Ctrl+Shift+L", r));
    expect(r.toggleLoupe).toHaveBeenCalledTimes(1);

    // Missing Shift: no toggle.
    dispatchReaderInput(key("l", { ctrlKey: true }), withLoupe("Ctrl+Shift+L", r));
    expect(r.toggleLoupe).toHaveBeenCalledTimes(1);
  });

  it("should handle Space key shortcut", () => {
    const r = reader();
    dispatchReaderInput(key(" "), withLoupe("Space", r, { nextPage: ["PageDown", "ArrowDown"] }));
    expect(r.toggleLoupe).toHaveBeenCalledTimes(1);
    expect(r.nextPage).not.toHaveBeenCalled();
  });

  it("ignores the shortcut while the bookshelf view is active", () => {
    const r = reader();
    dispatchReaderInput(key("m"), { ...withLoupe("M", r), isReaderActive: false });
    expect(r.toggleLoupe).not.toHaveBeenCalled();
  });

  it("should NOT close loupe with Escape key", () => {
    const r = reader();
    dispatchReaderInput(key("m"), withLoupe("M", r));
    dispatchReaderInput(key("Escape"), withLoupe("M", r));
    expect(r.toggleLoupe).toHaveBeenCalledTimes(1);
  });

  it("toggles on its key only, without turning the page", () => {
    const r = reader();
    dispatchReaderInput(key("ArrowRight"), withLoupe("ArrowRight", r, { pageRight: [] }));
    expect(r.toggleLoupe).toHaveBeenCalledWith();
    expect(r.nextPage).not.toHaveBeenCalled();
  });

  // Mouse buttons act over text fields; only keys are typed into them.
  it("toggles with a button pressed over a text field", () => {
    const r = reader();
    const input = document.createElement("input");
    document.body.appendChild(input);
    input.addEventListener("mousedown", (event) =>
      dispatchReaderInput(
        { kind: "button", event, inReadingArea: true },
        withLoupe("MouseMiddle", r),
      ),
    );
    input.dispatchEvent(
      new MouseEvent("mousedown", { button: 1, bubbles: true, cancelable: true }),
    );
    expect(r.toggleLoupe).toHaveBeenCalledTimes(1);
  });
});

describe("dispatchReaderInput: rebound and unbound commands", () => {
  it("runs a rebound page key", () => {
    const r = reader();
    const rebound = { ...ctx, ...tables({ reader: { nextPage: ["J"] } }), reader: r };
    const j = key("j");
    expect(dispatchReaderInput(j, rebound)).toBe(true);
    expect(j.event.defaultPrevented).toBe(true);
    expect(r.nextPage).toHaveBeenCalledOnce();

    const space = key(" ");
    expect(dispatchReaderInput(space, rebound)).toBe(false);
    expect(space.event.defaultPrevented).toBe(false);
    expect(r.nextPage).toHaveBeenCalledOnce();
  });

  it("does nothing for an unbound command", () => {
    const common = commonActions();
    const input = key("s");
    expect(
      dispatchReaderInput(input, {
        ...ctx,
        ...tables({ reader: { toggleSpread: [] } }),
        reader: reader(),
        common,
      }),
    ).toBe(false);
    expect(input.event.defaultPrevented).toBe(false);
    expect(common.toggleSpread).not.toHaveBeenCalled();
  });
});

describe("dispatchReaderInput: text fields", () => {
  const field = (type = "text") => {
    const element = document.createElement("input");
    element.type = type;
    document.body.appendChild(element);
    return element;
  };

  it("ignores openSettings bound to O in the path box, while Ctrl+, acts", () => {
    const common = commonActions();
    const rebound = { ...ctx, ...tables({ global: { openSettings: ["O", "Ctrl+,"] } }), common };
    const pathBox = field();

    const typed = at(pathBox, key("o"));
    expect(dispatchReaderInput(typed, rebound)).toBe(false);
    expect(typed.event.defaultPrevented).toBe(false);
    expect(common.openSettings).not.toHaveBeenCalled();

    expect(dispatchReaderInput(at(pathBox, key(",", { ctrlKey: true })), rebound)).toBe(true);
    expect(common.openSettings).toHaveBeenCalledWith(KEYBOARD);
  });

  it.each(["text", "range"])("runs nextArea on F6 from a %s input", (type) => {
    const common = commonActions();
    const input = at(field(type), key("F6"));
    expect(dispatchReaderInput(input, { ...ctx, common })).toBe(true);
    expect(input.event.defaultPrevented).toBe(true);
    expect(common.enterPane).toHaveBeenCalledWith(KEYBOARD);
  });

  it.each([
    ["the page", () => document.body],
    ["a text field", () => field()],
    ["a side-pane row", () => paneElement()],
    ["a side-pane text field", () => paneElement("input")],
  ])("turns full screen on or off with F11 from %s, once while it is held", (_, target) => {
    const common = commonActions();
    const element = target();
    const input = at(element, key("F11"));
    expect(dispatchReaderInput(input, { ...ctx, common })).toBe(true);
    expect(input.event.defaultPrevented).toBe(true);
    expect(dispatchReaderInput(at(element, key("F11", { repeat: true })), { ...ctx, common })).toBe(
      true,
    );
    expect(common.toggleFullscreen).toHaveBeenCalledExactlyOnceWith(KEYBOARD);
  });

  it("never runs toggleReaderBookshelf from the path box, even bound to Ctrl+L", () => {
    const common = commonActions();
    const input = at(field(), key("l", { ctrlKey: true }));
    expect(
      dispatchReaderInput(input, {
        ...ctx,
        ...tables({ global: { toggleReaderBookshelf: ["Ctrl+L"] } }),
        common,
      }),
    ).toBe(false);
    expect(input.event.defaultPrevented).toBe(false);
    expect(common.toggleReaderBookshelf).not.toHaveBeenCalled();
  });

  it("ignores an AltGr key bound to openSettings in a text field", () => {
    const common = commonActions();
    const rebound = { ...ctx, ...tables({ global: { openSettings: ["Ctrl+Alt+Q"] } }), common };

    const altGr = at(field(), key("q", { ctrlKey: true, altKey: true }));
    vi.spyOn(altGr.event, "getModifierState").mockImplementation((k) => k === "AltGraph");
    expect(dispatchReaderInput(altGr, rebound)).toBe(false);
    expect(altGr.event.defaultPrevented).toBe(false);
    expect(common.openSettings).not.toHaveBeenCalled();

    // Ctrl+Alt without AltGr cannot type, so it acts.
    expect(
      dispatchReaderInput(at(field(), key("q", { ctrlKey: true, altKey: true })), rebound),
    ).toBe(true);
    expect(common.openSettings).toHaveBeenCalledOnce();
  });
});

describe("dispatchReaderInput: side-pane text fields", () => {
  const panelCtx = (stored: Partial<ShortcutSettings>) => {
    const runPanelCommand = vi.fn<(command: FileNavigatorCommand) => void>();
    const common = commonActions();
    return {
      runPanelCommand,
      common,
      context: {
        ...ctx,
        ...tables(stored),
        common,
        sidePane: sidePane({ hasPanelCommand: () => true, runPanelCommand }),
      },
    };
  };

  it("runs fileNavigatorRefresh on F5 from the search box", () => {
    const { context, runPanelCommand } = panelCtx({ sidePane: { fileNavigatorRefresh: ["F5"] } });
    const input = at(paneElement("input"), key("F5"));
    expect(dispatchReaderInput(input, context)).toBe(true);
    expect(input.event.defaultPrevented).toBe(true);
    expect(runPanelCommand).toHaveBeenCalledWith("fileNavigatorRefresh");
  });

  it("types Backspace in the search box even when fileNavigatorParentFolder is bound to it", () => {
    const { context, runPanelCommand } = panelCtx({
      sidePane: { fileNavigatorParentFolder: ["Backspace"] },
    });
    const input = at(paneElement("input"), key("Backspace"));
    expect(dispatchReaderInput(input, context)).toBe(false);
    expect(input.event.defaultPrevented).toBe(false);
    expect(runPanelCommand).not.toHaveBeenCalled();
  });

  it("leaves a bare Escape in an empty search box or an unedited path box, but not Ctrl+Escape", () => {
    const { context, runPanelCommand, common } = panelCtx({
      sidePane: { returnToReader: [], fileNavigatorRefresh: ["Escape", "Ctrl+Escape"] },
    });
    const searchBox = paneElement("input") as HTMLInputElement;
    searchBox.type = "search";
    const pathBox = paneElement("input");
    for (const target of [searchBox, pathBox]) {
      const bare = at(target, key("Escape"));
      expect(dispatchReaderInput(bare, context)).toBe(false);
      expect(bare.event.defaultPrevented).toBe(false);
    }
    expect(runPanelCommand).not.toHaveBeenCalled();

    const modified = at(paneElement("input"), key("Escape", { ctrlKey: true }));
    expect(dispatchReaderInput(modified, context)).toBe(true);
    expect(modified.event.defaultPrevented).toBe(true);
    expect(runPanelCommand).toHaveBeenCalledWith("fileNavigatorRefresh");
    expect(common.returnToReader).not.toHaveBeenCalled();
  });
});

describe("dispatchReaderInput: nextArea and previousArea", () => {
  it.each([
    { name: "F6", init: {} },
    { name: "Shift+F6", init: { shiftKey: true } },
  ])("enters the pane with $name from the reader", ({ init }) => {
    const common = commonActions();
    expect(dispatchReaderInput(key("F6", init), { ...ctx, common })).toBe(true);
    expect(common.enterPane).toHaveBeenCalledWith(KEYBOARD);
    expect(common.returnToReader).not.toHaveBeenCalled();
  });

  it.each([
    { name: "F7", init: {} },
    { name: "Shift+F7", init: { shiftKey: true } },
  ])("enters the pane with $name bound to nextArea from a hidden pane's tab strip", ({ init }) => {
    const common = commonActions();
    const input = at(paneElement(), key("F7", init));
    expect(
      dispatchReaderInput(input, {
        ...ctx,
        ...tables({ global: { nextArea: ["F7"] } }),
        common,
        sidePane: sidePane({ isHidden: true }),
      }),
    ).toBe(true);
    expect(common.enterPane).toHaveBeenCalledWith(KEYBOARD);
    expect(common.returnToReader).not.toHaveBeenCalled();
  });

  const mouseNextArea = tables({
    reader: { historyForward: [] },
    global: { nextArea: ["MouseForward"] },
  });

  it("returns to the reader on a mouse button while the focus is in the shown pane", () => {
    const common = commonActions();
    const row = paneElement();
    row.focus();
    expect(dispatchReaderInput(button(4, false), { ...ctx, ...mouseNextArea, common })).toBe(true);
    expect(common.returnToReader).toHaveBeenCalledWith(POINTER);
    expect(common.enterPane).not.toHaveBeenCalled();
  });

  it.each([
    { name: "outside the pane", focusInPane: false, isHidden: false },
    { name: "on a hidden pane's tab strip", focusInPane: true, isHidden: true },
  ])(
    "enters the pane without the keyboard on a mouse button with the focus $name",
    ({ focusInPane, isHidden }) => {
      const common = commonActions();
      if (focusInPane) {
        paneElement().focus();
      }
      const input = button(4, false);
      expect(
        dispatchReaderInput(input, {
          ...ctx,
          ...mouseNextArea,
          common,
          sidePane: sidePane({ isHidden }),
        }),
      ).toBe(true);
      expect(input.event.defaultPrevented).toBe(true);
      expect(common.enterPane).toHaveBeenCalledWith(POINTER);
      expect(common.returnToReader).not.toHaveBeenCalled();
    },
  );
});

describe("dispatchReaderInput: File Navigator commands", () => {
  const refreshOnF5 = tables({ sidePane: { fileNavigatorRefresh: ["F5"] } });

  const withPanel = (hasCommand: boolean, isHidden = false) => {
    const runPanelCommand = vi.fn<(command: FileNavigatorCommand) => void>();
    const hasPanelCommand = vi.fn((_command: FileNavigatorCommand) => hasCommand);
    return {
      runPanelCommand,
      hasPanelCommand,
      context: {
        ...ctx,
        ...refreshOnF5,
        sidePane: sidePane({ isHidden, hasPanelCommand, runPanelCommand }),
      },
    };
  };

  it("leaves the key alone, held or not, when the active panel has no such command", () => {
    const { context, runPanelCommand } = withPanel(false);
    for (const init of [{}, { repeat: true }]) {
      const input = at(paneElement(), key("F5", init));
      expect(dispatchReaderInput(input, context)).toBe(false);
      expect(input.event.defaultPrevented).toBe(false);
    }
    expect(runPanelCommand).not.toHaveBeenCalled();
  });

  it("runs the command on the panel that has it", () => {
    const { context, runPanelCommand, hasPanelCommand } = withPanel(true);
    const input = at(paneElement(), key("F5"));
    expect(dispatchReaderInput(input, context)).toBe(true);
    expect(input.event.defaultPrevented).toBe(true);
    expect(hasPanelCommand).toHaveBeenCalledWith("fileNavigatorRefresh");
    expect(runPanelCommand).toHaveBeenCalledWith("fileNavigatorRefresh");
  });

  it("leaves the key alone while the pane is hidden", () => {
    const { context, runPanelCommand } = withPanel(true, true);
    const input = at(paneElement(), key("F5"));
    expect(dispatchReaderInput(input, context)).toBe(false);
    expect(input.event.defaultPrevented).toBe(false);
    expect(runPanelCommand).not.toHaveBeenCalled();
  });

  it("runs once for a held key", () => {
    const { context, runPanelCommand } = withPanel(true);
    dispatchReaderInput(at(paneElement(), key("F5")), context);
    const held = at(paneElement(), key("F5", { repeat: true }));
    expect(dispatchReaderInput(held, context)).toBe(true);
    expect(held.event.defaultPrevented).toBe(true);
    expect(runPanelCommand).toHaveBeenCalledOnce();
  });
});

describe("dispatchReaderInput: side pane", () => {
  it("runs no reader shortcut for a key from the side pane", () => {
    const r = reader();
    const common = commonActions();
    const row = paneElement();
    for (const k of ["ArrowDown", " ", "s", "b", "p"]) {
      const input = at(row, key(k));
      expect(dispatchReaderInput(input, { ...ctx, reader: r, common })).toBe(false);
      expect(input.event.defaultPrevented).toBe(false);
    }
    expect(r.nextPage).not.toHaveBeenCalled();
    for (const fn of Object.values(common)) {
      expect(fn).not.toHaveBeenCalled();
    }
  });

  it("switches to the bookshelf with L in the side pane", () => {
    const common = commonActions();
    const input = at(paneElement(), key("l"));
    expect(dispatchReaderInput(input, { ...ctx, reader: reader(), common })).toBe(true);
    expect(common.toggleReaderBookshelf).toHaveBeenCalledWith(KEYBOARD);
  });

  it("leaves an unbound key in the side pane alone", () => {
    const input = at(paneElement(), key("k"));
    expect(dispatchReaderInput(input, ctx)).toBe(false);
  });

  it("types L into a side-pane text field instead of switching", () => {
    const common = commonActions();
    const input = at(paneElement("input"), key("l"));
    expect(dispatchReaderInput(input, { ...ctx, common })).toBe(false);
    expect(input.event.defaultPrevented).toBe(false);
    expect(common.toggleReaderBookshelf).not.toHaveBeenCalled();
  });

  it("never runs toggleReaderBookshelf from a side-pane text field, even bound to Ctrl+L", () => {
    const common = commonActions();
    const input = at(paneElement("input"), key("l", { ctrlKey: true }));
    expect(
      dispatchReaderInput(input, {
        ...ctx,
        ...tables({ global: { toggleReaderBookshelf: ["Ctrl+L"] } }),
        common,
      }),
    ).toBe(false);
    expect(input.event.defaultPrevented).toBe(false);
    expect(common.toggleReaderBookshelf).not.toHaveBeenCalled();
  });

  it("enters the pane with F6 from the reader", () => {
    const common = commonActions();
    const input = key("F6");
    expect(dispatchReaderInput(input, { ...ctx, common })).toBe(true);
    expect(common.enterPane).toHaveBeenCalledWith(KEYBOARD);
    expect(input.event.defaultPrevented).toBe(true);
  });

  it.each([
    { name: "F6", k: "F6", init: {} },
    { name: "Shift+F6", k: "F6", init: { shiftKey: true } },
    { name: "Escape", k: "Escape", init: {} },
    { name: "Shift+Escape", k: "Escape", init: { shiftKey: true } },
  ])("returns to the reader with $name from the pane", ({ k, init }) => {
    const common = commonActions();
    const input = at(paneElement(), key(k, init));
    expect(dispatchReaderInput(input, { ...ctx, common })).toBe(true);
    expect(common.returnToReader).toHaveBeenCalledWith(KEYBOARD);
    expect(common.enterPane).not.toHaveBeenCalled();
    expect(input.event.defaultPrevented).toBe(true);
  });

  it("enters instead with F6 from the tab strip of a hidden pane", () => {
    const common = commonActions();
    const input = at(paneElement(), key("F6"));
    expect(
      dispatchReaderInput(input, { ...ctx, common, sidePane: sidePane({ isHidden: true }) }),
    ).toBe(true);
    expect(common.enterPane).toHaveBeenCalledWith(KEYBOARD);
    expect(common.returnToReader).not.toHaveBeenCalled();
  });

  it("switches panels with Ctrl+Tab and Ctrl+Shift+Tab only in the pane", () => {
    const common = commonActions();
    const next = { ctrlKey: true };
    const previous = { ctrlKey: true, shiftKey: true };

    expect(dispatchReaderInput(at(paneElement(), key("Tab", next)), { ...ctx, common })).toBe(true);
    expect(dispatchReaderInput(at(paneElement(), key("Tab", previous)), { ...ctx, common })).toBe(
      true,
    );
    expect(common.nextSidePanel).toHaveBeenCalledTimes(1);
    expect(common.previousSidePanel).toHaveBeenCalledTimes(1);

    expect(dispatchReaderInput(key("Tab", next), { ...ctx, common })).toBe(false);
    expect(dispatchReaderInput(key("Tab", previous), { ...ctx, common })).toBe(false);
    expect(common.nextSidePanel).toHaveBeenCalledTimes(1);
    expect(common.previousSidePanel).toHaveBeenCalledTimes(1);
  });

  it("switches to the previous panel when Ctrl+Shift+Tab reports key Unidentified with code Tab", () => {
    const common = commonActions();
    const input = at(
      paneElement(),
      key("Unidentified", { code: "Tab", ctrlKey: true, shiftKey: true }),
    );
    expect(dispatchReaderInput(input, { ...ctx, common })).toBe(true);
    expect(input.event.defaultPrevented).toBe(true);
    expect(common.previousSidePanel).toHaveBeenCalledOnce();
  });

  it.each([
    { name: "F6", init: {}, k: "F6" },
    { name: "Ctrl+Tab", init: { ctrlKey: true }, k: "Tab" },
  ])("claims a held $name in the pane without repeating it", ({ k, init }) => {
    const common = commonActions();
    const input = at(paneElement(), key(k, { ...init, repeat: true }));
    expect(dispatchReaderInput(input, { ...ctx, common })).toBe(true);
    expect(input.event.defaultPrevented).toBe(true);
    for (const fn of Object.values(common)) {
      expect(fn).not.toHaveBeenCalled();
    }
  });

  it.each([
    { name: "a menu", attribute: "role", value: "menu" },
    { name: "a modal", attribute: "class", value: "MuiModal-root" },
  ])("skips the pane commands while $name is open", ({ attribute, value }) => {
    const common = commonActions();
    const modal = document.createElement("div");
    modal.setAttribute(attribute, value);
    document.body.appendChild(modal);
    const input = at(paneElement(), key("Escape"));
    expect(dispatchReaderInput(input, { ...ctx, common })).toBe(false);
    expect(input.event.defaultPrevented).toBe(false);
    expect(common.returnToReader).not.toHaveBeenCalled();
  });

  it("runs the pane commands from a text field in the pane", () => {
    const common = commonActions();
    expect(dispatchReaderInput(at(paneElement("input"), key("F6")), { ...ctx, common })).toBe(true);
    expect(common.returnToReader).toHaveBeenCalledTimes(1);
  });

  it("skips an Escape a pane field already handled", () => {
    const common = commonActions();
    const input = at(paneElement("input"), key("Escape"));
    input.event.preventDefault();
    expect(dispatchReaderInput(input, { ...ctx, common })).toBe(false);
    expect(common.returnToReader).not.toHaveBeenCalled();
  });

  it.each([
    { name: "isComposing", init: { isComposing: true } },
    { name: "keyCode 229", init: { keyCode: 229 } },
  ])("ignores keys during IME composition ($name)", ({ init }) => {
    const r = reader();
    const common = commonActions();
    expect(dispatchReaderInput(key("ArrowDown", init), { ...ctx, reader: r, common })).toBe(false);
    expect(dispatchReaderInput(at(paneElement(), key("F6", init)), { ...ctx, common })).toBe(false);
    expect(r.nextPage).not.toHaveBeenCalled();
    expect(common.returnToReader).not.toHaveBeenCalled();
  });

  it("treats a key on the body as the pane's while the keyboard is in the pane", () => {
    const r = reader();
    const recoverFocus = vi.fn();
    const input = at(document.body, key("ArrowDown"));
    expect(
      dispatchReaderInput(input, {
        ...ctx,
        reader: r,
        sidePane: sidePane({ isKeyboardInPane: () => true, recoverFocus }),
      }),
    ).toBe(true);
    expect(recoverFocus).toHaveBeenCalledTimes(1);
    expect(input.event.defaultPrevented).toBe(true);
    expect(r.nextPage).not.toHaveBeenCalled();
  });

  it("keeps a key on the EPUB iframe's body in the reader", () => {
    const r = reader();
    const iframeBody = document.implementation.createHTMLDocument("").body;
    expect(
      dispatchReaderInput(at(iframeBody, key("ArrowDown")), {
        ...ctx,
        reader: r,
        sidePane: sidePane({ isKeyboardInPane: () => true }),
      }),
    ).toBe(true);
    expect(r.nextPage).toHaveBeenCalledTimes(1);
  });

  it("still lets the side buttons go back over the pane", () => {
    const common = commonActions();
    expect(dispatchReaderInput(at(paneElement(), button(3, false)), { ...ctx, common })).toBe(true);
    expect(common.historyBack).toHaveBeenCalledTimes(1);
  });
});

describe("dispatchReaderInput: full screen", () => {
  it.each([
    ["the title box", () => document.body.appendChild(document.createElement("input"))],
    ["the side pane's path box", () => paneElement("input") as HTMLInputElement],
  ])("F11 drops an unsubmitted path in %s, which the blur would open", (_, create) => {
    const box = create();
    box.setAttribute(REVERT_ON_LEAVE_ATTR, "");
    box.defaultValue = "/books";
    box.value = "/boo";
    dispatchReaderInput(at(box, key("F11")), { ...ctx, common: commonActions() });
    expect(box.value).toBe("/books");
  });

  const fullscreen = (overrides: Partial<DispatchContext> = {}) => {
    const common = commonActions();
    return { common, context: { ...ctx, isFullscreen: true, common, ...overrides } };
  };
  const open = { sidePane: sidePane({ isOverlayOpen: true }) };

  it("leaves full screen with Esc, once while it is held", () => {
    const { common, context } = fullscreen();
    const input = key("Escape");
    expect(dispatchReaderInput(input, context)).toBe(true);
    expect(input.event.defaultPrevented).toBe(true);
    expect(dispatchReaderInput(key("Escape", { repeat: true }), context)).toBe(true);
    expect(common.toggleFullscreen).toHaveBeenCalledExactlyOnceWith(KEYBOARD);
  });

  it("closes the open panel with Esc instead, from the page and from the panel", () => {
    const { common, context } = fullscreen(open);
    expect(dispatchReaderInput(key("Escape"), context)).toBe(true);
    expect(dispatchReaderInput(at(paneElement(), key("Escape")), context)).toBe(true);
    expect(common.returnToReader).toHaveBeenCalledTimes(2);
    expect(common.toggleFullscreen).not.toHaveBeenCalled();
  });

  it("goes back to the reader with Esc from a pane beside the page, as in a window", () => {
    const { common, context } = fullscreen();
    dispatchReaderInput(at(paneElement(), key("Escape")), context);
    expect(common.returnToReader).toHaveBeenCalledOnce();
    expect(common.toggleFullscreen).not.toHaveBeenCalled();
  });

  it("puts Esc before the user's shortcuts", () => {
    const { common, context } = fullscreen({
      ...tables({
        reader: { toggleBookmark: ["Escape"] },
        sidePane: { returnToReader: [], fileNavigatorHome: ["Escape"] },
      }),
    });
    dispatchReaderInput(key("Escape"), context);
    expect(common.toggleFullscreen).toHaveBeenCalledOnce();
    dispatchReaderInput(at(paneElement(), key("Escape")), { ...context, ...open });
    expect(common.returnToReader).toHaveBeenCalledOnce();
    expect(common.toggleBookmark).not.toHaveBeenCalled();
  });

  it.each([
    ["in a window", { isFullscreen: false }, () => key("Escape")],
    ["with a modifier", {}, () => key("Escape", { ctrlKey: true })],
    ["from a text field", {}, () => at(document.createElement("input"), key("Escape"))],
    [
      "that a component has handled",
      {},
      () => {
        const input = key("Escape");
        input.event.preventDefault();
        return input;
      },
    ],
  ])("leaves Esc alone %s", (_, overrides, input) => {
    const { common, context } = fullscreen(overrides);
    expect(dispatchReaderInput(input(), context)).toBe(false);
    expect(common.toggleFullscreen).not.toHaveBeenCalled();
  });

  it.each(["left", "right"] as const)(
    "closes the open panel with a %s click, turning no page",
    (b) => {
      const r = reader();
      const { common, context } = fullscreen({ ...open, reader: r });
      expect(dispatchReaderInput(click(b, 50), context)).toBe(true);
      expect(common.returnToReader).toHaveBeenCalledExactlyOnceWith(POINTER);
      expect(r.nextPage).not.toHaveBeenCalled();
      expect(r.previousPage).not.toHaveBeenCalled();
    },
  );

  it("turns pages with the wheel beside the open panel", () => {
    const r = reader();
    const { context } = fullscreen({ ...open, reader: r });
    dispatchReaderInput({ kind: "wheel", direction: 1, steps: 1, crossBook: true }, context);
    expect(r.nextPage).toHaveBeenCalledOnce();
  });
});

describe("dispatchReaderInput: Space on a button", () => {
  const appendButton = (tagName: "button" | "div" = "button", role?: string) => {
    const el = document.createElement(tagName);
    if (role) {
      el.setAttribute("role", role);
    }
    document.body.appendChild(el);
    return el;
  };

  it("leaves Space to a keyboard-focused button", () => {
    const toolbarButton = appendButton();
    const r = reader();
    const input = at(toolbarButton, key(" "));
    expect(
      dispatchReaderInput(input, {
        ...ctx,
        reader: r,
        isKeyboardFocused: (target) => target === toolbarButton,
      }),
    ).toBe(false);
    expect(input.event.defaultPrevented).toBe(false);
    expect(r.nextPage).not.toHaveBeenCalled();
  });

  it("leaves Space to a keyboard-focused role=button element", () => {
    const divButton = appendButton("div", "button");
    const r = reader();
    const input = at(divButton, key(" "));
    expect(
      dispatchReaderInput(input, {
        ...ctx,
        reader: r,
        isKeyboardFocused: (target) => target === divButton,
      }),
    ).toBe(false);
    expect(input.event.defaultPrevented).toBe(false);
    expect(r.nextPage).not.toHaveBeenCalled();
  });

  it("leaves Space and Enter to a keyboard-focused combobox", () => {
    const combobox = appendButton("div", "combobox");
    const r = reader();
    const bindings = [
      { combo: "Space", action: "nextPage" as const },
      { combo: "Enter", action: "nextPage" as const },
    ];
    for (const k of [" ", "Enter"]) {
      const input = at(combobox, key(k));
      expect(
        dispatchReaderInput(input, {
          ...ctx,
          readerBindings: bindings,
          reader: r,
          isKeyboardFocused: (target) => target === combobox,
        }),
      ).toBe(false);
      expect(input.event.defaultPrevented).toBe(false);
    }
    expect(r.nextPage).not.toHaveBeenCalled();
  });

  it("leaves Enter (but not Space) to a keyboard-focused link with href", () => {
    const link = document.createElement("a");
    link.href = "https://example.com";
    document.body.appendChild(link);
    const r = reader();
    const bindings = [
      { combo: "Space", action: "nextPage" as const },
      { combo: "Enter", action: "nextPage" as const },
    ];
    const enterInput = at(link, key("Enter"));
    expect(
      dispatchReaderInput(enterInput, {
        ...ctx,
        readerBindings: bindings,
        reader: r,
        isKeyboardFocused: (target) => target === link,
      }),
    ).toBe(false);
    expect(r.nextPage).not.toHaveBeenCalled();

    const spaceInput = at(link, key(" "));
    expect(
      dispatchReaderInput(spaceInput, {
        ...ctx,
        readerBindings: bindings,
        reader: r,
        isKeyboardFocused: (target) => target === link,
      }),
    ).toBe(true);
    expect(r.nextPage).toHaveBeenCalledTimes(1);
  });

  it("turns the page on Space on a keyboard-focused non-button element", () => {
    const div = appendButton("div");
    const r = reader();
    const input = at(div, key(" "));
    expect(
      dispatchReaderInput(input, {
        ...ctx,
        reader: r,
        isKeyboardFocused: (target) => target === div,
      }),
    ).toBe(true);
    expect(input.event.defaultPrevented).toBe(true);
    expect(r.nextPage).toHaveBeenCalledTimes(1);
  });

  it("turns the page on Space after a mouse click on a button", () => {
    const toolbarButton = appendButton();
    const r = reader();
    const input = at(toolbarButton, key(" "));
    expect(
      dispatchReaderInput(input, {
        ...ctx,
        reader: r,
        isKeyboardFocused: () => false,
      }),
    ).toBe(true);
    expect(input.event.defaultPrevented).toBe(true);
    expect(r.nextPage).toHaveBeenCalledTimes(1);
  });

  it("turns back a page on Shift+Space on a keyboard-focused button", () => {
    const toolbarButton = appendButton();
    const r = reader();
    const input = at(toolbarButton, key(" ", { shiftKey: true }));
    expect(
      dispatchReaderInput(input, {
        ...ctx,
        reader: r,
        isKeyboardFocused: (target) => target === toolbarButton,
      }),
    ).toBe(true);
    expect(input.event.defaultPrevented).toBe(true);
    expect(r.previousPage).toHaveBeenCalledTimes(1);
  });

  it("acts on Shift+Enter on a keyboard-focused button", () => {
    const toolbarButton = appendButton();
    const r = reader();
    const input = at(toolbarButton, key("Enter", { shiftKey: true }));
    expect(
      dispatchReaderInput(input, {
        ...ctx,
        ...tables({ reader: { previousPage: ["Shift+Enter"] } }),
        reader: r,
        isKeyboardFocused: (target) => target === toolbarButton,
      }),
    ).toBe(true);
    expect(input.event.defaultPrevented).toBe(true);
    expect(r.previousPage).toHaveBeenCalledTimes(1);
  });

  it("still turns the page on other page keys from a keyboard-focused button", () => {
    const toolbarButton = appendButton();
    const r = reader();
    const input = at(toolbarButton, key("ArrowDown"));
    expect(
      dispatchReaderInput(input, {
        ...ctx,
        reader: r,
        isKeyboardFocused: (target) => target === toolbarButton,
      }),
    ).toBe(true);
    expect(input.event.defaultPrevented).toBe(true);
    expect(r.nextPage).toHaveBeenCalledTimes(1);
  });

  it("leaves Space to a keyboard-focused button even when it is the loupe toggle", () => {
    const toolbarButton = appendButton();
    const r = reader();
    const input = at(toolbarButton, key(" "));
    expect(
      dispatchReaderInput(input, {
        ...ctx,
        ...tables({
          reader: { toggleLoupe: ["Space"], nextPage: ["PageDown", "ArrowDown"] },
        }),
        reader: r,
        isKeyboardFocused: (target) => target === toolbarButton,
      }),
    ).toBe(false);
    expect(input.event.defaultPrevented).toBe(false);
    expect(r.toggleLoupe).not.toHaveBeenCalled();
  });

  it.each([
    { name: "Space", k: " " },
    { name: "Enter", k: "Enter" },
  ])(
    "leaves $name to a keyboard-focused button in the reader, with both bound to nextPage",
    ({ k }) => {
      const toolbarButton = appendButton();
      const r = reader();
      const input = at(toolbarButton, key(k));
      expect(
        dispatchReaderInput(input, {
          ...ctx,
          ...tables({ reader: { nextPage: ["Space", "Enter"] } }),
          reader: r,
          isKeyboardFocused: (target) => target === toolbarButton,
        }),
      ).toBe(false);
      expect(input.event.defaultPrevented).toBe(false);
      expect(r.nextPage).not.toHaveBeenCalled();
    },
  );

  it.each([
    { name: "Space", k: " " },
    { name: "Enter", k: "Enter" },
  ])(
    "leaves $name to a keyboard-focused button in the side pane, whatever it is bound to",
    ({ k }) => {
      const paneButton = paneElement();
      const common = commonActions();
      const input = at(paneButton, key(k));
      expect(
        dispatchReaderInput(input, {
          ...ctx,
          ...tables({ sidePane: { returnToReader: ["Escape", "Space", "Enter"] } }),
          common,
          isKeyboardFocused: (target) => target === paneButton,
        }),
      ).toBe(false);
      expect(input.event.defaultPrevented).toBe(false);
      expect(common.returnToReader).not.toHaveBeenCalled();
    },
  );
});

describe("clickPosition", () => {
  const area = { left: 100, width: 200 };
  const pos = (clientX: number) => ({ clientX, clientY: 0 });

  it("maps clientX to a fraction of the area's width", () => {
    expect(clickPosition(pos(100), area)).toBe(0);
    expect(clickPosition(pos(200), area)).toBe(0.5);
    expect(clickPosition(pos(300), area)).toBe(1);
  });

  it("clamps a position outside the area", () => {
    expect(clickPosition(pos(50), area)).toBe(0);
    expect(clickPosition(pos(350), area)).toBe(1);
  });

  it("returns null without a usable position or area", () => {
    expect(clickPosition(pos(Number.NaN), area)).toBeNull();
    expect(clickPosition(pos(200), null)).toBeNull();
    expect(clickPosition(pos(200), { left: 100, width: 0 })).toBeNull();
  });
});
