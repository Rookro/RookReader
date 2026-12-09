import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockTauri } from "../../../../../test/mocks/tauri";
import {
  createBasePreloadedState,
  mockSettingsCommands,
  renderWithProviders,
} from "../../../../../test/utils";
import type { ShortcutSettings } from "../../../../../types/AppSettings";
import ClickToTurnPagesSetting from "./ClickToTurnPagesSetting";

const BY_SIDE = {
  pageLeft: ["ArrowLeft", "MouseLeft@left"],
  pageRight: ["ArrowRight", "MouseLeft@right"],
  nextPage: ["Space", "PageDown", "ArrowDown"],
};

const stateWith = (reader: ShortcutSettings["reader"]) => {
  const preloadedState = createBasePreloadedState();
  preloadedState.settings.shortcuts.reader = reader;
  return preloadedState;
};

const choose = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
  await user.click(screen.getByRole("combobox"));
  const listbox = await screen.findByRole("listbox");
  await user.click(within(listbox).getByRole("option", { name }));
};

const setSettingsPatches = () =>
  mockTauri.invoke.mock.calls
    .filter(([command]) => command === "set_settings")
    .map(([, args]) => (args as { patch: unknown }).patch);

describe("ClickToTurnPagesSetting", () => {
  const user = userEvent.setup();

  beforeEach(() => {
    vi.clearAllMocks();
    mockSettingsCommands();
  });

  it("shows the preset the click shortcuts match", () => {
    renderWithProviders(<ClickToTurnPagesSetting />, { preloadedState: stateWith(BY_SIDE) });

    expect(screen.getByRole("combobox")).toHaveTextContent("By side of the page");
  });

  it("applies a preset without asking", async () => {
    renderWithProviders(<ClickToTurnPagesSetting />, { preloadedState: stateWith({}) });

    await choose(user, "By side of the page");

    await waitFor(() => {
      expect(mockTauri.invoke).toHaveBeenCalledWith("set_settings", {
        patch: { shortcuts: { reader: BY_SIDE } },
      });
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("keeps a modified click through By side → Anywhere → By side", async () => {
    const preloadedState = stateWith({
      ...BY_SIDE,
      toggleLoupe: ["MouseMiddle", "Ctrl+MouseLeft"],
    });
    mockSettingsCommands(preloadedState.settings, { stateful: true });
    const { store } = renderWithProviders(<ClickToTurnPagesSetting />, { preloadedState });

    await choose(user, "Anywhere");
    await waitFor(() => expect(screen.getByRole("combobox")).toHaveTextContent("Anywhere"));
    await choose(user, "By side of the page");
    await waitFor(() =>
      expect(screen.getByRole("combobox")).toHaveTextContent("By side of the page"),
    );

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(setSettingsPatches()).toEqual([
      { shortcuts: { reader: { pageLeft: null, pageRight: null, nextPage: null } } },
      { shortcuts: { reader: BY_SIDE } },
    ]);
    expect(store.getState().settings.shortcuts.reader?.toggleLoupe).toEqual([
      "MouseMiddle",
      "Ctrl+MouseLeft",
    ]);
  });

  describe("with custom clicks", () => {
    const custom = () =>
      stateWith({
        previousPage: ["Shift+Space", "PageUp", "ArrowUp"],
        toggleSidePane: ["P", "MouseRight"],
      });

    it("shows Custom", () => {
      renderWithProviders(<ClickToTurnPagesSetting />, { preloadedState: custom() });

      expect(screen.getByRole("combobox")).toHaveTextContent("Custom");
    });

    it("sends nothing when the confirm dialog is cancelled", async () => {
      renderWithProviders(<ClickToTurnPagesSetting />, { preloadedState: custom() });

      await choose(user, "Anywhere");
      const dialog = await screen.findByRole("dialog", { name: "Replace your click shortcuts?" });
      await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(setSettingsPatches()).toEqual([]);
    });

    it("replaces the clicks once confirmed", async () => {
      renderWithProviders(<ClickToTurnPagesSetting />, { preloadedState: custom() });

      await choose(user, "Anywhere");
      const dialog = await screen.findByRole("dialog", { name: "Replace your click shortcuts?" });
      expect(setSettingsPatches()).toEqual([]);
      await user.click(within(dialog).getByRole("button", { name: "Replace" }));

      await waitFor(() => {
        expect(setSettingsPatches()).toEqual([
          { shortcuts: { reader: { previousPage: null, toggleSidePane: null } } },
        ]);
      });
    });
  });
});
