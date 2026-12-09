import { describe, expect, it } from "vitest";
import { defaultSettings } from "../features/Settings/settingsStore";
import type { AppSettings } from "../types/AppSettings";
import { deepMergeSettings } from "./utils";

describe("deepMergeSettings", () => {
  const base: AppSettings = {
    ...defaultSettings,
    shortcuts: {
      ...defaultSettings.shortcuts,
      reader: { nextPage: ["J", "K"], toggleBookmark: ["X"] },
      global: { openSettings: ["O"] },
    },
  };

  it("resets a null shortcut scope to {}", () => {
    const merged = deepMergeSettings(base, { shortcuts: { reader: null } });

    expect(merged.shortcuts.reader).toEqual({});
    expect(merged.shortcuts.global).toEqual({ openSettings: ["O"] });
  });

  it("removes the override of a null shortcut command", () => {
    const merged = deepMergeSettings(base, { shortcuts: { reader: { nextPage: null } } });

    expect(merged.shortcuts.reader).toEqual({ toggleBookmark: ["X"] });
  });

  it("replaces a shortcut list whole", () => {
    const merged = deepMergeSettings(base, { shortcuts: { reader: { nextPage: ["L"] } } });

    expect(merged.shortcuts.reader).toEqual({ nextPage: ["L"], toggleBookmark: ["X"] });
  });

  it("drops a shortcut list equal to its default, as the backend does", () => {
    const merged = deepMergeSettings(base, {
      shortcuts: { reader: { nextPage: ["Space", "PageDown", "ArrowDown", "MouseLeft"] } },
    });

    expect(merged.shortcuts.reader).toEqual({ toggleBookmark: ["X"] });
  });

  it("keeps a shortcut list that only reorders its default", () => {
    const merged = deepMergeSettings(base, {
      shortcuts: { reader: { nextPage: ["PageDown", "Space", "ArrowDown", "MouseLeft"] } },
    });

    expect(merged.shortcuts.reader.nextPage).toEqual([
      "PageDown",
      "Space",
      "ArrowDown",
      "MouseLeft",
    ]);
  });

  it("deep-merges the other categories", () => {
    const merged = deepMergeSettings(base, { reader: { comic: { loupe: { zoom: 3 } } } });

    expect(merged.reader.comic.loupe).toEqual({ ...defaultSettings.reader.comic.loupe, zoom: 3 });
    expect(merged.shortcuts).toEqual(base.shortcuts);
  });
});
