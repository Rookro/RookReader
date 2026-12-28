import { getName, getVersion } from "@tauri-apps/api/app";
import { openUrl } from "@tauri-apps/plugin-opener";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../../../bindings/api";
import { renderWithProviders } from "../../../../../test/utils";
import About from "./About";

vi.mock("@tauri-apps/plugin-updater", () => ({ check: vi.fn() }));

describe("About", () => {
  const user = userEvent.setup();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should render app name and version correctly", async () => {
    vi.mocked(getName).mockResolvedValue("Test Reader");
    vi.mocked(getVersion).mockResolvedValue("2.0.0");

    renderWithProviders(<About />);

    await waitFor(() => {
      expect(screen.getByText("Test Reader")).toBeInTheDocument();
      expect(screen.getByText("Version 2.0.0")).toBeInTheDocument();
    });
  });

  it("should open project page when link is clicked", async () => {
    renderWithProviders(<About />);

    await waitFor(() => expect(screen.getByText("Project page")).toBeInTheDocument());

    const projectLink = screen.getByText("Project page").closest("button");
    if (projectLink) {
      await user.click(projectLink);
    }

    expect(openUrl).toHaveBeenCalledWith("https://github.com/Rookro/RookReader");
  });

  it("opens the dialog with the release page when the app cannot install updates", async () => {
    vi.mocked(api.canInstallUpdates).mockResolvedValueOnce(false);
    vi.mocked(check).mockResolvedValueOnce({ version: "2.0.0" } as unknown as Update);
    renderWithProviders(<About />);

    await user.click(screen.getByRole("button", { name: "Check for updates" }));

    expect(await screen.findByRole("button", { name: "Open Release Page" })).toBeInTheDocument();
  });
});
