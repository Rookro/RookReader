import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { createBasePreloadedState, renderWithProviders } from "../../../test/utils";
import FullscreenButton from "./FullscreenButton";

describe("FullscreenButton", () => {
  it("turns full screen on and off, and is named after what it does", async () => {
    const user = userEvent.setup();
    const { store } = renderWithProviders(<FullscreenButton />);

    await user.click(screen.getByRole("button", { name: "Full screen" }));
    await waitFor(() => expect(store.getState().view.isFullscreen).toBe(true));

    await user.click(screen.getByRole("button", { name: "Exit full screen" }));
    await waitFor(() => expect(store.getState().view.isFullscreen).toBe(false));
  });

  it("shows its key in the tooltip", async () => {
    const user = userEvent.setup();
    renderWithProviders(<FullscreenButton />);
    const button = screen.getByRole("button", { name: "Full screen" });

    expect(button).toHaveAttribute("aria-keyshortcuts", "F11");
    await user.hover(button);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Full screen (F11)");
  });

  it("names no key when the command has none", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.shortcuts.global = { toggleFullscreen: [] };
    renderWithProviders(<FullscreenButton />, { preloadedState });

    expect(screen.getByRole("button", { name: "Full screen" })).not.toHaveAttribute(
      "aria-keyshortcuts",
    );
  });
});
