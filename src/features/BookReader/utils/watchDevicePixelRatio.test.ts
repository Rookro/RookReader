import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { currentDevicePixelRatio, watchDevicePixelRatio } from "./watchDevicePixelRatio";

interface MediaSubscription {
  query: string;
  listener: () => void;
}

describe("watchDevicePixelRatio", () => {
  let activeSubscriptions: MediaSubscription[];

  const activeQueries = () => activeSubscriptions.map((entry) => entry.query);

  beforeEach(() => {
    activeSubscriptions = [];
    vi.stubGlobal("devicePixelRatio", 1);
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: true,
      media: query,
      addEventListener: (_event: string, listener: () => void) => {
        activeSubscriptions.push({ query, listener });
      },
      removeEventListener: (_event: string, listener: () => void) => {
        activeSubscriptions = activeSubscriptions.filter(
          (entry) => !(entry.query === query && entry.listener === listener),
        );
      },
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reads the current device pixel ratio and falls back to 1 when falsy", () => {
    expect(currentDevicePixelRatio()).toBe(1);

    vi.stubGlobal("devicePixelRatio", 1.5);
    expect(currentDevicePixelRatio()).toBe(1.5);

    vi.stubGlobal("devicePixelRatio", 0);
    expect(currentDevicePixelRatio()).toBe(1);
  });

  it("re-subscribes across sequential DPR changes and ignores stale listeners", () => {
    const onChange = vi.fn();
    const stop = watchDevicePixelRatio(onChange);

    expect(activeQueries()).toEqual(["(resolution: 1dppx)"]);

    const firstListener = activeSubscriptions[0].listener;
    vi.stubGlobal("devicePixelRatio", 1.5);
    firstListener();

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(activeQueries()).toEqual(["(resolution: 1.5dppx)"]);

    const secondListener = activeSubscriptions[0].listener;
    vi.stubGlobal("devicePixelRatio", 2);
    secondListener();

    expect(onChange).toHaveBeenCalledTimes(2);
    expect(activeQueries()).toEqual(["(resolution: 2dppx)"]);

    // Invoking a replaced listener while still active neither notifies nor registers duplicates.
    firstListener();
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(activeQueries()).toEqual(["(resolution: 2dppx)"]);

    const lastListener = activeSubscriptions[0].listener;
    stop();
    expect(activeQueries()).toEqual([]);

    // Invoking the last listener after cleanup neither notifies nor re-subscribes.
    lastListener();
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(activeQueries()).toEqual([]);
  });
});
