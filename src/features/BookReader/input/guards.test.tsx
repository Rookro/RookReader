import { screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/utils";
import BookReader from "../components/BookReader";
import { comboOf } from "./combo";
import {
  cannotTypeText,
  isBlurrableControlTarget,
  isButtonTarget,
  isComboboxTarget,
  isComposing,
  isKeyActivatedTarget,
  isLinkTarget,
  isModalOpen,
  isTextEntryTarget,
  isTopDocumentRoot,
  REVERT_ON_LEAVE_ATTR,
  revertPathInputOnLeave,
} from "./guards";

describe("isTextEntryTarget", () => {
  it("recognises inputs, text areas and editable elements", () => {
    const editable = document.createElement("div");
    Object.defineProperty(editable, "isContentEditable", { value: true });
    expect(isTextEntryTarget(document.createElement("input"))).toBe(true);
    expect(isTextEntryTarget(document.createElement("textarea"))).toBe(true);
    expect(isTextEntryTarget(editable)).toBe(true);
  });

  it("treats anything else as the reader's", () => {
    expect(isTextEntryTarget(document.body)).toBe(false);
    expect(isTextEntryTarget(null)).toBe(false);
  });
});

describe("cannotTypeText", () => {
  const check = (init: KeyboardEventInit, altGraph = false) => {
    const event = new KeyboardEvent("keydown", init);
    if (altGraph) {
      vi.spyOn(event, "getModifierState").mockImplementation((k) => k === "AltGraph");
    }
    const combo = comboOf(event);
    if (!combo) {
      throw new Error("No combo");
    }
    return cannotTypeText(combo, event);
  };

  it.each([
    { name: "Ctrl+A", init: { key: "a", ctrlKey: true } },
    { name: "Alt+A", init: { key: "a", altKey: true } },
    { name: "Meta+A", init: { key: "a", metaKey: true } },
    { name: "Escape", init: { key: "Escape" } },
    { name: "Shift+Escape", init: { key: "Escape", shiftKey: true } },
    { name: "F1", init: { key: "F1" } },
    { name: "Shift+F6", init: { key: "F6", shiftKey: true } },
    { name: "F12", init: { key: "F12" } },
  ])("lets $name act from a text field", ({ init }) => expect(check(init)).toBe(true));

  it.each([
    { name: "A", init: { key: "a" } },
    { name: "Shift+A", init: { key: "A", shiftKey: true } },
    { name: "Space", init: { key: " " } },
    { name: "Backspace", init: { key: "Backspace" } },
    { name: "Enter", init: { key: "Enter" } },
    { name: "ArrowLeft", init: { key: "ArrowLeft" } },
    { name: "F13", init: { key: "F13" } },
  ])("treats $name as typing", ({ init }) => expect(check(init)).toBe(false));

  it("treats an AltGr character, which arrives with Ctrl and Alt, as typing", () => {
    expect(check({ key: "q", ctrlKey: true, altKey: true }, true)).toBe(false);
  });
});

describe("isComposing", () => {
  it("recognises a key typed into an IME", () => {
    expect(isComposing(new KeyboardEvent("keydown", { isComposing: true }))).toBe(true);
    expect(isComposing(new KeyboardEvent("keydown", { keyCode: 229 }))).toBe(true);
    expect(isComposing(new KeyboardEvent("keydown", { key: "a" }))).toBe(false);
  });
});

describe("isTopDocumentRoot", () => {
  it("recognises the top document's body and root element only", () => {
    expect(isTopDocumentRoot(document.body)).toBe(true);
    expect(isTopDocumentRoot(document.documentElement)).toBe(true);
    expect(isTopDocumentRoot(document.implementation.createHTMLDocument("").body)).toBe(false);
  });
});

describe("isButtonTarget", () => {
  it("recognises native buttons and elements with role=button", () => {
    const roleButton = document.createElement("div");
    roleButton.setAttribute("role", "button");
    expect(isButtonTarget(document.createElement("button"))).toBe(true);
    expect(isButtonTarget(roleButton)).toBe(true);
  });

  it("rejects non-button elements and null", () => {
    expect(isButtonTarget(document.createElement("div"))).toBe(false);
    expect(isButtonTarget(null)).toBe(false);
  });
});

describe("isComboboxTarget / isLinkTarget / isKeyActivatedTarget / isBlurrableControlTarget", () => {
  it("recognises comboboxes and links with href", () => {
    const combobox = document.createElement("div");
    combobox.setAttribute("role", "combobox");
    const link = document.createElement("a");
    link.href = "https://example.com";
    const bareAnchor = document.createElement("a");

    expect(isComboboxTarget(combobox)).toBe(true);
    expect(isComboboxTarget(document.createElement("div"))).toBe(false);
    expect(isLinkTarget(link)).toBe(true);
    expect(isLinkTarget(bareAnchor)).toBe(false);
  });

  it("matches Space and Enter on buttons and comboboxes, and Enter only on links with href", () => {
    const button = document.createElement("button");
    const roleButton = document.createElement("div");
    roleButton.setAttribute("role", "button");
    const combobox = document.createElement("div");
    combobox.setAttribute("role", "combobox");
    const link = document.createElement("a");
    link.href = "https://example.com";
    const bareAnchor = document.createElement("a");
    const div = document.createElement("div");

    for (const el of [button, roleButton, combobox]) {
      expect(isKeyActivatedTarget(el, "Space")).toBe(true);
      expect(isKeyActivatedTarget(el, "Enter")).toBe(true);
    }
    expect(isKeyActivatedTarget(link, "Enter")).toBe(true);
    expect(isKeyActivatedTarget(link, "Space")).toBe(false);
    expect(isKeyActivatedTarget(bareAnchor, "Enter")).toBe(false);
    expect(isKeyActivatedTarget(div, "Space")).toBe(false);
    expect(isKeyActivatedTarget(null, "Enter")).toBe(false);
  });

  it("identifies blurrable interactive controls while excluding text fields and containers", () => {
    const combobox = document.createElement("div");
    combobox.setAttribute("role", "combobox");
    const link = document.createElement("a");
    link.href = "https://example.com";

    expect(isBlurrableControlTarget(document.createElement("button"))).toBe(true);
    expect(isBlurrableControlTarget(combobox)).toBe(true);
    expect(isBlurrableControlTarget(link)).toBe(true);
    expect(isBlurrableControlTarget(document.createElement("input"))).toBe(false);
    expect(isBlurrableControlTarget(document.createElement("textarea"))).toBe(false);
    expect(isBlurrableControlTarget(document.createElement("div"))).toBe(false);
    expect(isBlurrableControlTarget(document.createElement("a"))).toBe(false);
    expect(isBlurrableControlTarget(null)).toBe(false);
  });
});

describe("revertPathInputOnLeave", () => {
  it("resets inputs carrying REVERT_ON_LEAVE_ATTR to defaultValue and leaves others alone", () => {
    const marked = document.createElement("input");
    marked.defaultValue = "/current/path";
    marked.value = "/half/typed";
    marked.setAttribute(REVERT_ON_LEAVE_ATTR, "");

    const plain = document.createElement("input");
    plain.defaultValue = "/original";
    plain.value = "/edited";

    revertPathInputOnLeave(marked);
    revertPathInputOnLeave(plain);
    revertPathInputOnLeave(document.createElement("div"));
    revertPathInputOnLeave(null);

    expect(marked.value).toBe("/current/path");
    expect(plain.value).toBe("/edited");
  });
});

describe("isModalOpen", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  const append = (html: string) => {
    const host = document.createElement("div");
    host.innerHTML = html;
    document.body.appendChild(host);
  };

  it("finds an open dialog, menu or MUI modal", () => {
    for (const html of ['<div role="dialog"></div>', '<div role="menu"></div>']) {
      append(html);
      expect(isModalOpen(document)).toBe(true);
      document.body.innerHTML = "";
    }
    append('<div class="MuiModal-root"></div>');
    expect(isModalOpen(document)).toBe(true);
  });

  it("ignores an element inside a hidden modal", () => {
    append('<div class="MuiModal-root MuiModal-hidden"><div role="dialog"></div></div>');
    expect(isModalOpen(document)).toBe(false);
  });
});

describe("isModalOpen in the reader", () => {
  it("finds no modal in a rendered reader view", async () => {
    renderWithProviders(<BookReader />);
    // Let the mount's async work (restoreLastBook, the File Navigator's home directory) settle.
    await screen.findByTestId("book-reader");
    await waitFor(() => expect(isModalOpen(document)).toBe(false));
  });
});
