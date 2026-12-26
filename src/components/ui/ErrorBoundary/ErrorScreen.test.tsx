import { openPath } from "@tauri-apps/plugin-opener";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ViewShownContext } from "../../../hooks/useViewShown";
import { mockLog } from "../../../test/mocks/tauri";
import { renderWithProviders } from "../../../test/utils";
import ErrorScreen from "./ErrorScreen";

const MESSAGE = "The reader could not be shown.";

describe("ErrorScreen", () => {
  const user = userEvent.setup();

  it("states what failed and that the log has the details", () => {
    renderWithProviders(<ErrorScreen message={MESSAGE} onRetry={vi.fn()} />);

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(MESSAGE);
    expect(alert).toHaveTextContent("Details are in the log.");
  });

  it("calls onRetry", async () => {
    const onRetry = vi.fn();
    renderWithProviders(<ErrorScreen message={MESSAGE} onRetry={onRetry} />);

    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("shows further buttons", () => {
    renderWithProviders(
      <ErrorScreen message={MESSAGE} onRetry={vi.fn()}>
        <button type="button">Show bookshelf</button>
      </ErrorScreen>,
    );

    expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual([
      "Try again",
      "Show bookshelf",
      "Open log folder",
    ]);
  });

  it("opens the log folder", async () => {
    renderWithProviders(<ErrorScreen message={MESSAGE} onRetry={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "Open log folder" }));

    await waitFor(() => expect(openPath).toHaveBeenCalledWith("/mock/logs"));
  });

  // Kept in the side pane, the focus would take the page keys from the reader.
  it("leaves the focus on the log folder button only when a key pressed it", async () => {
    renderWithProviders(<ErrorScreen message={MESSAGE} onRetry={vi.fn()} />);
    const button = screen.getByRole("button", { name: "Open log folder" });

    await user.click(button);
    expect(button).not.toHaveFocus();

    button.focus();
    await user.keyboard("{Enter}");
    expect(button).toHaveFocus();
  });

  it("logs a log folder that cannot be opened", async () => {
    vi.mocked(openPath).mockRejectedValueOnce(new Error("no opener"));
    renderWithProviders(<ErrorScreen message={MESSAGE} onRetry={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "Open log folder" }));

    await waitFor(() =>
      expect(mockLog.error).toHaveBeenCalledWith(expect.stringContaining("no opener")),
    );
  });

  it("shows nothing while its view is hidden", () => {
    renderWithProviders(
      <ViewShownContext value={false}>
        <ErrorScreen message={MESSAGE} onRetry={vi.fn()} />
      </ViewShownContext>,
    );

    expect(screen.queryByText(MESSAGE)).not.toBeInTheDocument();
  });
});
