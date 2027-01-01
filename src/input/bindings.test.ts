import { describe, expect, it } from "vitest";
import { selectReaderBindings, selectSidePaneBindings } from "../features/Shortcuts/selectors";
import type { ReaderShortcutAction } from "../features/Shortcuts/shortcuts";
import { BY_SIDE_READER_SHORTCUTS } from "../test/factories";
import { createBasePreloadedState } from "../test/utils";
import { type Binding, findAction, findClickAction } from "./bindings";
import { type Combo, parseCombo } from "./combo";

const c = (n: string) => parseCombo(n) as Combo;

const defaults = createBasePreloadedState();
const READER = selectReaderBindings(defaults);
const SIDE_PANE = selectSidePaneBindings(defaults);

describe("findAction", () => {
  it("matches a binding exactly", () =>
    expect(findAction(c("ArrowLeft"), READER)).toBe("pageLeft"));

  it("ignores Shift for a key without a Shift binding", () =>
    expect(findAction(c("Shift+ArrowRight"), READER)).toBe("pageRight"));

  it("does not match with Ctrl, Alt or Meta held", () => {
    for (const m of ["Ctrl", "Alt", "Meta"]) {
      expect(findAction(c(`${m}+ArrowLeft`), READER)).toBeNull();
    }
  });

  it("keeps Shift when the key has a Shift binding", () => {
    const table: Binding<ReaderShortcutAction>[] = [
      { combo: "S", action: "nextPage" },
      { combo: "Shift+S", action: "previousPage" },
    ];
    expect(findAction(c("Shift+S"), table)).toBe("previousPage");
    expect(findAction(c("S"), table)).toBe("nextPage");
  });

  it("does not fall back to the unshifted binding with Ctrl held", () => {
    const table: Binding<ReaderShortcutAction>[] = [{ combo: "Ctrl+S", action: "nextPage" }];
    expect(findAction(c("Ctrl+Shift+S"), table)).toBeNull();
  });

  it("tells the default Shift bindings apart from their unshifted keys", () => {
    expect(findAction(c("S"), READER)).toBe("toggleSpread");
    expect(findAction(c("Shift+S"), READER)).toBe("shiftSpread");
    expect(findAction(c("Space"), READER)).toBe("nextPage");
    expect(findAction(c("Shift+Space"), READER)).toBe("previousPage");
  });

  it("returns null for an unbound key", () => expect(findAction(c("Enter"), READER)).toBeNull());

  it("finds L as toggleReaderBookshelf, with Shift and Caps Lock", () => {
    expect(findAction(c("L"), READER)).toBe("toggleReaderBookshelf");
    expect(findAction(c("Shift+L"), READER)).toBe("toggleReaderBookshelf");
    expect(findAction(c("L"), SIDE_PANE)).toBe("toggleReaderBookshelf");
    expect(findAction(c("Ctrl+L"), READER)).toBeNull();
  });

  it("matches exactly when the Shift fallback is off", () => {
    const table = [{ combo: "Enter", action: "open" }] as const;
    expect(findAction(c("Shift+Enter"), table, { shiftFallback: false })).toBeNull();
    expect(findAction(c("Enter"), table, { shiftFallback: false })).toBe("open");
    expect(findAction(c("Shift+Enter"), table)).toBe("open");
  });

  it("finds the side pane's bindings and the shared F6", () => {
    expect(findAction(c("Ctrl+Tab"), SIDE_PANE)).toBe("nextSidePanel");
    expect(findAction(c("Ctrl+Shift+Tab"), SIDE_PANE)).toBe("previousSidePanel");
    expect(findAction(c("Escape"), SIDE_PANE)).toBe("returnToReader");
    expect(findAction(c("F6"), READER)).toBe("nextArea");
    expect(findAction(c("Shift+F6"), SIDE_PANE)).toBe("previousArea");
  });

  it("binds Ctrl+, to openSettings in the reader and the side pane", () => {
    expect(findAction(c("Ctrl+,"), READER)).toBe("openSettings");
    expect(findAction(c("Ctrl+,"), SIDE_PANE)).toBe("openSettings");
  });
});

describe("findClickAction", () => {
  const BY_SIDE = (() => {
    const state = createBasePreloadedState();
    state.settings.shortcuts.reader = BY_SIDE_READER_SHORTCUTS;
    return selectReaderBindings(state);
  })();

  it("turns to the next page on a left-click anywhere by default", () => {
    expect(findClickAction(c("MouseLeft"), READER, 0.2)).toBe("nextPage");
    expect(findClickAction(c("MouseLeft"), READER, 0.9)).toBe("nextPage");
    expect(findClickAction(c("MouseLeft"), READER, null)).toBe("nextPage");
  });

  it("goes to the previous page on a right-click by default", () =>
    expect(findClickAction(c("MouseRight"), READER, 0.2)).toBe("previousPage"));

  it("turns towards the clicked side by side, the middle line counting as the right", () => {
    expect(findClickAction(c("MouseLeft"), BY_SIDE, 0)).toBe("pageLeft");
    expect(findClickAction(c("MouseLeft"), BY_SIDE, 0.49)).toBe("pageLeft");
    expect(findClickAction(c("MouseLeft"), BY_SIDE, 0.5)).toBe("pageRight");
    expect(findClickAction(c("MouseLeft"), BY_SIDE, 1)).toBe("pageRight");
  });

  it("does not match a left-click without a position by side", () =>
    expect(findClickAction(c("MouseLeft"), BY_SIDE, null)).toBeNull());

  it("goes to the previous page on a right-click by side", () => {
    expect(findClickAction(c("MouseRight"), BY_SIDE, 0.1)).toBe("previousPage");
    expect(findClickAction(c("MouseRight"), BY_SIDE, null)).toBe("previousPage");
  });

  it("falls back to the unmodified click outside a modified click's half", () => {
    const state = createBasePreloadedState();
    state.settings.shortcuts.reader = { toggleLoupe: ["Ctrl+MouseLeft@left"] };
    const table = selectReaderBindings(state);
    expect(findClickAction(c("Ctrl+MouseLeft"), table, 0.75)).toBe("nextPage");
    expect(findClickAction(c("Ctrl+MouseLeft"), table, 0.25)).toBe("toggleLoupe");
    expect(findClickAction(c("MouseLeft"), table, null)).toBe("nextPage");
  });
});
