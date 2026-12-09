import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockTauri } from "../../../../test/mocks/tauri";
import {
  createBasePreloadedState,
  deepMergeSettings,
  deferred,
  mockSettingsCommands,
  renderWithProviders,
} from "../../../../test/utils";
import type { AppSettings, ShortcutSettings } from "../../../../types/AppSettings";
import { ErrorCode } from "../../../../types/Error";
import { RESET_ALL_PATCH } from "../../../Shortcuts/shortcuts";
import { defaultSettings } from "../../settingsStore";
import ShortcutsSettings from "./ShortcutsSettings";

const withShortcuts = (shortcuts: Partial<ShortcutSettings>): AppSettings => ({
  ...structuredClone(defaultSettings),
  shortcuts: { ...structuredClone(defaultSettings.shortcuts), ...shortcuts },
});

const renderTab = (settings: AppSettings = structuredClone(defaultSettings)) => {
  const preloadedState = createBasePreloadedState();
  preloadedState.settings = settings;
  return renderWithProviders(<ShortcutsSettings />, { preloadedState });
};

const row = (command: string) => {
  const li = screen.getByText(command, { selector: ".MuiListItemText-primary" }).closest("li");
  if (!li) {
    throw new Error(`no row for ${command}`);
  }
  return li;
};
const chip = (command: string, key: string) =>
  within(row(command)).getByRole("button", { name: key });
const addButton = (command: string) =>
  screen.getByRole("button", { name: `Add a shortcut for ${command}` });
const resetButton = (command: string) =>
  screen.getByRole("button", { name: `Reset ${command} to its default` });
const resetAllButton = () => screen.getByRole("button", { name: "Reset all" });

const setSettingsPatches = () =>
  mockTauri.invoke.mock.calls
    .filter(([command]) => command === "set_settings")
    .map(([, args]) => (args as { patch: unknown }).patch);

