import { describe, expect, it } from "vitest";
import { isSyntheticKeyEvent, markSyntheticKeyEvent } from "./syntheticKeyEvent";

describe("syntheticKeyEvent", () => {
  it("reports a marked event as synthetic", () => {
    const event = new KeyboardEvent("keydown", { key: "Escape" });
    markSyntheticKeyEvent(event);
    expect(isSyntheticKeyEvent(event)).toBe(true);
  });

  it("reports an unmarked event as not synthetic", () => {
    expect(isSyntheticKeyEvent(new KeyboardEvent("keydown", { key: "Escape" }))).toBe(false);
  });
});
