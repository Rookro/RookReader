import { describe, expect, it } from "vitest";
import { DEFAULT_SHORTCUTS } from "../../bindings/bindings";
import { BY_SIDE_READER_SHORTCUTS } from "../../test/factories";
import type { ShortcutSettings, ShortcutsPatch } from "../../types/AppSettings";
import {
  addBindingPatch,
  applyClickPresetPatch,
  CLICK_SCOPES,
  clickPresetOf,
  combosOverlap,
  findCollisions,
  isClickPreset,
  isDefault,
  MOUSE_SCOPES,
  RESET_ALL_PATCH,
  removeBindingPatch,
  replacedInputs,
  resetCommandPatch,
  resolveShortcuts,
} from "./shortcuts";

const nextPage = { scope: "reader", command: "nextPage" } as const;
const toggleSpread = { scope: "reader", command: "toggleSpread" } as const;
const pageLeft = { scope: "reader", command: "pageLeft" } as const;

const bySide = resolveShortcuts({ reader: BY_SIDE_READER_SHORTCUTS });

describe("resolveShortcuts", () => {
  it("resolves defaults when nothing is stored", () => {
    expect(resolveShortcuts({}).reader.nextPage).toEqual([
      "Space",
      "PageDown",
      "ArrowDown",
      "MouseLeft",
    ]);
  });

  it("lets an override replace and [] unbind", () => {
    const resolved = resolveShortcuts({
      reader: { nextPage: ["J"], toggleSpread: [] },
    });
    expect(resolved.reader.nextPage).toEqual(["J"]);
    expect(resolved.reader.toggleSpread).toEqual([]);
    expect(resolved.reader.toggleBookmark).toEqual(["B"]);
  });

  it("covers every default command", () => {
    const resolved = resolveShortcuts({});
    for (const [scope, commands] of Object.entries(DEFAULT_SHORTCUTS)) {
      expect(Object.keys(resolved[scope as keyof typeof resolved])).toEqual(Object.keys(commands));
    }
  });
});

describe("isDefault", () => {
  it("compares the list and its order", () => {
    expect(isDefault(resolveShortcuts({}), nextPage)).toBe(true);
    const reordered = resolveShortcuts({
      reader: { nextPage: ["PageDown", "Space", "ArrowDown", "MouseLeft"] },
    });
    expect(isDefault(reordered, nextPage)).toBe(false);
  });
});

describe("MOUSE_SCOPES", () => {
  it("holds reader and global", () => {
    expect([...MOUSE_SCOPES].sort()).toEqual(["global", "reader"]);
  });
});

describe("CLICK_SCOPES", () => {
  it("holds reader only", () => {
    expect([...CLICK_SCOPES]).toEqual(["reader"]);
  });
});

describe("combosOverlap", () => {
  it("overlaps a whole-area click with its halves", () => {
    expect(combosOverlap("MouseLeft", "MouseLeft@left")).toBe(true);
    expect(combosOverlap("MouseLeft@right", "MouseLeft")).toBe(true);
    expect(combosOverlap("MouseLeft", "MouseLeft")).toBe(true);
  });

  it("does not overlap across halves, modifiers or buttons", () => {
    expect(combosOverlap("MouseLeft@left", "MouseLeft@right")).toBe(false);
    expect(combosOverlap("Ctrl+MouseLeft", "MouseLeft@left")).toBe(false);
    expect(combosOverlap("MouseLeft", "MouseRight")).toBe(false);
  });
});

