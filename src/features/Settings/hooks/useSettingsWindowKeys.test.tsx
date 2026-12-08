import { getCurrentWindow } from "@tauri-apps/api/window";
import { fireEvent, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createBasePreloadedState, renderWithProviders } from "../../../test/utils";
import { useSettingsWindowKeys } from "./useSettingsWindowKeys";

const close = vi.fn(() => Promise.resolve());

function Harness({ stepTab }: { stepTab: (step: 1 | -1) => void }) {
  useSettingsWindowKeys(stepTab);
  return (
    <>
      <button type="button">button</button>
      <input type="checkbox" role="switch" aria-checked="false" aria-label="switch" />
    </>
  );
}

const render = (stepTab = vi.fn(), nextTab = ["Ctrl+Tab"], closeCombos = ["Escape"]) => {
  const preloadedState = createBasePreloadedState();
  preloadedState.settings.shortcuts.settingsWindow = {
    ...preloadedState.settings.shortcuts.settingsWindow,
    nextTab,
    close: closeCombos,
  };
  renderWithProviders(<Harness stepTab={stepTab} />, { preloadedState });
  return stepTab;
};

describe("useSettingsWindowKeys", () => {
  beforeEach(() => {
    close.mockClear();
    vi.mocked(getCurrentWindow).mockReturnValue({ close } as unknown as ReturnType<
      typeof getCurrentWindow
    >);
  });

  it("follows the bindings in the store", () => {
    const stepTab = render(vi.fn(), ["Ctrl+J"]);
    fireEvent.keyDown(window, { key: "Tab", ctrlKey: true });
    expect(stepTab).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "j", ctrlKey: true });
    expect(stepTab).toHaveBeenCalledWith(1);
  });

  it("leaves bare Space and Enter to a focused button and bare Space to a switch", () => {
    render(vi.fn(), ["Ctrl+Tab"], ["Space", "Enter"]);
    const button = screen.getByRole("button");
    button.focus();
    fireEvent.keyDown(button, { key: "Enter" });
    fireEvent.keyDown(button, { key: " " });
    const sw = screen.getByRole("switch");
    sw.focus();
    fireEvent.keyDown(sw, { key: " " });
    expect(close).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: " " });
    expect(close).toHaveBeenCalledOnce();
  });
});
