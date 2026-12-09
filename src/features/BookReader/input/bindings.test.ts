import { describe, expect, it } from "vitest";
import { createBasePreloadedState } from "../../../test/utils";
import { selectReaderBindings, selectSidePaneBindings } from "../../Shortcuts/selectors";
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
    const table: Binding[] = [
      { combo: "S", action: "nextPage" },
      { combo: "Shift+S", action: "previousPage" },
    ];
    expect(findAction(c("Shift+S"), table)).toBe("previousPage");
    expect(findAction(c("S"), table)).toBe("nextPage");
  });

  it("does not fall back to the unshifted binding with Ctrl held", () => {
    const table: Binding[] = [{ combo: "Ctrl+S", action: "nextPage" }];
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
  it("turns to the next page on a left-click anywhere in anywhere mode", () => {
    expect(findClickAction("anywhere", "left", 0.2)).toBe("nextPage");
    expect(findClickAction("anywhere", "left", 0.9)).toBe("nextPage");
    expect(findClickAction("anywhere", "left", null)).toBe("nextPage");
  });

  it("goes to the previous page on a right-click in anywhere mode", () =>
    expect(findClickAction("anywhere", "right", 0.2)).toBe("previousPage"));

  it("turns towards the clicked side in bySide mode, the middle line counting as the right", () => {
    expect(findClickAction("bySide", "left", 0)).toBe("pageLeft");
    expect(findClickAction("bySide", "left", 0.49)).toBe("pageLeft");
    expect(findClickAction("bySide", "left", 0.5)).toBe("pageRight");
    expect(findClickAction("bySide", "left", 1)).toBe("pageRight");
  });

  it("does not match a left-click without a position in bySide mode", () =>
    expect(findClickAction("bySide", "left", null)).toBeNull());

  it("goes to the previous page on a right-click in bySide mode", () => {
    expect(findClickAction("bySide", "right", 0.1)).toBe("previousPage");
    expect(findClickAction("bySide", "right", null)).toBe("previousPage");
  });

  it("leaves the left and right buttons out of the reader's combo bindings", () => {
    expect(
      findAction({ key: "MouseLeft", ctrl: false, alt: false, shift: false, meta: false }, READER),
    ).toBeNull();
    expect(
      findAction({ key: "MouseRight", ctrl: false, alt: false, shift: false, meta: false }, READER),
    ).toBeNull();
  });
});
