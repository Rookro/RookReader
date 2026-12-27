import { describe, expect, it } from "vitest";
import { isTypingTarget } from "./typingTarget";

const input = (type: string) => {
  const element = document.createElement("input");
  element.type = type;
  return element;
};

describe("isTypingTarget", () => {
  it("is true for text-like inputs and text areas", () => {
    expect(isTypingTarget(input("search"))).toBe(true);
    expect(isTypingTarget(input("text"))).toBe(true);
    expect(isTypingTarget(document.createElement("textarea"))).toBe(true);
  });

  it("is false for a slider, a checkbox and a button", () => {
    expect(isTypingTarget(input("range"))).toBe(false);
    expect(isTypingTarget(input("checkbox"))).toBe(false);
    expect(isTypingTarget(document.createElement("button"))).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});
