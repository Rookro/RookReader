import { describe, expect, it } from "vitest";
import vectors from "../../../../src-tauri/src/settings/shortcut_combo_vectors.json";
import {
  comboOf,
  comboParts,
  comboToNotation,
  isBareClick,
  isClickCombo,
  isClickNotation,
  mouseButtonName,
  NON_BINDABLE_KEYS,
  normalizeKey,
  parseCombo,
  sameCombo,
} from "./combo";

const none = { ctrl: false, alt: false, shift: false, meta: false };

describe("normalizeKey", () => {
  it("names the space key, upper-cases one character and keeps named keys", () => {
    expect(normalizeKey(" ")).toBe("Space");
    expect(normalizeKey("l")).toBe("L");
    expect(normalizeKey("ArrowLeft")).toBe("ArrowLeft");
  });

  it("upper-cases ASCII letters only", () => {
    expect(normalizeKey("ü")).toBe("ü");
    expect(normalizeKey("ß")).toBe("ß");
  });
});

describe("parseCombo", () => {
  it("parses a bare key", () => {
    expect(parseCombo("l")).toEqual({ key: "L", ...none });
  });

  it("parses modifiers", () => {
    expect(parseCombo("Ctrl+Shift+L")).toEqual({ ...none, key: "L", ctrl: true, shift: true });
  });

  it("parses the space key", () => {
    expect(parseCombo("Space")?.key).toBe("Space");
  });

  it("parses the plus key", () => {
    expect(parseCombo("Shift++")).toEqual({ ...none, key: "+", shift: true });
  });

  it("parses a mouse button", () => {
    expect(parseCombo("Alt+MouseMiddle")).toEqual({ ...none, key: "MouseMiddle", alt: true });
  });

  it("returns null for an empty string", () => {
    expect(parseCombo("")).toBeNull();
  });

  it.each(vectors.valid)("reads %s as %s", (notation, canonical) => {
    const combo = parseCombo(notation);
    expect(combo).not.toBeNull();
    // biome-ignore lint/style/noNonNullAssertion: asserted just above
    expect(comboToNotation(combo!)).toBe(canonical);
  });

  it.each(vectors.valid)("reads %s's canonical form %s back as itself", (notation, canonical) => {
    const combo = parseCombo(canonical);
    expect(combo).toEqual(parseCombo(notation));
    // biome-ignore lint/style/noNonNullAssertion: equal to the parsed valid notation
    expect(comboToNotation(combo!)).toBe(canonical);
  });

  it.each(vectors.invalid)("rejects %j", (notation) => {
    expect(parseCombo(notation)).toBeNull();
  });

  it("holds every non-bindable name the vectors list", () => {
    const first = vectors.invalid.indexOf("Control");
    expect([...NON_BINDABLE_KEYS]).toEqual(vectors.invalid.slice(first));
  });
});

describe("comboParts", () => {
  it("lists the modifiers in the order Ctrl, Alt, Shift, Meta, then the key", () => {
    expect(comboParts({ key: "A", ctrl: true, alt: true, shift: true, meta: true })).toEqual([
      "Ctrl",
      "Alt",
      "Shift",
      "Meta",
      "A",
    ]);
    expect(comboParts({ ...none, key: "Tab", shift: true, meta: true })).toEqual([
      "Shift",
      "Meta",
      "Tab",
    ]);
  });

  it("leaves out the zone", () => {
    // biome-ignore lint/style/noNonNullAssertion: the notation parses
    expect(comboParts(parseCombo("Ctrl+MouseLeft@left")!)).toEqual(["Ctrl", "MouseLeft"]);
  });
});

describe("comboToNotation", () => {
  it("writes modifiers in the order Ctrl, Alt, Shift, Meta", () => {
    expect(comboToNotation({ key: "A", ctrl: true, alt: true, shift: true, meta: true })).toBe(
      "Ctrl+Alt+Shift+Meta+A",
    );
    expect(comboToNotation({ ...none, key: "+", shift: true })).toBe("Shift++");
  });
});

