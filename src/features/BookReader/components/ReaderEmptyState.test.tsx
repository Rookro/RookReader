import { open } from "@tauri-apps/plugin-dialog";
import { error } from "@tauri-apps/plugin-log";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../bindings/api";
import { createBasePreloadedState, renderWithProviders } from "../../../test/utils";
import ReaderEmptyState from "./ReaderEmptyState";

vi.mock("@tauri-apps/plugin-dialog", () => ({ open: vi.fn() }));

const renderEmpty = () =>
  renderWithProviders(<ReaderEmptyState />, { preloadedState: createBasePreloadedState() });

describe("ReaderEmptyState", () => {
  const user = userEvent.setup();
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ["Open file", false, "C:\\books\\a.zip"],
    ["Open folder", true, "C:\\books\\Vol 1"],
  ])("%s opens what is chosen in the system's dialog", async (name, directory, path) => {
    vi.mocked(open).mockResolvedValueOnce(path);
    const { store } = renderEmpty();

    await user.click(screen.getByRole("button", { name }));

    expect(open).toHaveBeenCalledExactlyOnceWith({ multiple: false, directory });
    await waitFor(() => expect(api.openBook).toHaveBeenCalledExactlyOnceWith(path));
    expect(store.getState().reader.origin).toBeNull();
  });

  it("opens nothing when the dialog is closed", async () => {
    vi.mocked(open).mockResolvedValueOnce(null);
    const { store } = renderEmpty();

    await user.click(screen.getByRole("button", { name: "Open file" }));

    await waitFor(() => expect(open).toHaveBeenCalled());
    expect(api.openBook).not.toHaveBeenCalled();
    expect(store.getState().reader.history).toEqual([]);
  });

  it("logs a dialog that cannot be opened", async () => {
    vi.mocked(open).mockRejectedValueOnce(new Error("no portal"));
    renderEmpty();

    await user.click(screen.getByRole("button", { name: "Open folder" }));

    await waitFor(() => expect(error).toHaveBeenCalledWith(expect.stringContaining("no portal")));
    expect(api.openBook).not.toHaveBeenCalled();
  });

  it.each([
    ["the mouse", 1, false],
    ["the keyboard", 0, true],
  ])("goes to the bookshelf, and tells it of %s", (_, detail, enteredByKeyboard) => {
    const { store } = renderEmpty();

    fireEvent.click(screen.getByRole("button", { name: "Move to Bookshelf" }), { detail });

    expect(store.getState().view).toMatchObject({ activeView: "bookshelf", enteredByKeyboard });
  });

  it("tells about dropping and the formats", () => {
    renderEmpty();
    expect(screen.getByText("You can also drop a file or folder here.")).toBeInTheDocument();
    expect(
      screen.getByText("Supported formats: zip / cbz, rar / cbr, pdf, epub, image folders"),
    ).toBeInTheDocument();
  });
});
