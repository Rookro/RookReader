import { describe, expect, it, vi } from "vitest";
import { NON_BINDABLE_KEYS } from "../../../BookReader/input/combo";
import { captureInput, listKeyWarning } from "./captureFilter";

const key = (k: string, init: KeyboardEventInit = {}) =>
  new KeyboardEvent("keydown", { key: k, cancelable: true, ...init });

const mouse = (button: number, init: MouseEventInit = {}) =>
  new MouseEvent("mousedown", { button, cancelable: true, ...init });

describe("captureInput", () => {
  it.each([
    { name: "isComposing", event: key("A", { isComposing: true }) },
    { name: "keyCode 229", event: key("Process", { keyCode: 229 }) },
    { name: "a repeated key", event: key("A", { repeat: true }) },
    { name: "Unidentified with a non-Tab code", event: key("Unidentified", { code: "KeyA" }) },
  ])("ignores $name", ({ event }) => {
    expect(captureInput(event, "reader")).toBeNull();
  });

  it.each([...NON_BINDABLE_KEYS])("ignores the non-bindable key %s", (name) => {
    expect(captureInput(key(name, { ctrlKey: true }), "reader")).toBeNull();
  });

  it("ignores AltGr input", () => {
    const event = key("@", { ctrlKey: true, altKey: true });
    vi.spyOn(event, "getModifierState").mockImplementation((k) => k === "AltGraph");
    expect(captureInput(event, "reader")).toBeNull();
  });

  it.each([
    { name: "bare Tab", event: key("Tab") },
    { name: "Shift+Tab", event: key("Tab", { shiftKey: true }) },
    { name: "bare Escape", event: key("Escape") },
  ])("leaves the reserved $name to the dialog", ({ event }) => {
    expect(captureInput(event, "reader")).toBeNull();
  });

  it.each([
    {
      name: "WebKitGTK's Unidentified Ctrl+Shift+Tab",
      event: key("Unidentified", { code: "Tab", ctrlKey: true, shiftKey: true }),
      notation: "Ctrl+Shift+Tab",
    },
    { name: "Ctrl+Escape", event: key("Escape", { ctrlKey: true }), notation: "Ctrl+Escape" },
    { name: "Shift+Escape", event: key("Escape", { shiftKey: true }), notation: "Shift+Escape" },
    { name: "Enter", event: key("Enter"), notation: "Enter" },
    { name: "Space", event: key(" "), notation: "Space" },
    { name: "F6", event: key("F6"), notation: "F6" },
    { name: "a lower-case letter", event: key("j"), notation: "J" },
  ])("records $name", ({ event, notation }) => {
    expect(captureInput(event, "sidePane")).toEqual({ notation });
  });

  it("records a mouse button with its modifiers in a scope that takes mouse buttons", () => {
    expect(captureInput(mouse(1, { ctrlKey: true }), "reader")).toEqual({
      notation: "Ctrl+MouseMiddle",
    });
    expect(captureInput(mouse(4), "global")).toEqual({ notation: "MouseForward" });
  });

  it("refuses a mouse button in a scope without mouse buttons", () => {
    expect(captureInput(mouse(3), "bookshelf")).toEqual({ refused: "mouse-scope" });
  });

  it("records a click with its modifiers and no zone in a scope that takes clicks", () => {
    expect(captureInput(mouse(0, { ctrlKey: true }), "reader")).toEqual({
      notation: "Ctrl+MouseLeft",
    });
    expect(captureInput(mouse(2), "reader")).toEqual({ notation: "MouseRight" });
  });

  it("ignores a left click and refuses a right click in a scope without clicks", () => {
    expect(captureInput(mouse(0), "global")).toBeNull();
    expect(captureInput(mouse(2), "global")).toEqual({ refused: "click-scope" });
    expect(captureInput(mouse(2), "sidePane")).toEqual({ refused: "click-scope" });
  });
});

describe("listKeyWarning", () => {
  it.each([
    { scope: "sidePane", notation: "Shift+ArrowDown", warns: true },
    { scope: "sidePane", notation: "Shift+F10", warns: true },
    { scope: "sidePane", notation: "Ctrl+ArrowDown", warns: false },
    { scope: "reader", notation: "ArrowDown", warns: false },
    { scope: "bookshelf", notation: "Delete", warns: true },
    { scope: "bookshelf", notation: "Shift+ContextMenu", warns: true },
    { scope: "bookshelf", notation: "Escape", warns: true },
    { scope: "global", notation: "Escape", warns: true },
    { scope: "global", notation: "Ctrl+A", warns: true },
    { scope: "global", notation: "F6", warns: false },
    { scope: "settingsWindow", notation: "Home", warns: true },
    { scope: "settingsWindow", notation: "Shift+Home", warns: false },
  ] as const)("$scope: $notation → $warns", ({ scope, notation, warns }) => {
    expect(listKeyWarning(scope, notation)).toBe(warns);
  });
});
