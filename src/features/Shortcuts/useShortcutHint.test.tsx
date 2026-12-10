import { within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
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
  const { container } = renderWithProviders(
    <Hint shortcut={{ scope: "global", command: "openSettings" }} />,
    { preloadedState: state },
  );
  return within(container).getByRole("status").textContent;
};

describe("useShortcutHint", () => {
  it("names the first binding in the tooltip and gives its ARIA form", () => {
    expect(hintFor(["Ctrl+,", "F2"])).toBe("Settings (Ctrl+,)|Control+,");
  });

  it("skips mouse buttons for aria but not for the tooltip", () => {
    expect(hintFor(["MouseBack", "F2"])).toBe("Settings (Mouse Back)|F2");
    expect(hintFor(["MouseBack"])).toBe("Settings (Mouse Back)|none");
  });

  it("leaves clicks out of the tooltip", () => {
    const hint = (combos: string[]) => {
      const state = createBasePreloadedState();
      state.settings.shortcuts.reader = { nextPage: combos };
      const { container } = renderWithProviders(
        <Hint shortcut={{ scope: "reader", command: "nextPage" }} />,
        { preloadedState: state },
      );
      return within(container).getByRole("status").textContent;
    };
    expect(hint(["MouseLeft", "B"])).toBe("Settings (B)|B");
    expect(hint(["MouseLeft"])).toBe("Settings|none");
  });

  it("skips a binding that does not parse", () => {
    expect(hintFor(["Ctrl+", "F2"])).toBe("Settings (F2)|F2");
  });

  it("leaves the label alone and gives no aria when the command is unbound", () => {
    expect(hintFor([])).toBe("Settings|none");
  });
});
