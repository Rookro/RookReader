import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createBasePreloadedState, renderWithProviders } from "../../test/utils";
import type { ShortcutRef } from "./shortcuts";
import { useShortcutHint } from "./useShortcutHint";

function Hint({ shortcut }: { shortcut: ShortcutRef }) {
  const { tooltip, aria } = useShortcutHint(shortcut);
  return <output>{`${tooltip("Settings")}|${aria ?? "none"}`}</output>;
}

const hintFor = (combos: string[]) => {
  const state = createBasePreloadedState();
  state.settings.shortcuts.global = { openSettings: combos };
  renderWithProviders(<Hint shortcut={{ scope: "global", command: "openSettings" }} />, {
    preloadedState: state,
  });
  return screen.getByRole("status").textContent;
};

describe("useShortcutHint", () => {
  afterEach(cleanup);

  it("names the first binding in the tooltip and gives its ARIA form", () => {
    expect(hintFor(["Ctrl+,", "F2"])).toBe("Settings (Ctrl+,)|Control+,");
  });

  it("skips mouse buttons for aria but not for the tooltip", () => {
    expect(hintFor(["MouseBack", "F2"])).toBe("Settings (Back button)|F2");
    cleanup();
    expect(hintFor(["MouseBack"])).toBe("Settings (Back button)|none");
  });

  it("leaves the label alone and gives no aria when the command is unbound", () => {
    expect(hintFor([])).toBe("Settings|none");
  });
});