describe("mouseButtonName", () => {
  it("names the middle, back and forward buttons only", () => {
    expect(mouseButtonName(1)).toBe("MouseMiddle");
    expect(mouseButtonName(3)).toBe("MouseBack");
    expect(mouseButtonName(4)).toBe("MouseForward");
    expect(mouseButtonName(0)).toBeNull();
    expect(mouseButtonName(2)).toBeNull();
  });
});

describe("comboOf", () => {
  it("names the space key", () => {
    expect(comboOf(new KeyboardEvent("keydown", { key: " " }))?.key).toBe("Space");
  });

  it("reads the key and its modifiers", () => {
    expect(comboOf(new KeyboardEvent("keydown", { key: "s", shiftKey: true }))).toEqual({
      ...none,
      key: "S",
      shift: true,
    });
  });

  it("returns null for a modifier-only key", () => {
    expect(comboOf(new KeyboardEvent("keydown", { key: "Shift" }))).toBeNull();
  });

  it("reads a mouse button", () => {
    expect(comboOf(new MouseEvent("mousedown", { button: 3 }))?.key).toBe("MouseBack");
  });

  it("returns null for the primary mouse button", () => {
    expect(comboOf(new MouseEvent("mousedown", { button: 0 }))).toBeNull();
  });

  it("maps Unidentified with code Tab to Tab without mapping other Unidentified keys", () => {
    expect(
      comboOf(
        new KeyboardEvent("keydown", {
          key: "Unidentified",
          code: "Tab",
          ctrlKey: true,
          shiftKey: true,
        }),
      ),
    ).toEqual({
      ...none,
      key: "Tab",
      ctrl: true,
      shift: true,
    });
    expect(
      comboOf(
        new KeyboardEvent("keydown", {
          key: "Unidentified",
          code: "KeyA",
          ctrlKey: true,
          shiftKey: true,
        }),
      ),
    ).toEqual({
      ...none,
      key: "Unidentified",
      ctrl: true,
      shift: true,
    });
  });
});

describe("sameCombo", () => {
  it("compares the key and every modifier", () => {
    // biome-ignore lint/style/noNonNullAssertion: both notations parse
    expect(sameCombo(parseCombo("Ctrl+L")!, parseCombo("Ctrl+Shift+L")!)).toBe(false);
    // biome-ignore lint/style/noNonNullAssertion: both notations parse
    expect(sameCombo(parseCombo("Ctrl+L")!, parseCombo("Ctrl+l")!)).toBe(true);
  });

  it("tells the whole area and the halves apart", () => {
    const clicks = ["MouseLeft", "MouseLeft@left", "MouseLeft@right"];
    for (const a of clicks) {
      for (const b of clicks) {
        // biome-ignore lint/style/noNonNullAssertion: every notation parses
        expect(sameCombo(parseCombo(a)!, parseCombo(b)!)).toBe(a === b);
      }
    }
  });
});

describe("isClickCombo", () => {
  it("holds the left and right buttons, with or without a zone", () => {
    // biome-ignore lint/style/noNonNullAssertion: every notation parses
    expect(isClickCombo(parseCombo("MouseLeft")!)).toBe(true);
    // biome-ignore lint/style/noNonNullAssertion: every notation parses
    expect(isClickCombo(parseCombo("MouseLeft@left")!)).toBe(true);
    // biome-ignore lint/style/noNonNullAssertion: every notation parses
    expect(isClickCombo(parseCombo("MouseMiddle")!)).toBe(false);
  });
});

describe("isClickNotation", () => {
  it("holds left and right clicks, and nothing that does not parse", () => {
    expect(isClickNotation("Ctrl+MouseRight")).toBe(true);
    expect(isClickNotation("MouseLeft@left")).toBe(true);
    expect(isClickNotation("MouseMiddle")).toBe(false);
    expect(isClickNotation("J")).toBe(false);
    expect(isClickNotation("MouseLeft@top")).toBe(false);
  });
});

describe("isBareClick", () => {
  it("holds a click without modifiers, in any zone", () => {
    // biome-ignore lint/style/noNonNullAssertion: every notation parses
    expect(isBareClick(parseCombo("MouseRight@right")!)).toBe(true);
    // biome-ignore lint/style/noNonNullAssertion: every notation parses
    expect(isBareClick(parseCombo("Ctrl+MouseLeft")!)).toBe(false);
  });
});
