import { afterEach, describe, expect, it, vi } from "vitest";
import { dispatchSettingsWindowKey, type SettingsKeyContext } from "./dispatch";

const context = (overrides: Partial<SettingsKeyContext> = {}): SettingsKeyContext => ({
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
});
