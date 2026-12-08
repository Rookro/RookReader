import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createBasePreloadedState, renderWithProviders } from "../../test/utils";
import type { ShortcutRef } from "./shortcuts";
import { useShortcutHint } from "./useShortcutHint";

function Hint({ shortcut }: { shortcut: ShortcutRef }) {
  const { key, aria } = useShortcutHint(shortcut);
  return <output>{`${key ?? "none"}|${aria ?? "none"}`}</output>;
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

  it("returns the display name and the ARIA form of the first binding", () => {
    expect(hintFor(["Ctrl+,", "F2"])).toBe("Ctrl+,|Control+,");
  });

  it("skips mouse buttons for aria but not for the display name", () => {
    expect(hintFor(["MouseBack", "F2"])).toBe("Back button|F2");
    cleanup();
    expect(hintFor(["MouseBack"])).toBe("Back button|none");
  });

  it("returns undefined for both when the command is unbound", () => {
    expect(hintFor([])).toBe("none|none");
  });
});
