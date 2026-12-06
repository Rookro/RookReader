import { afterEach, describe, expect, it, vi } from "vitest";
import type { BookshelfAction } from "./bindings";
import { type BookshelfKeyContext, dispatchBookshelfKey } from "./dispatch";

const runs = (): Record<BookshelfAction, () => void> => ({
  showReader: vi.fn(),
  nextArea: vi.fn(),
  previousArea: vi.fn(),
  focusSearch: vi.fn(),
  returnToGrid: vi.fn(),
  goToReadingBook: vi.fn(),
  openSettings: vi.fn(),
});

const context = (overrides: Partial<BookshelfKeyContext> = {}): BookshelfKeyContext => ({
  isInGrid: () => false,
  run: runs(),
  ...overrides,
});

/** A keydown as if dispatched on `target`. */
const keyAt = (target: EventTarget, key: string, init: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent("keydown", { key, cancelable: true, ...init });
  Object.defineProperty(event, "target", { value: target });
  return event;
};

const append = <T extends HTMLElement>(element: T): T => {
  document.body.appendChild(element);
  return element;
};
const button = () => append(document.createElement("button"));
const searchBox = () => {
  const element = document.createElement("input");
  element.type = "search";
  return append(element);
};

afterEach(() => {
  document.body.innerHTML = "";
});

