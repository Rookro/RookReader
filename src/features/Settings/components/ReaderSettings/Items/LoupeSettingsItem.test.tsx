import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockTauri } from "../../../../../test/mocks/tauri";
import {
  createBasePreloadedState,
  mockSettingsCommands,
  renderWithProviders,
} from "../../../../../test/utils";
import LoupeSettingsItem from "./LoupeSettingsItem";

describe("LoupeSettingsItem", () => {
  const user = userEvent.setup();

  beforeEach(() => {
    vi.clearAllMocks();
    mockSettingsCommands();
  });

  it("should load initial state from settingsStore", async () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.reader.comic.loupe = { zoom: 2.5, radius: 200 };

    renderWithProviders(<LoupeSettingsItem />, { preloadedState });

    await waitFor(() => {
      const numericInputs = screen
        .getAllByRole("textbox")
        .filter((el) => el.getAttribute("inputmode") === "numeric");
      expect(numericInputs).toHaveLength(2);
      expect(numericInputs[0]).toHaveValue("2.5");
      expect(numericInputs[1]).toHaveValue("200");
    });

    // The toggle key moved to the Shortcuts tab.
    expect(screen.getAllByRole("textbox")).toHaveLength(2);
  });

  it("should update store and emit event when zoom is changed", async () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.reader.comic.loupe = { zoom: 2.0, radius: 150 };

    const { store } = renderWithProviders(<LoupeSettingsItem />, { preloadedState });

    const textboxes = await screen.findAllByRole("textbox");
    const zoomInput = textboxes.filter((el) => el.getAttribute("inputmode") === "numeric")[0];

    await user.clear(zoomInput);
    await user.type(zoomInput, "3.5");
    await user.keyboard("{Enter}");
    zoomInput.blur();

    await waitFor(() => {
      expect(store.getState().settings.reader.comic.loupe.zoom).toBe(3.5);
      expect(mockTauri.invoke).toHaveBeenCalledWith("set_settings", {
        patch: { reader: { comic: { loupe: { zoom: 3.5 } } } },
      });
    });
  });

  it("should update store and emit event when radius is changed", async () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.reader.comic.loupe = { zoom: 2.0, radius: 150 };

    const { store } = renderWithProviders(<LoupeSettingsItem />, { preloadedState });

    const textboxes = await screen.findAllByRole("textbox");
    const radiusInput = textboxes.filter((el) => el.getAttribute("inputmode") === "numeric")[1];

    await user.clear(radiusInput);
    await user.type(radiusInput, "250");
    await user.keyboard("{Enter}");
    radiusInput.blur();

    await waitFor(() => {
      expect(store.getState().settings.reader.comic.loupe.radius).toBe(250);
      expect(mockTauri.invoke).toHaveBeenCalledWith("set_settings", {
        patch: { reader: { comic: { loupe: { radius: 250 } } } },
      });
    });
  });

  it("saves the default radius when the radius field is cleared", async () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.reader.comic.loupe = { zoom: 2.0, radius: 250 };

    renderWithProviders(<LoupeSettingsItem />, { preloadedState });

    const textboxes = await screen.findAllByRole("textbox");
    const radiusInput = textboxes.filter((el) => el.getAttribute("inputmode") === "numeric")[1];

    await user.clear(radiusInput);
    radiusInput.blur();

    await waitFor(() => {
      expect(mockTauri.invoke).toHaveBeenCalledWith("set_settings", {
        patch: { reader: { comic: { loupe: { radius: 200 } } } },
      });
    });
  });
});
