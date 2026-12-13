import { Tab, Tabs } from "@mui/material";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  installFocusVisibleShim,
  notifyFocusVisibleKeyDown,
  notifyFocusVisiblePointerDown,
} from "./focusVisibleShim";
import { markSyntheticKeyEvent } from "./syntheticKeyEvent";

const native = Element.prototype.matches;
let stub: Element["matches"] = native;
let nativeFocusVisible = false;
let cleanup: () => void = () => {};

beforeEach(() => {
  nativeFocusVisible = false;
  // Default `false` models WebKitGTK's post-click miss; tests flip it to `true` for inherited matches.
  stub = function (this: Element, selectors: string): boolean {
    return selectors === ":focus-visible" ? nativeFocusVisible : native.call(this, selectors);
  } as Element["matches"];
  Element.prototype.matches = stub;
  cleanup = installFocusVisibleShim();
});

afterEach(() => {
  cleanup();
  Element.prototype.matches = native;
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

const key = (init: KeyboardEventInit) => window.dispatchEvent(new KeyboardEvent("keydown", init));

const appendButton = () => {
  const button = document.createElement("button");
  document.body.appendChild(button);
  return button;
};

function ControlledTabs() {
  const [value, setValue] = useState(0);
  return (
    <Tabs value={value} onChange={(_e, next: number) => setValue(next)}>
      <Tab label="First" />
      <Tab label="Second" />
      <Tab label="Third" />
    </Tabs>
  );
}

describe("focusVisibleShim", () => {
  it("does not match before any key", () => {
    const button = appendButton();
    button.focus();
    expect(button.matches(":focus-visible")).toBe(false);
  });

  it("matches focus moved after a key", () => {
    const button = appendButton();
    key({ key: "ArrowDown" });
    button.focus();
    expect(button.matches(":focus-visible")).toBe(true);
  });

  it("does not match after a pointer press", () => {
    const button = appendButton();
    key({ key: "ArrowDown" });
    window.dispatchEvent(new PointerEvent("pointerdown"));
    button.focus();
    expect(button.matches(":focus-visible")).toBe(false);
  });

  it("does not match an element without focus", () => {
    const first = appendButton();
    const second = appendButton();
    key({ key: "ArrowDown" });
    second.focus();
    expect(first.matches(":focus-visible")).toBe(false);
  });

  it("does not match while the window has no focus", () => {
    const button = appendButton();
    key({ key: "ArrowDown" });
    button.focus();
    vi.spyOn(document, "hasFocus").mockReturnValue(false);
    expect(button.matches(":focus-visible")).toBe(false);
  });

  it("ignores a marked synthetic key", () => {
    const button = appendButton();
    const event = new KeyboardEvent("keydown", { key: "Escape" });
    markSyntheticKeyEvent(event);
    window.dispatchEvent(event);
    button.focus();
    expect(button.matches(":focus-visible")).toBe(false);

    window.dispatchEvent(new PointerEvent("pointerdown"));
    const afterPointer = new KeyboardEvent("keydown", { key: "Escape" });
    markSyntheticKeyEvent(afterPointer);
    window.dispatchEvent(afterPointer);
    nativeFocusVisible = true;
    button.focus();
    expect(button.matches(":focus-visible")).toBe(false);
  });

  it("ignores bare modifier and lock keys", () => {
    const button = appendButton();
    const keys = [
      "Control",
      "Alt",
      "Shift",
      "Meta",
      "AltGraph",
      "CapsLock",
      "NumLock",
      "ScrollLock",
      "Super",
      "Hyper",
      "Fn",
      "FnLock",
      "Symbol",
      "SymbolLock",
    ];
    for (const k of keys) {
      key({ key: k });
      button.focus();
      expect(button.matches(":focus-visible")).toBe(false);
      button.blur();
    }
  });

  it("ignores a key pressed while an IME composes", () => {
    const button = appendButton();
    key({ key: "a", isComposing: true });
    button.focus();
    expect(button.matches(":focus-visible")).toBe(false);

    button.blur();
    key({ key: "Process", keyCode: 229 });
    button.focus();
    expect(button.matches(":focus-visible")).toBe(false);
  });

  it("counts a key the engine reports as Unidentified", () => {
    const button = appendButton();
    key({ key: "Unidentified", code: "Tab", ctrlKey: true, shiftKey: true });
    button.focus();
    expect(button.matches(":focus-visible")).toBe(true);
  });

  it("passes other selectors through", () => {
    cleanup();
    stub = function (this: Element, selectors: string): boolean {
      if (selectors === ":focus-visible" || selectors === "button:focus-visible") {
        return false;
      }
      return native.call(this, selectors);
    } as Element["matches"];
    Element.prototype.matches = stub;
    cleanup = installFocusVisibleShim();

    const button = appendButton();
    expect(button.matches("button")).toBe(true);
    expect(button.matches("div")).toBe(false);

    key({ key: "ArrowDown" });
    button.focus();
    expect(button.matches("button:focus-visible")).toBe(false);

    window.dispatchEvent(new PointerEvent("pointerdown"));
    expect(button.matches("button")).toBe(true);
    expect(button.matches("div")).toBe(false);
    expect(button.matches("button:focus-visible")).toBe(false);
  });

  it("a second install is a no-op", () => {
    const button = appendButton();
    const second = installFocusVisibleShim();
    second();
    key({ key: "ArrowDown" });
    button.focus();
    expect(button.matches(":focus-visible")).toBe(true);
  });

  it("cleanup restores matches and removes the listeners", () => {
    const spy = vi.spyOn(window, "removeEventListener");
    cleanup();
    expect(Element.prototype.matches).toBe(stub);
    expect(spy).toHaveBeenCalledWith("keydown", expect.any(Function), true);
    expect(spy).toHaveBeenCalledWith("pointerdown", expect.any(Function), true);
  });

  it("cleanup is idempotent, resets modality and allows a fresh install", () => {
    const button = appendButton();
    key({ key: "ArrowDown" });
    cleanup();
    cleanup();
    cleanup = installFocusVisibleShim();
    button.focus();
    expect(button.matches(":focus-visible")).toBe(false);

    button.blur();
    key({ key: "ArrowDown" });
    button.focus();
    expect(button.matches(":focus-visible")).toBe(true);
  });

  it("highlights a MUI tab reached with an arrow key after a click", async () => {
    const user = userEvent.setup();
    render(<ControlledTabs />);
    const firstTab = screen.getByRole("tab", { name: "First" });
    const secondTab = screen.getByRole("tab", { name: "Second" });

    await user.click(firstTab);
    expect(firstTab).not.toHaveClass("Mui-focusVisible");

    await user.keyboard("{ArrowRight}");
    expect(secondTab).toHaveFocus();
    expect(secondTab).toHaveClass("Mui-focusVisible");
  });

  it("follows the native answer before any input", () => {
    const button = appendButton();
    nativeFocusVisible = true;
    button.focus();
    expect(button.matches(":focus-visible")).toBe(true);

    nativeFocusVisible = false;
    expect(button.matches(":focus-visible")).toBe(false);
  });

  it("ignores a native match on a button after a pointer press", () => {
    const button = appendButton();
    nativeFocusVisible = true;
    window.dispatchEvent(new PointerEvent("pointerdown"));
    button.focus();
    expect(button.matches(":focus-visible")).toBe(false);
  });

  it("keeps a native match on a text field after a pointer press", () => {
    const input = document.createElement("input");
    input.type = "text";
    document.body.appendChild(input);
    const defaultInput = document.createElement("input");
    document.body.appendChild(defaultInput);
    window.dispatchEvent(new PointerEvent("pointerdown"));

    nativeFocusVisible = true;
    input.focus();
    expect(input.matches(":focus-visible")).toBe(true);
    defaultInput.focus();
    expect(defaultInput.matches(":focus-visible")).toBe(true);

    nativeFocusVisible = false;
    expect(input.matches(":focus-visible")).toBe(false);
    expect(defaultInput.matches(":focus-visible")).toBe(false);
  });

  it("keeps a native match on a textarea after a pointer press", () => {
    const textarea = document.createElement("textarea");
    document.body.appendChild(textarea);
    window.dispatchEvent(new PointerEvent("pointerdown"));

    nativeFocusVisible = true;
    textarea.focus();
    expect(textarea.matches(":focus-visible")).toBe(true);

    nativeFocusVisible = false;
    expect(textarea.matches(":focus-visible")).toBe(false);
  });

  it("keeps a native match on a contenteditable element after a pointer press", () => {
    const editable = document.createElement("div");
    // jsdom 30 does not implement HTMLElement.prototype.isContentEditable natively.
    Object.defineProperty(editable, "isContentEditable", { value: true, configurable: true });
    document.body.appendChild(editable);
    window.dispatchEvent(new PointerEvent("pointerdown"));

    nativeFocusVisible = true;
    expect(editable.matches(":focus-visible")).toBe(true);

    nativeFocusVisible = false;
    expect(editable.matches(":focus-visible")).toBe(false);
  });

  it("ignores a native match on non-text inputs after a pointer press", () => {
    const nonTextTypes = [
      "button",
      "checkbox",
      "color",
      "file",
      "hidden",
      "image",
      "radio",
      "range",
      "reset",
      "submit",
    ];
    nativeFocusVisible = true;
    window.dispatchEvent(new PointerEvent("pointerdown"));
    for (const type of nonTextTypes) {
      const input = document.createElement("input");
      input.type = type;
      document.body.appendChild(input);
      input.focus();
      expect(input.matches(":focus-visible")).toBe(false);
    }
  });

  it("a key after a pointer press highlights again", () => {
    const button = appendButton();
    window.dispatchEvent(new PointerEvent("pointerdown"));
    key({ key: "ArrowDown" });
    button.focus();
    expect(button.matches(":focus-visible")).toBe(true);
  });

  it("cleanup resets to the native answer", () => {
    const button = appendButton();
    window.dispatchEvent(new PointerEvent("pointerdown"));
    cleanup();
    cleanup = installFocusVisibleShim();
    nativeFocusVisible = true;
    button.focus();
    expect(button.matches(":focus-visible")).toBe(true);
  });

  it("tracks modality from iframe keydown and pointerdown notifications", () => {
    const button = appendButton();
    window.dispatchEvent(new PointerEvent("pointerdown"));
    button.focus();
    expect(button.matches(":focus-visible")).toBe(false);

    // Modifier-only, composing, and synthetic iframe keys do not flip back to keyboard modality.
    notifyFocusVisibleKeyDown(new KeyboardEvent("keydown", { key: "Shift" }));
    expect(button.matches(":focus-visible")).toBe(false);
    notifyFocusVisibleKeyDown(new KeyboardEvent("keydown", { key: "a", isComposing: true }));
    expect(button.matches(":focus-visible")).toBe(false);
    const synthetic = new KeyboardEvent("keydown", { key: "F6" });
    markSyntheticKeyEvent(synthetic);
    notifyFocusVisibleKeyDown(synthetic);
    expect(button.matches(":focus-visible")).toBe(false);

    notifyFocusVisibleKeyDown(new KeyboardEvent("keydown", { key: "F6" }));
    expect(button.matches(":focus-visible")).toBe(true);

    notifyFocusVisiblePointerDown();
    expect(button.matches(":focus-visible")).toBe(false);

    // Calling both helpers when the shim is not installed is a safe no-op.
    cleanup();
    expect(() => {
      notifyFocusVisibleKeyDown(new KeyboardEvent("keydown", { key: "F6" }));
      notifyFocusVisiblePointerDown();
    }).not.toThrow();
  });
});
