import { homeDir, join } from "@tauri-apps/api/path";
import * as dialog from "@tauri-apps/plugin-dialog";
import { error } from "@tauri-apps/plugin-log";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockTauri } from "../../../../../test/mocks/tauri";
import {
  createBasePreloadedState,
  mockSettingsCommands,
  renderWithProviders,
} from "../../../../../test/utils";
import { commitPendingEdit } from "../../../pendingEdits";
import { setSettings } from "../../../slice";
import HomeDirSetting from "./HomeDirSetting";

describe("HomeDirSetting", () => {
  const user = userEvent.setup();

  beforeEach(() => {
    vi.clearAllMocks();
    mockSettingsCommands();
    vi.mocked(homeDir).mockResolvedValue("/default/home");
  });

  it("should load initial home directory from store", async () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.fileNavigator.homeDirectory = "/saved/path";

    renderWithProviders(<HomeDirSetting />, { preloadedState });

    await waitFor(() => {
      expect(screen.getByDisplayValue("/saved/path")).toBeInTheDocument();
    });
  });

  it("should fallback to system home dir if store path is empty", async () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.fileNavigator.homeDirectory = "";

    renderWithProviders(<HomeDirSetting />, { preloadedState });

    await waitFor(() => {
      expect(homeDir).toHaveBeenCalled();
      expect(screen.getByDisplayValue("/default/home")).toBeInTheDocument();
    });
  });

  it("should update store when text input changes", async () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.fileNavigator.homeDirectory = "/saved/path";

    renderWithProviders(<HomeDirSetting />, { preloadedState });

    const input = await screen.findByDisplayValue("/saved/path");
    await user.clear(input);
    await user.type(input, "/manual/path");
    await user.tab(); // Blur trigger

    expect(mockTauri.invoke).toHaveBeenCalledWith("set_settings", {
      patch: { fileNavigator: { homeDirectory: "/manual/path" } },
    });
  });

  it("should not update store if text input has not changed", async () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.fileNavigator.homeDirectory = "/saved/path";

    renderWithProviders(<HomeDirSetting />, { preloadedState });

    const input = await screen.findByDisplayValue("/saved/path");
    await user.click(input);
    await user.tab(); // Blur trigger

    expect(mockTauri.invoke).not.toHaveBeenCalledWith("set_settings", expect.anything());
  });

  it("should open dialog and update store when folder button is clicked", async () => {
    vi.mocked(dialog.open).mockResolvedValue("/picked/path");
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.fileNavigator.homeDirectory = "/saved/path";

    renderWithProviders(<HomeDirSetting />, { preloadedState });

    const folderButton = screen.getByRole("button");
    await user.click(folderButton);

    expect(dialog.open).toHaveBeenCalledWith({ multiple: false, directory: true });

    await waitFor(() => {
      expect(mockTauri.invoke).toHaveBeenCalledWith("set_settings", {
        patch: { fileNavigator: { homeDirectory: "/picked/path" } },
      });
      expect(screen.getByDisplayValue("/picked/path")).toBeInTheDocument();
    });
  });

  it("should do nothing when folder picker is cancelled", async () => {
    vi.mocked(dialog.open).mockResolvedValue(null);
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.fileNavigator.homeDirectory = "/saved/path";

    renderWithProviders(<HomeDirSetting />, { preloadedState });

    const folderButton = screen.getByRole("button");
    await user.click(folderButton);

    expect(dialog.open).toHaveBeenCalled();
    expect(mockTauri.invoke).not.toHaveBeenCalledWith("set_settings", expect.anything());
    expect(screen.getByDisplayValue("/saved/path")).toBeInTheDocument();
  });

  it("should log error when folder picker fails", async () => {
    vi.mocked(dialog.open).mockRejectedValue(new Error("Picker failed"));
    const preloadedState = createBasePreloadedState();

    renderWithProviders(<HomeDirSetting />, { preloadedState });

    const folderButton = screen.getByRole("button");
    await user.click(folderButton);

    await waitFor(() => {
      expect(error).toHaveBeenCalledWith(expect.stringContaining("Picker failed"));
    });
  });

  it("should stop propagation on context menu", async () => {
    const preloadedState = createBasePreloadedState();
    renderWithProviders(<HomeDirSetting />, { preloadedState });

    const input = screen.getByRole("textbox");
    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    vi.spyOn(event, "stopPropagation");

    fireEvent(input, event);

    expect(event.stopPropagation).toHaveBeenCalled();
  });

  describe("pending edits", () => {
    it("commits a typed path, saves settings and keeps focus on the same input", async () => {
      const preloadedState = createBasePreloadedState();
      preloadedState.settings.fileNavigator.homeDirectory = "/saved/path";

      renderWithProviders(<HomeDirSetting />, { preloadedState });

      const input = await screen.findByDisplayValue("/saved/path");
      await user.clear(input);
      await user.type(input, "/new/path");

      let committed = false;
      act(() => {
        committed = commitPendingEdit(input);
      });
      expect(committed).toBe(true);
      await waitFor(() => {
        expect(mockTauri.invoke).toHaveBeenCalledWith("set_settings", {
          patch: { fileNavigator: { homeDirectory: "/new/path" } },
        });
      });
      expect(document.activeElement).toBe(input);
      expect(commitPendingEdit(input)).toBe(false);
    });

    it("reverts an empty field without saving", async () => {
      const preloadedState = createBasePreloadedState();
      preloadedState.settings.fileNavigator.homeDirectory = "/saved/path";

      renderWithProviders(<HomeDirSetting />, { preloadedState });

      const input = await screen.findByDisplayValue("/saved/path");
      await user.clear(input);

      let committed = false;
      act(() => {
        committed = commitPendingEdit(input);
      });
      expect(committed).toBe(true);
      expect(input).toHaveValue("/saved/path");
      expect(mockTauri.invoke).not.toHaveBeenCalledWith("set_settings", expect.anything());
      expect(commitPendingEdit(input)).toBe(false);
    });

    it("returns false when unchanged", async () => {
      const preloadedState = createBasePreloadedState();
      preloadedState.settings.fileNavigator.homeDirectory = "/saved/path";

      renderWithProviders(<HomeDirSetting />, { preloadedState });

      const input = await screen.findByDisplayValue("/saved/path");
      expect(commitPendingEdit(input)).toBe(false);
    });

    it("reverts an empty field on blur without saving", async () => {
      const preloadedState = createBasePreloadedState();
      preloadedState.settings.fileNavigator.homeDirectory = "/saved/path";

      renderWithProviders(<HomeDirSetting />, { preloadedState });

      const input = await screen.findByDisplayValue("/saved/path");
      await user.clear(input);
      await user.tab();

      await waitFor(() => {
        expect(input).toHaveValue("/saved/path");
      });
      expect(mockTauri.invoke).not.toHaveBeenCalledWith("set_settings", expect.anything());
    });
  });

  describe("full paths only", () => {
    const message = '"Home folder" must be a full path.';

    const renderSaved = async () => {
      const preloadedState = createBasePreloadedState();
      preloadedState.settings.fileNavigator.homeDirectory = "/saved/path";
      const { store } = renderWithProviders(<HomeDirSetting />, { preloadedState });
      return { store, input: await screen.findByDisplayValue("/saved/path") };
    };

    const type = async (input: HTMLElement, text: string) => {
      await user.clear(input);
      await user.type(input, text);
    };

    const renderRefused = async () => {
      const rendered = await renderSaved();
      await type(rendered.input, "books{Enter}");
      expect(await screen.findByText(message)).toBeInTheDocument();
      return rendered;
    };

    const saves = () =>
      mockTauri.invoke.mock.calls.filter(([command]) => command === "set_settings");

    it.each(["{Enter}", "{Tab}"])("refuses a path that is not full on %s", async (key) => {
      const { input } = await renderSaved();

      await type(input, "books");
      await user.keyboard(key);

      expect(await screen.findByText(message)).toBeInTheDocument();
      expect(input).toHaveValue("books");
      expect(input).toHaveAttribute("aria-invalid", "true");
      expect(saves()).toEqual([]);
    });

    it("saves the tidied path", async () => {
      const { input } = await renderSaved();
      vi.mocked(join).mockResolvedValueOnce("/new/path");

      await type(input, "/new/x/../path");
      await user.tab();

      await waitFor(() => expect(input).toHaveValue("/new/path"));
      expect(saves()).toEqual([
        ["set_settings", { patch: { fileNavigator: { homeDirectory: "/new/path" } } }],
      ]);
    });

    it("counts a refused path as a pending edit only once", async () => {
      const { input } = await renderSaved();
      await type(input, "books");

      expect(commitPendingEdit(input)).toBe(true);
      expect(await screen.findByText(message)).toBeInTheDocument();
      expect(commitPendingEdit(input)).toBe(false);
      expect(input).toHaveValue("books");
    });

    it("clears the message when a full path is saved", async () => {
      const { input } = await renderRefused();

      await type(input, "/new/path{Enter}");

      await waitFor(() => expect(screen.queryByText(message)).not.toBeInTheDocument());
      expect(saves()).toHaveLength(1);
    });

    it.each(["{Enter}", "/saved/path{Enter}"])(
      "clears the message and saves nothing when the refused path is replaced by %s",
      async (text) => {
        const { input } = await renderRefused();

        await type(input, text);

        await waitFor(() => expect(screen.queryByText(message)).not.toBeInTheDocument());
        expect(input).toHaveValue("/saved/path");
        expect(saves()).toEqual([]);
      },
    );

    it("describes the path box by the message", async () => {
      const { input } = await renderRefused();

      expect(input).toBeInvalid();
      expect(input).toHaveAccessibleDescription(message);
    });

    it("clears the message when a folder is picked, even the saved one", async () => {
      vi.mocked(dialog.open).mockResolvedValue("/saved/path");
      const { input } = await renderRefused();

      await user.click(screen.getByRole("button"));

      await waitFor(() => expect(input).toHaveValue("/saved/path"));
      expect(screen.queryByText(message)).not.toBeInTheDocument();
    });

    it("clears the message when the setting changes elsewhere", async () => {
      const { store, input } = await renderRefused();

      const { settings } = store.getState();
      act(() => {
        store.dispatch(
          setSettings({
            ...settings,
            fileNavigator: { ...settings.fileNavigator, homeDirectory: "/other/path" },
          }),
        );
      });

      expect(input).toHaveValue("/other/path");
      expect(screen.queryByText(message)).not.toBeInTheDocument();
    });
  });

  it("shows a home directory changed elsewhere", async () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.fileNavigator.homeDirectory = "/saved/path";
    const { store } = renderWithProviders(<HomeDirSetting />, { preloadedState });
    await screen.findByDisplayValue("/saved/path");

    const settings = store.getState().settings;
    act(() => {
      store.dispatch(
        setSettings({
          ...settings,
          fileNavigator: { ...settings.fileNavigator, homeDirectory: "/other/path" },
        }),
      );
    });

    expect(await screen.findByDisplayValue("/other/path")).toBeInTheDocument();
  });

  it("names the path box and the folder button", () => {
    renderWithProviders(<HomeDirSetting />);

    expect(screen.getByRole("textbox", { name: "Home folder" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Choose the home folder" })).toBeInTheDocument();
  });
});
