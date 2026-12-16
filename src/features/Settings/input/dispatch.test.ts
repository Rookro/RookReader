import { afterEach, describe, expect, it, vi } from "vitest";
import type { SettingsWindowCommand } from "../../../types/AppSettings";
import type { Binding } from "../../BookReader/input/bindings";
import { dispatchSettingsWindowKey, type SettingsKeyContext } from "./dispatch";

const DEFAULT_BINDINGS: readonly Binding<SettingsWindowCommand>[] = [
  { combo: "Ctrl+Tab", action: "nextTab" },
  { combo: "Ctrl+Shift+Tab", action: "previousTab" },
  { combo: "Escape", action: "close" },
  { combo: "Ctrl+W", action: "closeNow" },
];

const context = (overrides: Partial<SettingsKeyContext> = {}): SettingsKeyContext => ({
  bindings: DEFAULT_BINDINGS,
  commitPendingEdit: vi.fn(() => false),
  run: {
    stepTab: vi.fn(),
    close: vi.fn(),
  },
  ...overrides,
});

afterEach(() => {
  document.body.innerHTML = "";
});

describe("dispatchSettingsWindowKey", () => {
  it.each([
    [{ key: "Tab", ctrlKey: true }, 1],
    [{ key: "Tab", ctrlKey: true, shiftKey: true }, -1],
  ] as const)("runs %o → stepTab(%i)", (init, step) => {
    const ctx = context();
    const e = new KeyboardEvent("keydown", { ...init, cancelable: true });
    expect(dispatchSettingsWindowKey(e, ctx)).toBe(true);
    expect(ctx.run.stepTab).toHaveBeenCalledWith(step);
    expect(e.defaultPrevented).toBe(true);
  });

  it.each([
    [{ key: "Tab", ctrlKey: true }, 1],
    [{ key: "Tab", ctrlKey: true, shiftKey: true }, -1],
  ] as const)("commits a pending edit for %o before calling stepTab(%i)", (init, step) => {
    const commitPendingEdit = vi.fn(() => true);
    const stepTab = vi.fn();
    const ctx = context({ commitPendingEdit, run: { stepTab, close: vi.fn() } });
    const target = document.createElement("input");
    const e = new KeyboardEvent("keydown", { ...init, cancelable: true });
    Object.defineProperty(e, "target", { value: target });

    expect(dispatchSettingsWindowKey(e, ctx)).toBe(true);
    expect(commitPendingEdit).toHaveBeenCalledWith(target);
    expect(stepTab).toHaveBeenCalledWith(step);
    expect(commitPendingEdit.mock.invocationCallOrder[0]).toBeLessThan(
      stepTab.mock.invocationCallOrder[0],
    );
  });

  it("runs stepTab(-1) when Ctrl+Shift+Tab reports key Unidentified with code Tab", () => {
    const ctx = context();
    const e = new KeyboardEvent("keydown", {
      key: "Unidentified",
      code: "Tab",
      ctrlKey: true,
      shiftKey: true,
      cancelable: true,
    });
    expect(dispatchSettingsWindowKey(e, ctx)).toBe(true);
    expect(e.defaultPrevented).toBe(true);
    expect(ctx.run.stepTab).toHaveBeenCalledWith(-1);
  });

  it("closes on Ctrl+W even with a pending edit", () => {
    const ctx = context({ commitPendingEdit: vi.fn(() => true) });
    const e = new KeyboardEvent("keydown", { key: "w", ctrlKey: true, cancelable: true });
    expect(dispatchSettingsWindowKey(e, ctx)).toBe(true);
    expect(e.defaultPrevented).toBe(true);
    expect(ctx.run.close).toHaveBeenCalledOnce();
    expect(ctx.commitPendingEdit).not.toHaveBeenCalled();
  });

  it("closes on Esc when there is no pending edit", () => {
    const ctx = context({ commitPendingEdit: vi.fn(() => false) });
    const e = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    expect(dispatchSettingsWindowKey(e, ctx)).toBe(true);
    expect(e.defaultPrevented).toBe(true);
    expect(ctx.commitPendingEdit).toHaveBeenCalledWith(e.target);
    expect(ctx.run.close).toHaveBeenCalledOnce();
  });

  it("saves instead of closing on Esc with a pending edit", () => {
    const ctx = context({ commitPendingEdit: vi.fn(() => true) });
    const target = document.createElement("input");
    const e = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    Object.defineProperty(e, "target", { value: target });
    expect(dispatchSettingsWindowKey(e, ctx)).toBe(true);
    expect(e.defaultPrevented).toBe(true);
    expect(ctx.commitPendingEdit).toHaveBeenCalledWith(target);
    expect(ctx.run.close).not.toHaveBeenCalled();
  });

  it("ignores Esc during IME composition", () => {
    const ctx = context();
    const composing = new KeyboardEvent("keydown", {
      key: "Escape",
      isComposing: true,
      cancelable: true,
    });
    const webkitIme = new KeyboardEvent("keydown", {
      key: "Escape",
      keyCode: 229,
      cancelable: true,
    });
    expect(dispatchSettingsWindowKey(composing, ctx)).toBe(false);
    expect(dispatchSettingsWindowKey(webkitIme, ctx)).toBe(false);
    expect(composing.defaultPrevented).toBe(false);
    expect(webkitIme.defaultPrevented).toBe(false);
    expect(ctx.commitPendingEdit).not.toHaveBeenCalled();
    expect(ctx.run.close).not.toHaveBeenCalled();
  });

  it("ignores keys while a modal is open", () => {
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    document.body.appendChild(dialog);
    const ctx = context();

    for (const init of [
      { key: "Escape" },
      { key: "Tab", ctrlKey: true },
      { key: "w", ctrlKey: true },
    ]) {
      const e = new KeyboardEvent("keydown", { ...init, cancelable: true });
      expect(dispatchSettingsWindowKey(e, ctx)).toBe(false);
      expect(e.defaultPrevented).toBe(false);
    }
    expect(ctx.run.stepTab).not.toHaveBeenCalled();
    expect(ctx.run.close).not.toHaveBeenCalled();
    expect(ctx.commitPendingEdit).not.toHaveBeenCalled();
  });

  it("ignores an Esc a component already handled", () => {
    const ctx = context();
    const e = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    e.preventDefault();
    expect(dispatchSettingsWindowKey(e, ctx)).toBe(false);
    expect(ctx.commitPendingEdit).not.toHaveBeenCalled();
    expect(ctx.run.close).not.toHaveBeenCalled();
  });

  it("does not close on Shift+Esc", () => {
    const ctx = context();
    const e = new KeyboardEvent("keydown", { key: "Escape", shiftKey: true, cancelable: true });
    expect(dispatchSettingsWindowKey(e, ctx)).toBe(false);
    expect(e.defaultPrevented).toBe(false);
    expect(ctx.run.close).not.toHaveBeenCalled();
  });

  it("handles a held key once", () => {
    const ctx = context();
    const e = new KeyboardEvent("keydown", {
      key: "Tab",
      ctrlKey: true,
      repeat: true,
      cancelable: true,
    });
    expect(dispatchSettingsWindowKey(e, ctx)).toBe(true);
    expect(e.defaultPrevented).toBe(true);
    expect(ctx.run.stepTab).not.toHaveBeenCalled();
  });

  it("runs a rebound command and not its old key", () => {
    const ctx = context({ bindings: [{ combo: "Ctrl+J", action: "nextTab" }] });
    const old = new KeyboardEvent("keydown", { key: "Tab", ctrlKey: true, cancelable: true });
    expect(dispatchSettingsWindowKey(old, ctx)).toBe(false);
    const e = new KeyboardEvent("keydown", { key: "j", ctrlKey: true, cancelable: true });
    expect(dispatchSettingsWindowKey(e, ctx)).toBe(true);
    expect(ctx.run.stepTab).toHaveBeenCalledWith(1);
  });

  describe("text fields", () => {
    const keyIn = (tag: string, init: KeyboardEventInit, type?: string) => {
      const target = document.createElement(tag);
      if (type) {
        (target as HTMLInputElement).type = type;
      }
      const e = new KeyboardEvent("keydown", { ...init, cancelable: true });
      Object.defineProperty(e, "target", { value: target });
      return e;
    };

    it("ignores a bare key in a text field and acts on a combo that cannot type", () => {
      const ctx = context({ bindings: [{ combo: "N", action: "nextTab" }, ...DEFAULT_BINDINGS] });
      const bare = keyIn("input", { key: "n" }, "text");
      expect(dispatchSettingsWindowKey(bare, ctx)).toBe(false);
      expect(bare.defaultPrevented).toBe(false);
      expect(ctx.run.stepTab).not.toHaveBeenCalled();

      const combo = keyIn("input", { key: "Tab", ctrlKey: true }, "text");
      expect(dispatchSettingsWindowKey(combo, ctx)).toBe(true);
      expect(ctx.run.stepTab).toHaveBeenCalledWith(1);
    });

    it("ignores a bare key bound to close in a textarea", () => {
      const ctx = context({ bindings: [{ combo: "Q", action: "close" }] });
      expect(dispatchSettingsWindowKey(keyIn("textarea", { key: "q" }), ctx)).toBe(false);
      expect(ctx.run.close).not.toHaveBeenCalled();
    });

    it("ignores a bare key in a number field and in a combobox input", () => {
      const ctx = context({ bindings: [{ combo: "N", action: "nextTab" }, ...DEFAULT_BINDINGS] });
      const combobox = keyIn("input", { key: "n" }, "text");
      (combobox.target as HTMLElement).setAttribute("role", "combobox");
      expect(dispatchSettingsWindowKey(keyIn("input", { key: "n" }, "number"), ctx)).toBe(false);
      expect(dispatchSettingsWindowKey(combobox, ctx)).toBe(false);
      expect(ctx.run.stepTab).not.toHaveBeenCalled();
      for (const type of ["number", "text"]) {
        const e = keyIn("input", { key: "Tab", ctrlKey: true }, type);
        expect(dispatchSettingsWindowKey(e, ctx)).toBe(true);
      }
      expect(ctx.run.stepTab).toHaveBeenCalledTimes(2);
    });

    it("acts on a bare key on a slider", () => {
      const ctx = context({ bindings: [{ combo: "N", action: "nextTab" }] });
      expect(dispatchSettingsWindowKey(keyIn("input", { key: "n" }, "range"), ctx)).toBe(true);
    });
  });

  describe("bare Space and Enter bound to close", () => {
    const bindings: readonly Binding<SettingsWindowCommand>[] = [
      { combo: "Space", action: "close" },
      { combo: "Enter", action: "close" },
    ];

    const press = (target: HTMLElement, key: string) => {
      const e = new KeyboardEvent("keydown", { key, cancelable: true });
      Object.defineProperty(e, "target", { value: target });
      return e;
    };

    it.each([
      ["a button", () => document.createElement("button")],
      [
        "a tab",
        () => {
          const tab = document.createElement("button");
          tab.setAttribute("role", "tab");
          return tab;
        },
      ],
      [
        "a combobox",
        () => {
          const combobox = document.createElement("div");
          combobox.setAttribute("role", "combobox");
          return combobox;
        },
      ],
    ])("leaves them to %s, however it got focus", (_name, make) => {
      const ctx = context({ bindings });
      for (const key of [" ", "Enter"]) {
        const e = press(make(), key);
        expect(dispatchSettingsWindowKey(e, ctx)).toBe(false);
        expect(e.defaultPrevented).toBe(false);
      }
      expect(ctx.run.close).not.toHaveBeenCalled();
    });

    it("leaves Enter (but not Space) to a link with href", () => {
      const ctx = context({ bindings });
      const link = document.createElement("a");
      link.href = "https://example.com";
      const enter = press(link, "Enter");
      expect(dispatchSettingsWindowKey(enter, ctx)).toBe(false);
      expect(enter.defaultPrevented).toBe(false);
      expect(ctx.run.close).not.toHaveBeenCalled();

      expect(dispatchSettingsWindowKey(press(link, " "), ctx)).toBe(true);
      expect(ctx.run.close).toHaveBeenCalledOnce();
    });

    it("leaves Space to a switch", () => {
      const ctx = context({ bindings });
      const sw = document.createElement("input");
      sw.type = "checkbox";
      sw.setAttribute("role", "switch");
      const e = press(sw, " ");
      expect(dispatchSettingsWindowKey(e, ctx)).toBe(false);
      expect(e.defaultPrevented).toBe(false);
      expect(ctx.run.close).not.toHaveBeenCalled();
    });

    it("acts on Enter on a switch", () => {
      const ctx = context({ bindings });
      const sw = document.createElement("input");
      sw.type = "checkbox";
      sw.setAttribute("role", "switch");
      expect(dispatchSettingsWindowKey(press(sw, "Enter"), ctx)).toBe(true);
      expect(ctx.run.close).toHaveBeenCalledOnce();
    });

    it("acts on Shift+Space and Shift+Enter on a button", () => {
      const ctx = context({
        bindings: [
          { combo: "Shift+Space", action: "close" },
          { combo: "Shift+Enter", action: "close" },
        ],
      });
      for (const key of [" ", "Enter"]) {
        const e = new KeyboardEvent("keydown", { key, shiftKey: true, cancelable: true });
        Object.defineProperty(e, "target", { value: document.createElement("button") });
        expect(dispatchSettingsWindowKey(e, ctx)).toBe(true);
        expect(e.defaultPrevented).toBe(true);
      }
      expect(ctx.run.close).toHaveBeenCalledTimes(2);
    });

    it("acts elsewhere", () => {
      const ctx = context({ bindings });
      expect(dispatchSettingsWindowKey(press(document.body, " "), ctx)).toBe(true);
      expect(ctx.run.close).toHaveBeenCalledOnce();
    });
  });
});
