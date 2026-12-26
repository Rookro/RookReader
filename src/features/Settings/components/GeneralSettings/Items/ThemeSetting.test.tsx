import { app } from "@tauri-apps/api";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockTauri } from "../../../../../test/mocks/tauri";
import {
  createBasePreloadedState,
  mockSettingsCommands,
  renderWithProviders,
} from "../../../../../test/utils";
import ThemeSetting from "./ThemeSetting";

describe("ThemeSetting", () => {
  const user = userEvent.setup();

  beforeEach(() => {
    vi.clearAllMocks();
    mockSettingsCommands();
  });

  it("should load initial theme from store", async () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.general.theme = "dark";

    renderWithProviders(<ThemeSetting />, { preloadedState });

    await waitFor(() => {
      // Check if Dark button is selected (aria-pressed is common for ToggleButton)
      const darkButton = screen.getByRole("button", { name: /dark/i });
      expect(darkButton).toHaveAttribute("aria-pressed", "true");
    });
  });

  it("should update theme and store when a button is clicked", async () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.general.theme = "system";

    renderWithProviders(<ThemeSetting />, { preloadedState });

    const lightButton = screen.getByRole("button", { name: /light/i });
    await user.click(lightButton);

    await waitFor(() => {
      expect(mockTauri.invoke).toHaveBeenCalledWith("set_settings", {
        patch: { general: { theme: "light" } },
      });
      expect(app.setTheme).toHaveBeenCalledWith("light");
      expect(lightButton).toHaveAttribute("aria-pressed", "true");
    });
  });

  it("names the group of buttons", () => {
    renderWithProviders(<ThemeSetting />);

    expect(screen.getByRole("group", { name: "Theme" })).toBeInTheDocument();
  });
});