describe("ShortcutsSettings", () => {
  const user = userEvent.setup();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders the six groups in order", () => {
    mockSettingsCommands();
    renderTab();
    const names = screen
      .getAllByRole("list")
      .map(
        (list) => document.getElementById(list.getAttribute("aria-labelledby") ?? "")?.textContent,
      );
    expect(names).toEqual([
      "Page turning",
      "Reader",
      "Side pane",
      "Bookshelf",
      "Everywhere",
      "Settings window",
    ]);
    expect(screen.getByText("while the focus is in the side pane")).toBeInTheDocument();
    expect(screen.getByText("the reader, the side pane and the bookshelf")).toBeInTheDocument();
  });

  it("shows each command's bindings as chips", () => {
    mockSettingsCommands();
    renderTab();
    const nextPage = row("Next page");
    expect(within(nextPage).getByRole("button", { name: "Space" })).toBeInTheDocument();
    expect(within(nextPage).getByRole("button", { name: "Page Down" })).toBeInTheDocument();
    expect(within(nextPage).getByRole("button", { name: "↓" })).toBeInTheDocument();
    expect(within(nextPage).getByRole("button", { name: "Left click" })).toBeInTheDocument();
    expect(within(row("Parent folder (File Navigator)")).getByText("Not set")).toBeInTheDocument();
  });

  it("removes chips with × and moves focus to the next chip, the previous one, then +", async () => {
    mockSettingsCommands(defaultSettings, { stateful: true });
    const { store } = renderTab();

    await user.click(within(chip("Next page", "Space")).getByTestId("CancelIcon"));
    await waitFor(() => expect(chip("Next page", "Page Down")).toHaveFocus());

    await user.click(within(chip("Next page", "Left click")).getByTestId("CancelIcon"));
    await waitFor(() => expect(chip("Next page", "↓")).toHaveFocus());

    await user.click(within(chip("Next page", "↓")).getByTestId("CancelIcon"));
    await waitFor(() => expect(chip("Next page", "Page Down")).toHaveFocus());

    await user.click(within(chip("Next page", "Page Down")).getByTestId("CancelIcon"));
    await waitFor(() => expect(addButton("Next page")).toHaveFocus());

    expect(setSettingsPatches().at(-1)).toEqual({ shortcuts: { reader: { nextPage: [] } } });
    expect(store.getState().settings.shortcuts.reader?.nextPage).toEqual([]);
    expect(within(row("Next page")).getByText("Not set")).toBeInTheDocument();
  });

  it("removes a chip with the Delete key", async () => {
    mockSettingsCommands();
    renderTab();
    chip("Toggle bookmark", "B").focus();
    await user.keyboard("{Delete}");
    await waitFor(() => expect(addButton("Toggle bookmark")).toHaveFocus());
    expect(setSettingsPatches()).toEqual([{ shortcuts: { reader: { toggleBookmark: [] } } }]);
  });

  it("disables ↺ and Reset all at the defaults", () => {
    mockSettingsCommands();
    renderTab();
    expect(resetButton("Next page")).toBeDisabled();
    expect(resetAllButton()).toBeDisabled();
  });

  it("resets a command without a conflict at once and focuses +", async () => {
    const settings = withShortcuts({ reader: { nextPage: ["J"] } });
    mockSettingsCommands(settings);
    renderTab(settings);
    expect(resetAllButton()).toBeEnabled();

    await user.click(resetButton("Next page"));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(setSettingsPatches()).toEqual([{ shortcuts: { reader: { nextPage: null } } }]);
    await waitFor(() => expect(addButton("Next page")).toHaveFocus());
    expect(chip("Next page", "Space")).toBeInTheDocument();
  });

  it("asks before taking a default back from the command that holds it", async () => {
    const settings = withShortcuts({
      reader: { nextPage: ["J"], toggleBookmark: ["B", "Space"] },
    });
    mockSettingsCommands(settings);
    renderTab(settings);

    await user.click(resetButton("Next page"));
    const dialog = screen.getByRole("dialog", { name: "Reset Next page?" });
    expect(within(dialog).getByText(/Reader: Toggle bookmark/)).toBeInTheDocument();
    expect(setSettingsPatches()).toEqual([]);

    await user.click(within(dialog).getByRole("button", { name: "Reset" }));
    await waitFor(() => expect(addButton("Next page")).toHaveFocus());
    expect(setSettingsPatches()).toEqual([
      { shortcuts: { reader: { toggleBookmark: null, nextPage: null } } },
    ]);
  });

  it("asks before taking both halves back when resetting under By side of the page", async () => {
    const settings = withShortcuts({
      reader: {
        pageLeft: ["ArrowLeft", "MouseLeft@left"],
        pageRight: ["ArrowRight", "MouseLeft@right"],
        nextPage: ["Space", "PageDown", "ArrowDown"],
      },
    });
    mockSettingsCommands(settings);
    renderTab(settings);

    await user.click(resetButton("Next page"));
    const dialog = screen.getByRole("dialog", { name: "Reset Next page?" });
    expect(within(dialog).getByText(/Page turning: Turn page left/)).toBeInTheDocument();
    expect(within(dialog).getByText(/Page turning: Turn page right/)).toBeInTheDocument();
    expect(setSettingsPatches()).toEqual([]);

    await user.click(within(dialog).getByRole("button", { name: "Reset" }));
    await waitFor(() =>
      expect(setSettingsPatches()).toEqual([
        { shortcuts: { reader: { pageLeft: null, pageRight: null, nextPage: null } } },
      ]),
    );
  });

  it("resets everything after asking and focuses the first row's +", async () => {
    const settings = withShortcuts({ reader: { nextPage: ["J"] } });
    mockSettingsCommands(settings);
    renderTab(settings);

    await user.click(resetAllButton());
    const dialog = screen.getByRole("dialog", { name: "Reset all shortcuts?" });
    expect(setSettingsPatches()).toEqual([]);
    await user.click(within(dialog).getByRole("button", { name: "Reset all" }));

    await waitFor(() => expect(addButton("Turn page left")).toHaveFocus());
    expect(setSettingsPatches()).toEqual([{ shortcuts: RESET_ALL_PATCH }]);
  });

  it("disables ×, +, ↺ and Reset all while a patch is pending", async () => {
    const settings = withShortcuts({ reader: { toggleBookmark: ["B", "J"] } });
    const response = deferred<AppSettings>();
    mockTauri.invoke.mockImplementation((command: string) =>
      command === "set_settings" ? response.promise : Promise.resolve(undefined),
    );
    renderTab(settings);

    await user.click(within(chip("Toggle bookmark", "J")).getByTestId("CancelIcon"));

    await waitFor(() => expect(resetAllButton()).toBeDisabled());
    expect(chip("Next page", "Space")).toHaveAttribute("aria-disabled", "true");
    for (const button of screen.getAllByRole("button", { name: /^Add a shortcut for / })) {
      expect(button).toBeDisabled();
    }
    for (const button of screen.getAllByRole("button", { name: /^Reset .* to its default$/ })) {
      expect(button).toBeDisabled();
    }

    response.resolve(
      deepMergeSettings(settings, { shortcuts: { reader: { toggleBookmark: null } } }),
    );
    await waitFor(() => expect(addButton("Next page")).toBeEnabled());
    expect(chip("Next page", "Space")).not.toHaveAttribute("aria-disabled");
  });

  it("queues an error for a rejected patch and keeps the store's state", async () => {
    mockTauri.invoke.mockImplementation((command: string) =>
      command === "set_settings"
        ? Promise.reject({ code: ErrorCode.settings, message: "rejected" })
        : Promise.resolve(undefined),
    );
    const { store } = renderTab();

    await user.click(within(chip("Next page", "Space")).getByTestId("CancelIcon"));

    await waitFor(() =>
      expect(store.getState().errorNotification.pending).toEqual([
        { context: "settings-save", code: ErrorCode.settings },
      ]),
    );
    await waitFor(() => expect(chip("Next page", "Space")).toHaveFocus());
    expect(chip("Next page", "Page Down")).toBeInTheDocument();
    expect(store.getState().settings.shortcuts).toEqual(defaultSettings.shortcuts);
  });

  it("keeps two sequential edits on one row", async () => {
    mockSettingsCommands(defaultSettings, { stateful: true });
    const { store } = renderTab();

    // The first edit also takes F6 from Next area, which the second patch does not mention.
    for (const { key, button } of [
      { key: "F6", button: "Move" },
      { key: "j", button: "Save" },
    ]) {
      await user.click(addButton("Toggle bookmark"));
      const dialog = screen.getByRole("dialog");
      fireEvent.keyDown(within(dialog).getByRole("group"), { key });
      await user.click(within(dialog).getByRole("button", { name: button }));
      await waitFor(() => expect(addButton("Toggle bookmark")).toHaveFocus());
    }

    expect(setSettingsPatches()).toEqual([
      { shortcuts: { global: { nextArea: [] }, reader: { toggleBookmark: ["B", "F6"] } } },
      { shortcuts: { reader: { toggleBookmark: ["B", "F6", "J"] } } },
    ]);
    const shortcuts = store.getState().settings.shortcuts;
    expect(shortcuts.reader?.toggleBookmark).toEqual(["B", "F6", "J"]);
    expect(shortcuts.global?.nextArea).toEqual([]);
    expect(within(row("Next area")).getByText("Not set")).toBeInTheDocument();
  });
});