describe("findCollisions", () => {
  const resolved = resolveShortcuts({});

  it("follows the matrix", () => {
    expect(findCollisions(resolved, "reader", "F6")).toEqual([
      { scope: "global", command: "nextArea" },
    ]);
    expect(findCollisions(resolved, "reader", "Escape")).toEqual([]);
    expect(findCollisions(resolved, "settingsWindow", "Ctrl+Tab")).toEqual([
      { scope: "settingsWindow", command: "nextTab" },
    ]);
    expect(findCollisions(resolved, "global", "L")).toEqual([
      { scope: "global", command: "toggleReaderBookshelf" },
    ]);
  });

  it("finds a global input held by a reader and a side-pane command", () => {
    const held = resolveShortcuts({
      reader: { toggleSpread: ["Ctrl+Y"] },
      sidePane: { returnToReader: ["Ctrl+Y"] },
    });
    expect(findCollisions(held, "global", "Ctrl+Y")).toEqual([
      { scope: "reader", command: "toggleSpread" },
      { scope: "sidePane", command: "returnToReader" },
    ]);
  });

  it("leaves out the command being edited", () => {
    expect(findCollisions(resolved, "reader", "S", toggleSpread)).toEqual([]);
  });

  it("compares the canonical form", () => {
    expect(findCollisions(resolved, "reader", "s")).toEqual([toggleSpread]);
  });

  it("finds the whole-area click that a half overlaps", () => {
    expect(findCollisions(resolved, "reader", "MouseLeft@left")).toEqual([nextPage]);
  });
});

describe("patches", () => {
  const resolved = resolveShortcuts({});

  it("moves atomically when adding a held input", () => {
    expect(addBindingPatch(resolved, nextPage, "S")).toEqual({
      reader: { nextPage: ["Space", "PageDown", "ArrowDown", "MouseLeft", "S"], toggleSpread: [] },
    });
  });

  it("sends null when a collider returns to its default", () => {
    const moved = resolveShortcuts({
      reader: { nextPage: ["Space", "PageDown", "ArrowDown", "MouseLeft", "S"], toggleSpread: [] },
    });
    expect(addBindingPatch(moved, toggleSpread, "S")).toEqual({
      reader: { toggleSpread: null, nextPage: null },
    });
  });

  it("does nothing when the command already holds the input", () => {
    expect(addBindingPatch(resolved, nextPage, "Space")).toBeNull();
  });

  it("removes an input, sending [] when nothing is left", () => {
    expect(removeBindingPatch(resolved, nextPage, "Space")).toEqual({
      reader: { nextPage: ["PageDown", "ArrowDown", "MouseLeft"] },
    });
    expect(removeBindingPatch(resolved, toggleSpread, "S")).toEqual({
      reader: { toggleSpread: [] },
    });
  });

  it("returns null when the command does not hold the input", () => {
    expect(removeBindingPatch(resolved, toggleSpread, "J")).toBeNull();
  });

  it("sends null when removing returns the default", () => {
    const extra = resolveShortcuts({ reader: { toggleSpread: ["S", "J"] } });
    expect(removeBindingPatch(extra, toggleSpread, "J")).toEqual({
      reader: { toggleSpread: null },
    });
  });

  it("replaces a half on the command and takes the other half from its holder", () => {
    expect(addBindingPatch(bySide, pageLeft, "MouseLeft")).toEqual({
      reader: { pageLeft: ["ArrowLeft", "MouseLeft"], pageRight: null },
    });
    expect(replacedInputs(bySide, pageLeft, "MouseLeft")).toEqual(["MouseLeft@left"]);
  });

  it("replaces both halves on the command with the whole-area click", () => {
    const halves = resolveShortcuts({
      reader: { nextPage: ["Space", "PageDown", "ArrowDown", "MouseLeft@left", "MouseLeft@right"] },
    });
    expect(addBindingPatch(halves, nextPage, "MouseLeft")).toEqual({
      reader: { nextPage: null },
    });
    expect(replacedInputs(halves, nextPage, "MouseLeft")).toEqual([
      "MouseLeft@left",
      "MouseLeft@right",
    ]);
  });

  it("resets a command, taking back both halves its default click overlaps", () => {
    expect(resetCommandPatch(bySide, nextPage)).toEqual({
      reader: { pageLeft: null, pageRight: null, nextPage: null },
    });
  });

  it("resets a command, taking back a held default", () => {
    const moved = resolveShortcuts({
      reader: { nextPage: ["Space", "PageDown", "ArrowDown", "MouseLeft", "S"], toggleSpread: [] },
    });
    expect(resetCommandPatch(moved, toggleSpread)).toEqual({
      reader: { toggleSpread: null, nextPage: null },
    });
  });
});

