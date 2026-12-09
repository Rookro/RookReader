import { describe, expect, it } from "vitest";
import { testI18n } from "../../test/utils";
import { ariaKeyShortcut, displayCombo } from "./keyDisplay";

const t = testI18n.t.bind(testI18n);

describe("displayCombo", () => {
  it("shows arrows as symbols", () => {
    expect(displayCombo("ArrowLeft", t)).toBe("←");
  });

  it("names the page keys and the modifiers", () => {
    expect(displayCombo("PageDown", t)).toBe("Page Down");
    expect(displayCombo("Shift+Ctrl+Tab", t)).toBe("Ctrl+Shift+Tab");
  });

  it("translates the mouse buttons", () => {
    expect(displayCombo("MouseMiddle", t)).toBe("Middle button");
  });

  it("shows other keys as they are, even a punctuation one", () => {
    expect(displayCombo("Ctrl+,", t)).toBe("Ctrl+,");
    expect(displayCombo("F6", t)).toBe("F6");
  });
});

describe("ariaKeyShortcut", () => {
  it("uses WAI-ARIA names", () => {
    expect(ariaKeyShortcut("Ctrl+,")).toBe("Control+,");
    expect(ariaKeyShortcut("Shift++")).toBe("Shift+Plus");
  });

  it("is undefined for a mouse button", () => {
    expect(ariaKeyShortcut("MouseBack")).toBeUndefined();
  });
});
