import { openPath } from "@tauri-apps/plugin-opener";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { JSX } from "react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import i18n from "../../../i18n/config";
import WindowErrorBoundary from "./WindowErrorBoundary";

const Broken = (): JSX.Element => {
  throw new Error("boom");
};

const brokenWindow = (
  <WindowErrorBoundary name="main window">
    <Broken />
  </WindowErrorBoundary>
);

// Rendered without the app's providers: they are inside the part that failed.
describe("WindowErrorBoundary", () => {
  const user = userEvent.setup();

  beforeEach(async () => {
    await i18n.changeLanguage("en-US");
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    return () => consoleError.mockRestore();
  });

  it("shows a message without the theme, the store or the i18n provider", () => {
    render(brokenWindow);

    expect(screen.getByRole("alert")).toHaveTextContent("This window could not be shown.");
    expect(screen.getByRole("button", { name: "Reload" })).toBeInTheDocument();
  });

  it("opens the log folder", async () => {
    render(brokenWindow);

    await user.click(screen.getByRole("button", { name: "Open log folder" }));

    await waitFor(() => expect(openPath).toHaveBeenCalledWith("/mock/logs"));
  });

  it("reloads the window", async () => {
    render(brokenWindow);
    const reload = vi.fn();
    vi.stubGlobal("location", { reload });
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });

    await user.click(screen.getByRole("button", { name: "Reload" }));

    expect(reload).toHaveBeenCalledOnce();
  });

  it("keeps React Router's own error page away", async () => {
    render(<RouterProvider router={createMemoryRouter([{ path: "/", element: brokenWindow }])} />);

    expect(await screen.findByText("This window could not be shown.")).toBeInTheDocument();
    expect(screen.queryByText("Unexpected Application Error!")).not.toBeInTheDocument();
  });
});
