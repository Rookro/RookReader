import { debug } from "@tauri-apps/plugin-log";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../../../bindings/api";
import { mockTauri } from "../../../../../test/mocks/tauri";
import {
  createBasePreloadedState,
  mockSettingsCommands,
  renderWithProviders,
} from "../../../../../test/utils";
import FontSettings from "./FontSettings";

describe("FontSettings", () => {
  const user = userEvent.setup();

  beforeEach(() => {
    vi.clearAllMocks();
    mockSettingsCommands();
    vi.mocked(api.getFonts).mockResolvedValue(["Arial", "Times New Roman"]);
  });

  it("should load initial font settings from store", async () => {
    renderWithProviders(<FontSettings />);

    await waitFor(() => {
      expect(screen.getByRole("combobox")).toHaveValue("Default");
      // NumberSpinner has two inputs with same value, we pick the visible one
      expect(screen.getAllByDisplayValue("16")[0]).toBeInTheDocument();
    });
  });

  it("should keep the default font when the font list cannot be loaded", async () => {
    vi.mocked(api.getFonts).mockRejectedValue(new Error("no fonts"));

    renderWithProviders(<FontSettings />);

    await waitFor(() => {
      expect(debug).toHaveBeenCalledWith(expect.stringContaining("Failed to fetch fonts"));
    });
    expect(screen.getByRole("combobox")).toHaveValue("Default");
  });

  it("should update store and emit event when font is changed", async () => {
    renderWithProviders(<FontSettings />);

    await waitFor(() => expect(screen.getByRole("combobox")).toBeInTheDocument());

    const select = screen.getByRole("combobox");
    await user.click(select);

    const listbox = await screen.findByRole("listbox");
    const option = within(listbox).getByText("Arial");
    await user.click(option);

    await waitFor(() => {
      expect(mockTauri.invoke).toHaveBeenCalledWith("set_settings", {
        patch: { reader: { novel: { fontFamily: "Arial" } } },
      });
    });
  });

  it("should update store and emit event when font size is changed", async () => {
    renderWithProviders(<FontSettings />);

    const input = screen.getByRole("textbox");
    await user.clear(input);
    await user.type(input, "24");
    await user.tab();

    await waitFor(() => {
      expect(mockTauri.invoke).toHaveBeenCalledWith("set_settings", {
        patch: { reader: { novel: { fontSize: 24 } } },
      });
    });
  });

  it("logs the saved size when the font size field is cleared", async () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.reader.novel.fontSize = 20;
    renderWithProviders(<FontSettings />, { preloadedState });

    const input = screen.getByRole("textbox");
    await user.clear(input);
    await user.tab();

    await waitFor(() => {
      expect(debug).toHaveBeenCalledWith("Font size of novel reader changed: 16");
    });
  });

  it("shows the default size once a cleared font size field is saved", async () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.reader.novel.fontSize = 20;
    renderWithProviders(<FontSettings />, { preloadedState });

    const input = screen.getByRole("textbox");
    await user.clear(input);
    await user.tab();

    await waitFor(() => expect(input).toHaveValue("16"));
  });
});
