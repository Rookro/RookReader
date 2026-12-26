import { error } from "@tauri-apps/plugin-log";
import { act, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { api } from "../../../bindings/api";
import { renderWithProviders } from "../../../test/utils";
import SettingsFileNotifier from "./SettingsFileNotifier";

describe("SettingsFileNotifier", () => {
  it("tells the reader that the settings file could not be read", async () => {
    vi.mocked(api.settingsFileProblem).mockResolvedValue({ kind: "unread" });

    renderWithProviders(<SettingsFileNotifier />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("The settings file could not be read when RookReader started");
    expect(alert).toHaveTextContent("reading history off");
    expect(alert).toHaveClass("MuiAlert-colorWarning");
  });

  it("tells the reader that a damaged settings file was replaced, and where it is", async () => {
    vi.mocked(api.settingsFileProblem).mockResolvedValue({
      kind: "damaged",
      keptAs: "settings.json.broken",
    });

    renderWithProviders(<SettingsFileNotifier />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("The settings file was damaged");
    expect(alert).toHaveTextContent("Reading history is on again as well.");
    expect(alert).toHaveTextContent("The damaged file was kept as settings.json.broken.");
    expect(alert).toHaveClass("MuiAlert-colorWarning");
  });

  it("does not claim that a damaged file was kept when it was not", async () => {
    vi.mocked(api.settingsFileProblem).mockResolvedValue({ kind: "damaged", keptAs: null });

    renderWithProviders(<SettingsFileNotifier />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("The settings file was damaged");
    expect(alert).not.toHaveTextContent("kept as");
  });

  it("says nothing when the settings file was read", async () => {
    vi.mocked(api.settingsFileProblem).mockResolvedValue(null);

    renderWithProviders(<SettingsFileNotifier />);
    await waitFor(() => expect(api.settingsFileProblem).toHaveBeenCalled());
    await act(async () => {});

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("logs a failed question and says nothing", async () => {
    vi.mocked(api.settingsFileProblem).mockRejectedValue(new Error("no answer"));

    renderWithProviders(<SettingsFileNotifier />);

    await waitFor(() =>
      expect(error).toHaveBeenCalledWith("Failed to ask about the settings file: Error: no answer"),
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
