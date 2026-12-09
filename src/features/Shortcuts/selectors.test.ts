import { describe, expect, it } from "vitest";
import { createTestStore } from "../../test/utils";
import { setSettings } from "../Settings/slice";
import {
  selectBookshelfBindings,
  selectReaderBindings,
  selectSettingsWindowBindings,
  selectSidePaneBindings,
} from "./selectors";

const GLOBAL_BINDINGS = [
  { combo: "L", action: "toggleReaderBookshelf" },
  { combo: "Ctrl+,", action: "openSettings" },
  { combo: "F6", action: "nextArea" },
  { combo: "Shift+F6", action: "previousArea" },
];

describe("shortcut selectors", () => {
  it("keeps the bindings' identity across unrelated settings changes", () => {
    const store = createTestStore();
    const before = selectReaderBindings(store.getState());
    const settings = store.getState().settings;
    // The backend's reply replaces the whole slice, so `shortcuts` is a new object.
    store.dispatch(
      setSettings({
        ...settings,
        general: { ...settings.general, theme: "dark" },
        shortcuts: structuredClone(settings.shortcuts),
      }),
    );
    expect(selectReaderBindings(store.getState())).toBe(before);
  });

  it("rebuilds the bindings when a shortcut changes", () => {
    const store = createTestStore();
    const before = selectReaderBindings(store.getState());
    const settings = store.getState().settings;
    store.dispatch(
      setSettings({
        ...settings,
        shortcuts: { ...settings.shortcuts, reader: { nextPage: ["J"] } },
      }),
    );
    const after = selectReaderBindings(store.getState());
    expect(after).not.toBe(before);
    expect(after.filter((b) => b.action === "nextPage")).toEqual([
      { combo: "J", action: "nextPage" },
    ]);
  });

  it("adds the global bindings to the reader table", () => {
    const table = selectReaderBindings(createTestStore().getState());
    expect(table).toEqual(expect.arrayContaining(GLOBAL_BINDINGS));
    expect(table).toContainEqual({ combo: "Space", action: "nextPage" });
  });

  it("adds the global bindings to the side-pane table", () => {
    const table = selectSidePaneBindings(createTestStore().getState());
    expect(table).toEqual(expect.arrayContaining(GLOBAL_BINDINGS));
    expect(table).toContainEqual({ combo: "Escape", action: "returnToReader" });
  });

  it("starts the bookshelf table with the fixed Escape row", () => {
    const table = selectBookshelfBindings(createTestStore().getState());
    expect(table[0]).toEqual({ combo: "Escape", action: "returnToGrid" });
    expect(table).toContainEqual({ combo: "Ctrl+F", action: "focusSearch" });
    expect(table).toContainEqual({ combo: "L", action: "toggleReaderBookshelf" });
  });

  it("lists the settings window's commands", () => {
    const table = selectSettingsWindowBindings(createTestStore().getState());
    expect(table).toContainEqual({ combo: "Ctrl+W", action: "closeNow" });
  });
});
