import { renderHook } from "@testing-library/react";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { useKeyboardFocus } from "./useKeyboardFocus";

// jsdom has no :focus-visible; the element claims it while `visible.current` is true.
const appendFocusable = (focusVisible: boolean, tagName: "button" | "div" = "button") => {
  const el = document.createElement(tagName);
  el.tabIndex = 0;
  document.body.appendChild(el);
  onTestFinished(() => el.remove());
  const visible = { current: focusVisible };
  const native = el.matches.bind(el);
  vi.spyOn(el, "matches").mockImplementation((selector) =>
    selector === ":focus-visible" ? visible.current : native(selector),
  );
  return { el, visible };
};

const pointerDown = (target: EventTarget, button = 0) =>
  target.dispatchEvent(new PointerEvent("pointerdown", { button, bubbles: true }));

describe("useKeyboardFocus", () => {
  it("records a keyboard focus at focusin, whatever :focus-visible says later", () => {
    const { result } = renderHook(() => useKeyboardFocus(true));
    const keyboard = appendFocusable(true);
    keyboard.el.focus();
    keyboard.visible.current = false;
    expect(result.current(keyboard.el)).toBe(true);

    const mouse = appendFocusable(false);
    mouse.el.focus();
    mouse.visible.current = true;
    expect(result.current(mouse.el)).toBe(false);
  });

  it("takes the element that is keyboard-focused when it becomes active", () => {
    const { el } = appendFocusable(true);
    el.focus();
    const { result } = renderHook(() => useKeyboardFocus(true));

    expect(result.current(el)).toBe(true);
  });

  it("forgets the focus when it leaves, and on any pointer press", () => {
    const { result } = renderHook(() => useKeyboardFocus(true));
    const { el } = appendFocusable(true);
    el.focus();
    el.blur();
    expect(result.current(el)).toBe(false);

    el.focus();
    pointerDown(document.body, 2);
    expect(result.current(el)).toBe(false);
  });

  it("tracks nothing while inactive, and forgets the focus on deactivation", () => {
    const { result, rerender } = renderHook(({ active }) => useKeyboardFocus(active), {
      initialProps: { active: true },
    });
    const first = appendFocusable(true);
    first.el.focus();
    rerender({ active: false });
    expect(result.current(first.el)).toBe(false);

    const second = appendFocusable(true);
    second.el.focus();
    expect(result.current(second.el)).toBe(false);
  });

  it("blurs a keyboard-focused button pressed with the primary button", () => {
    renderHook(() => useKeyboardFocus(true));
    const { el } = appendFocusable(true);
    el.focus();

    pointerDown(el);

    expect(document.activeElement).not.toBe(el);
  });

  it("blurs a keyboard-focused button when the press lands on its icon", () => {
    renderHook(() => useKeyboardFocus(true));
    const { el } = appendFocusable(true);
    const icon = el.appendChild(document.createElement("span"));
    el.focus();

    pointerDown(icon);

    expect(document.activeElement).not.toBe(el);
  });

  it("keeps the focus for another button, a press elsewhere, or a mouse-focused button", () => {
    renderHook(() => useKeyboardFocus(true));
    const keyboard = appendFocusable(true);
    keyboard.el.focus();
    pointerDown(keyboard.el, 2);
    expect(document.activeElement).toBe(keyboard.el);

    keyboard.el.blur();
    keyboard.el.focus();
    pointerDown(document.body);
    expect(document.activeElement).toBe(keyboard.el);

    const mouse = appendFocusable(false);
    mouse.el.focus();
    pointerDown(mouse.el);
    expect(document.activeElement).toBe(mouse.el);
  });

  it("keeps the focus of a keyboard-focused element that is not a button", () => {
    renderHook(() => useKeyboardFocus(true));
    const { el } = appendFocusable(true, "div");
    el.focus();

    pointerDown(el);

    expect(document.activeElement).toBe(el);
  });
});
