import { appLogDir } from "@tauri-apps/api/path";
import { openPath } from "@tauri-apps/plugin-opener";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockTauri } from "../../../../../test/mocks/tauri";
import {
  createBasePreloadedState,
  mockSettingsCommands,
  renderWithProviders,
} from "../../../../../test/utils";
import LogLevelSetting from "./LogLevelSetting";

describe("LogLevelSetting", () => {
  const user = userEvent.setup();

  beforeEach(() => {
    vi.clearAllMocks();
    mockSettingsCommands();
  });

  it("should load initial log directory and level from store", async () => {
    vi.mocked(appLogDir).mockResolvedValue("/mock/log/dir");
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.general.log.level = "debug";

    renderWithProviders(<LogLevelSetting />, { preloadedState });

    await waitFor(() => {
      expect(screen.getByDisplayValue("/mock/log/dir")).toBeInTheDocument();
      expect(screen.getByRole("combobox")).toHaveTextContent(/Debug/i);
    });
  });

  it("should open log directory when folder button is clicked", async () => {
    vi.mocked(appLogDir).mockResolvedValue("/mock/log/dir");
    renderWithProviders(<LogLevelSetting />);

    await waitFor(() => expect(screen.getByRole("button")).toBeInTheDocument());
    const folderButton = screen.getByRole("button");
    await user.click(folderButton);

    await waitFor(() => {
      expect(openPath).toHaveBeenCalledWith("/mock/log/dir");
    });
  });

  it("should update store when log level is changed", async () => {
    renderWithProviders(<LogLevelSetting />);

    await waitFor(() => expect(screen.getByRole("combobox")).toBeInTheDocument());

    const select = screen.getByRole("combobox");
    await user.click(select);

    const listbox = await screen.findByRole("listbox");
    const errorOption = within(listbox).getByText(/Error/i);
    await user.click(errorOption);

    await waitFor(() => {
      expect(mockTauri.invoke).toHaveBeenCalledWith("set_settings", {
        patch: { general: { log: { level: "error" } } },
      });
    });
  });

  it("names the log directory and its button", () => {
    renderWithProviders(<LogLevelSetting />);

    expect(screen.getByRole("textbox", { name: "Log directory" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open log folder" })).toBeInTheDocument();
  });
});
