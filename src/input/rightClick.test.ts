import { describe, expect, it, vi } from "vitest";
import { trackRightClicks } from "./rightClick";

const mousedown = (button: number) => new MouseEvent("mousedown", { button });
const keydown = (key = "ContextMenu", init: KeyboardEventInit = {}) =>
  new KeyboardEvent("keydown", { key, ...init });
const contextmenu = (button: number) => new MouseEvent("contextmenu", { button });

describe("trackRightClicks", () => {
  /** Fires `events` on the document, then asks the tracker about a final `contextmenu`. */
  const isRightClickAfter = (events: Event[], last: MouseEvent): boolean => {
    const tracker = trackRightClicks(document);
    try {
      for (const e of events) {
        document.dispatchEvent(e);
      }
      document.dispatchEvent(last);
      return tracker.isRightClick(last);
    } finally {
      tracker.detach();
    }
  };

  it.each([
    {
      name: "a right press, then its contextmenu",
      events: [mousedown(2)],
      last: 2,
      expected: true,
    },
    { name: "a contextmenu with the primary button", events: [], last: 0, expected: false },
    {
      name: "a right press, then a contextmenu with the primary button",
      events: [mousedown(2)],
      last: 0,
      expected: false,
    },
    {
      name: "a right press, a left press, then a right contextmenu",
      events: [mousedown(2), mousedown(0)],
      last: 2,
      expected: false,
    },
    {
      name: "a right press, a key, then a right contextmenu (WebKitGTK's Menu key)",
      events: [mousedown(2), keydown()],
      last: 2,
      expected: false,
    },
    {
      name: "a right press, Shift, then F10 and a right contextmenu (Shift+F10)",
      events: [mousedown(2), keydown("Shift"), keydown("F10", { shiftKey: true })],
      last: 2,
      expected: false,
    },
    ...["Control", "Shift", "Alt", "Meta"].map((key) => ({
      name: `a right press, a repeated ${key}, then a right contextmenu`,
      events: [mousedown(2), keydown(key, { repeat: true })],
      last: 2,
      expected: true,
    })),
  ])("$name → $expected", ({ events, last, expected }) => {
    expect(isRightClickAfter(events, contextmenu(last))).toBe(expected);
  });

  it("takes a right press for its next contextmenu only", () => {
    const tracker = trackRightClicks(document);
    try {
      document.dispatchEvent(mousedown(2));
      const first = contextmenu(2);
      document.dispatchEvent(first);
      expect(tracker.isRightClick(first)).toBe(true);
      const second = contextmenu(2);
      document.dispatchEvent(second);
      expect(tracker.isRightClick(second)).toBe(false);
    } finally {
      tracker.detach();
    }
  });

  it("uses up a right press on a contextmenu nobody checked", () => {
    expect(isRightClickAfter([mousedown(2), contextmenu(2)], contextmenu(2))).toBe(false);
  });

  it("tracks nothing once detached", () => {
    const tracker = trackRightClicks(document);
    tracker.detach();
    document.dispatchEvent(mousedown(2));
    const event = contextmenu(2);
    document.dispatchEvent(event);
    expect(tracker.isRightClick(event)).toBe(false);
  });

  it("removes every listener it added once detached", () => {
    const add = vi.spyOn(document, "addEventListener");
    const remove = vi.spyOn(document, "removeEventListener");
    try {
      trackRightClicks(document).detach();
      expect(add.mock.calls.length).toBeGreaterThan(0);
      expect(remove.mock.calls).toEqual(add.mock.calls);
    } finally {
      add.mockRestore();
      remove.mockRestore();
    }
  });
});
