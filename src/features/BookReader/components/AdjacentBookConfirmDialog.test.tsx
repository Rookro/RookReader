import { createEvent, fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/utils";
import type { Direction } from "../utils/AdjacentBookResolver";
import AdjacentBookConfirmDialog, { type AdjacentBookRequest } from "./AdjacentBookConfirmDialog";

const plainNext: AdjacentBookRequest = { title: "Volume 2", direction: "next", fromSeries: false };

describe("AdjacentBookConfirmDialog", () => {
  const user = userEvent.setup();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders the title of the book to open", () => {
    renderWithProviders(
      <AdjacentBookConfirmDialog request={plainNext} onConfirm={vi.fn()} onCancel={vi.fn()} />,
    );

    expect(screen.getByText("Volume 2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
  });

  // A page key held at the end of the book is still down when the dialog appears.
  it.each(["Open", "Cancel"])("ignores a key held down on %s", (name) => {
    renderWithProviders(
      <AdjacentBookConfirmDialog request={plainNext} onConfirm={vi.fn()} onCancel={vi.fn()} />,
    );
    const button = screen.getByRole("button", { name });
    const press = (repeat: boolean, key = " ") => {
      const event = createEvent.keyDown(button, { key, repeat });
      fireEvent(button, event);
      return event.defaultPrevented;
    };

    expect(press(true)).toBe(true);
    expect(press(true, "Enter")).toBe(true);
    expect(press(false)).toBe(false);
    expect(press(true, "Tab")).toBe(false);
  });

  it("does not render content when closed", () => {
    renderWithProviders(
      <AdjacentBookConfirmDialog request={null} onConfirm={vi.fn()} onCancel={vi.fn()} />,
    );

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it.each<[Direction, string]>([
    ["next", "Open next book"],
    ["previous", "Open previous book"],
  ])("titles the dialog by direction (%s)", (direction, name) => {
    renderWithProviders(
      <AdjacentBookConfirmDialog
        request={{ ...plainNext, direction }}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    expect(screen.getByRole("dialog", { name })).toBeInTheDocument();
  });

  it.each<[Direction, string]>([
    ["next", "Open the next volume in the series: Volume 2?"],
    ["previous", "Open the previous volume in the series: Volume 2?"],
  ])("names the series volume in the body (%s)", (direction, body) => {
    renderWithProviders(
      <AdjacentBookConfirmDialog
        request={{ title: "Volume 2", direction, fromSeries: true }}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    expect(screen.getByRole("dialog")).toHaveTextContent(body);
  });

  it("keeps the plain body for a book not from a series", () => {
    renderWithProviders(
      <AdjacentBookConfirmDialog request={plainNext} onConfirm={vi.fn()} onCancel={vi.fn()} />,
    );

    expect(screen.getByRole("dialog")).toHaveTextContent("Open Volume 2?");
  });

  it("keeps the last request while it closes", () => {
    const { rerender } = renderWithProviders(
      <AdjacentBookConfirmDialog
        request={{ title: "Volume 1", direction: "previous", fromSeries: true }}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    rerender(<AdjacentBookConfirmDialog request={null} onConfirm={vi.fn()} onCancel={vi.fn()} />);

    // The exit transition is still running, so the dialog is still mounted.
    expect(screen.getByText("Open previous book")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { hidden: true })).toHaveTextContent(
      "Open the previous volume in the series: Volume 1?",
    );
  });

  it("calls onConfirm when Open is clicked", async () => {
    const onConfirm = vi.fn();
    renderWithProviders(
      <AdjacentBookConfirmDialog request={plainNext} onConfirm={onConfirm} onCancel={vi.fn()} />,
    );

    await user.click(screen.getByRole("button", { name: "Open" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("calls onCancel when Cancel is clicked", async () => {
    const onCancel = vi.fn();
    renderWithProviders(
      <AdjacentBookConfirmDialog request={plainNext} onConfirm={vi.fn()} onCancel={onCancel} />,
    );

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
