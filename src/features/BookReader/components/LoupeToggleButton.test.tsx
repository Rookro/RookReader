import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Profiler } from "react";
import { describe, expect, it, vi } from "vitest";
import { createBasePreloadedState, renderWithProviders } from "../../../test/utils";
import { type ReaderState, setImageIndex } from "../slice";
import LoupeToggleButton from "./LoupeToggleButton";

const renderButton = (reader: Partial<ReaderState> = {}, binding = ["M"]) => {
  const preloadedState = createBasePreloadedState();
  preloadedState.settings.shortcuts.reader.toggleLoupe = binding;
  Object.assign(preloadedState.reader, { entries: ["1.jpg", "2.jpg"], ...reader });
  const onRender = vi.fn();
  const { store } = renderWithProviders(
    <Profiler id="button" onRender={onRender}>
      <LoupeToggleButton />
    </Profiler>,
    { preloadedState },
  );
  return { store, onRender, button: screen.getByRole("button", { name: "Toggle the loupe" }) };
};

describe("LoupeToggleButton", () => {
  const user = userEvent.setup();

  it("switches the loupe on and off, and tells which", async () => {
    const { store, button } = renderButton();
    expect(button).toHaveAttribute("aria-pressed", "false");

    await user.click(button);
    expect(store.getState().reader.isLoupeEnabled).toBe(true);
    expect(button).toHaveAttribute("aria-pressed", "true");

    await user.click(button);
    expect(store.getState().reader.isLoupeEnabled).toBe(false);
  });

  it("tells its key", async () => {
    const { button } = renderButton();
    expect(button).toHaveAttribute("aria-keyshortcuts", "M");
    await user.hover(button);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Toggle the loupe (M)");
  });

  it("tells its mouse button", async () => {
    const { button } = renderButton({}, ["MouseMiddle"]);
    expect(button).not.toHaveAttribute("aria-keyshortcuts");
    await user.hover(button);
    expect(await screen.findByRole("tooltip")).toHaveTextContent(/^Toggle the loupe \(.+\)$/);
  });

  it.each([
    ["in a novel", { isNovel: true }, "Toggle the loupe"],
    ["without pages", { entries: [] }, "Toggle the loupe (M)"],
  ])("is disabled %s", async (_, reader, tooltip) => {
    const { button } = renderButton(reader);
    expect(button).toBeDisabled();
    expect(button).not.toHaveAttribute("aria-keyshortcuts");
    await user.hover(button.parentElement as HTMLElement);
    expect((await screen.findByRole("tooltip")).textContent).toBe(tooltip);
  });

  it("does not render for a page turn", () => {
    const { store, onRender } = renderButton();
    onRender.mockClear();
    act(() => {
      store.dispatch(setImageIndex(1));
    });
    expect(onRender).not.toHaveBeenCalled();
  });
});
