import { describe, expect, it, onTestFinished } from "vitest";
import { windowMouseReleaseGuard } from "./mouseReleaseGuard";

describe("windowMouseReleaseGuard.hold", () => {
  const releaseBack = () => {
    const e = new MouseEvent("mouseup", { button: 3, cancelable: true });
    window.dispatchEvent(e);
    return e.defaultPrevented;
  };

  it("keeps the listeners until every holder has released, each release counting once", () => {
    const first = windowMouseReleaseGuard.hold();
    const second = windowMouseReleaseGuard.hold();
    onTestFinished(() => {
      first();
      second();
    });

    first();
    first();
    expect(releaseBack()).toBe(true);

    second();
    expect(releaseBack()).toBe(false);
  });
});