describe("dispatchBookshelfKey", () => {
  it("L shows the reader", () => {
    const ctx = context();
    const event = keyAt(button(), "l");
    expect(dispatchBookshelfKey(event, ctx)).toBe(true);
    expect(ctx.run.showReader).toHaveBeenCalledOnce();
    expect(event.defaultPrevented).toBe(true);
  });

  it("Shift+L shows the reader", () => {
    const ctx = context();
    expect(dispatchBookshelfKey(keyAt(button(), "L", { shiftKey: true }), ctx)).toBe(true);
    expect(ctx.run.showReader).toHaveBeenCalledOnce();
  });

  it("Ctrl+L does nothing", () => {
    const ctx = context();
    expect(dispatchBookshelfKey(keyAt(button(), "l", { ctrlKey: true }), ctx)).toBe(false);
    expect(ctx.run.showReader).not.toHaveBeenCalled();
  });

  it("L in the search box is typed, not handled", () => {
    const ctx = context();
    const event = keyAt(searchBox(), "l");
    expect(dispatchBookshelfKey(event, ctx)).toBe(false);
    expect(event.defaultPrevented).toBe(false);
    expect(ctx.run.showReader).not.toHaveBeenCalled();
  });

  it("Backspace in the search box is not handled", () => {
    const event = keyAt(searchBox(), "Backspace");
    expect(dispatchBookshelfKey(event, context())).toBe(false);
    expect(event.defaultPrevented).toBe(false);
  });

  it("F6 works from the search box", () => {
    const ctx = context();
    expect(dispatchBookshelfKey(keyAt(searchBox(), "F6"), ctx)).toBe(true);
    expect(ctx.run.nextArea).toHaveBeenCalledOnce();
    expect(dispatchBookshelfKey(keyAt(searchBox(), "F6", { shiftKey: true }), ctx)).toBe(true);
    expect(ctx.run.previousArea).toHaveBeenCalledOnce();
  });

  it("Ctrl+F works from the search box", () => {
    const ctx = context();
    const event = keyAt(searchBox(), "f", { ctrlKey: true });
    expect(dispatchBookshelfKey(event, ctx)).toBe(true);
    expect(ctx.run.focusSearch).toHaveBeenCalledOnce();
    expect(event.defaultPrevented).toBe(true);
  });

  it("Esc in the grid is left to the grid", () => {
    const grid = button();
    const ctx = context({ isInGrid: (target) => target === grid });
    const event = keyAt(grid, "Escape");
    expect(dispatchBookshelfKey(event, ctx)).toBe(false);
    expect(event.defaultPrevented).toBe(false);
    expect(ctx.run.returnToGrid).not.toHaveBeenCalled();
  });

  it("Esc on a left-pane button returns to the grid", () => {
    const ctx = context();
    expect(dispatchBookshelfKey(keyAt(button(), "Escape"), ctx)).toBe(true);
    expect(ctx.run.returnToGrid).toHaveBeenCalledOnce();
  });

  it("nothing acts while a dialog is open", () => {
    const dialog = append(document.createElement("div"));
    dialog.setAttribute("role", "dialog");
    const ctx = context();
    expect(dispatchBookshelfKey(keyAt(button(), "l"), ctx)).toBe(false);
    expect(ctx.run.showReader).not.toHaveBeenCalled();
  });

  it("nothing acts during IME composition", () => {
    const ctx = context();
    expect(dispatchBookshelfKey(keyAt(button(), "l", { isComposing: true }), ctx)).toBe(false);
    expect(dispatchBookshelfKey(keyAt(button(), "F6", { keyCode: 229 }), ctx)).toBe(false);
    expect(ctx.run.showReader).not.toHaveBeenCalled();
    expect(ctx.run.nextArea).not.toHaveBeenCalled();
  });

  it("a repeated L is consumed without switching again", () => {
    const ctx = context();
    const event = keyAt(button(), "l", { repeat: true });
    expect(dispatchBookshelfKey(event, ctx)).toBe(true);
    expect(event.defaultPrevented).toBe(true);
    expect(ctx.run.showReader).not.toHaveBeenCalled();
  });

  it("R and Shift+R go to the reading book once per press", () => {
    const ctx = context();
    expect(dispatchBookshelfKey(keyAt(button(), "r"), ctx)).toBe(true);
    expect(dispatchBookshelfKey(keyAt(button(), "R", { shiftKey: true }), ctx)).toBe(true);
    expect(dispatchBookshelfKey(keyAt(button(), "r", { repeat: true }), ctx)).toBe(true);
    expect(ctx.run.goToReadingBook).toHaveBeenCalledTimes(2);
  });

  it("Ctrl+R and R in the search box do not go to the reading book", () => {
    const ctx = context();
    expect(dispatchBookshelfKey(keyAt(button(), "r", { ctrlKey: true }), ctx)).toBe(false);
    const typed = keyAt(searchBox(), "r");
    expect(dispatchBookshelfKey(typed, ctx)).toBe(false);
    expect(typed.defaultPrevented).toBe(false);
    expect(ctx.run.goToReadingBook).not.toHaveBeenCalled();
  });

  it("an F6 the grid already prevented is ignored", () => {
    const ctx = context();
    const event = keyAt(button(), "F6");
    event.preventDefault();
    expect(dispatchBookshelfKey(event, ctx)).toBe(false);
    expect(ctx.run.nextArea).not.toHaveBeenCalled();
  });

  it("Ctrl+, opens settings from the grid", () => {
    const grid = button();
    const ctx = context({ isInGrid: (target) => target === grid });
    const event = keyAt(grid, ",", { ctrlKey: true });
    expect(dispatchBookshelfKey(event, ctx)).toBe(true);
    expect(event.defaultPrevented).toBe(true);
    expect(ctx.run.openSettings).toHaveBeenCalledOnce();
  });

  it("Ctrl+, opens settings from the search box", () => {
    const ctx = context();
    const event = keyAt(searchBox(), ",", { ctrlKey: true });
    expect(dispatchBookshelfKey(event, ctx)).toBe(true);
    expect(event.defaultPrevented).toBe(true);
    expect(ctx.run.openSettings).toHaveBeenCalledOnce();
  });

  it("Ctrl+, does nothing while a dialog is open", () => {
    const dialog = append(document.createElement("div"));
    dialog.setAttribute("role", "dialog");
    const ctx = context();
    const event = keyAt(button(), ",", { ctrlKey: true });
    expect(dispatchBookshelfKey(event, ctx)).toBe(false);
    expect(event.defaultPrevented).toBe(false);
    expect(ctx.run.openSettings).not.toHaveBeenCalled();
  });
});