describe("RESET_ALL_PATCH", () => {
  it("nulls every scope", () => {
    expect(RESET_ALL_PATCH).toEqual({
      reader: null,
      sidePane: null,
      bookshelf: null,
      global: null,
      settingsWindow: null,
    });
  });

  it("nulls every scope of the defaults", () => {
    for (const scope of Object.keys(DEFAULT_SHORTCUTS)) {
      expect(RESET_ALL_PATCH).toHaveProperty(scope, null);
    }
  });
});

// Lays a patch's `reader` part over stored `reader` overrides, as the backend does.
const withPatch = (
  stored: ShortcutSettings["reader"],
  patch: ShortcutsPatch,
): ShortcutSettings["reader"] =>
  Object.fromEntries(
    Object.entries({ ...stored, ...patch.reader }).filter(([, list]) => list !== null),
  ) as ShortcutSettings["reader"];

describe("clickPresetOf", () => {
  const defaults = resolveShortcuts({});

  it("finds Anywhere in the defaults", () => {
    expect(clickPresetOf(defaults)).toBe("anywhere");
  });

  it("finds By side of the page once applied", () => {
    const applied = withPatch({}, applyClickPresetPatch(defaults, "bySide"));
    expect(clickPresetOf(resolveShortcuts({ reader: applied }))).toBe("bySide");
  });

  it("is custom when the left and right clicks are swapped", () => {
    const swapped = resolveShortcuts({
      reader: {
        nextPage: ["Space", "PageDown", "ArrowDown", "MouseRight"],
        previousPage: ["Shift+Space", "PageUp", "ArrowUp", "MouseLeft"],
      },
    });
    expect(clickPresetOf(swapped)).toBe("custom");
  });

  it("is custom without any unmodified click", () => {
    const none = resolveShortcuts({
      reader: {
        nextPage: ["Space", "PageDown", "ArrowDown"],
        previousPage: ["Shift+Space", "PageUp", "ArrowUp"],
      },
    });
    expect(clickPresetOf(none)).toBe("custom");
  });

  it("ignores modified clicks", () => {
    const loupe = resolveShortcuts({ reader: { toggleLoupe: ["MouseMiddle", "Ctrl+MouseLeft"] } });
    expect(clickPresetOf(loupe)).toBe("anywhere");
  });
});

describe("isClickPreset", () => {
  it("accepts only the preset names", () => {
    expect(isClickPreset("anywhere")).toBe(true);
    expect(isClickPreset("bySide")).toBe(true);
    expect(isClickPreset("custom")).toBe(false);
    expect(isClickPreset(1)).toBe(false);
    expect(isClickPreset("toString")).toBe(false);
  });
});

describe("applyClickPresetPatch", () => {
  it("switches By side → Anywhere → By side and keeps a modified click", () => {
    let stored: ShortcutSettings["reader"] = { toggleLoupe: ["MouseMiddle", "Ctrl+MouseLeft"] };

    const toBySide = applyClickPresetPatch(resolveShortcuts({ reader: stored }), "bySide");
    expect(toBySide).toEqual({ reader: BY_SIDE_READER_SHORTCUTS });
    stored = withPatch(stored, toBySide);

    const toAnywhere = applyClickPresetPatch(resolveShortcuts({ reader: stored }), "anywhere");
    expect(toAnywhere).toEqual({ reader: { pageLeft: null, pageRight: null, nextPage: null } });
    stored = withPatch(stored, toAnywhere);

    expect(applyClickPresetPatch(resolveShortcuts({ reader: stored }), "bySide")).toEqual(toBySide);
    expect(stored).toEqual({ toggleLoupe: ["MouseMiddle", "Ctrl+MouseLeft"] });
  });
});
