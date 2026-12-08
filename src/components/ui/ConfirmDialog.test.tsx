import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../test/utils";
import ConfirmDialog from "./ConfirmDialog";

describe("ConfirmDialog", () => {
  const user = userEvent.setup();

  const defaultProps = {
    open: true,
    title: "Delete this collection?",
    description: "This action cannot be undone.",
    confirmLabel: "Delete",
    onConfirm: vi.fn(),
    onCancel: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should render the title, description, and both buttons", () => {
    renderWithProviders(<ConfirmDialog {...defaultProps} />);

    expect(screen.getByText("Delete this collection?")).toBeInTheDocument();
    expect(screen.getByText("This action cannot be undone.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
  });

  it("should call onConfirm when the confirming button is clicked", async () => {
    renderWithProviders(<ConfirmDialog {...defaultProps} />);

    await user.click(screen.getByRole("button", { name: "Delete" }));

    expect(defaultProps.onConfirm).toHaveBeenCalledOnce();
    expect(defaultProps.onCancel).not.toHaveBeenCalled();
  });

  it("should call onCancel when the cancel button is clicked", async () => {
    renderWithProviders(<ConfirmDialog {...defaultProps} />);

    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(defaultProps.onCancel).toHaveBeenCalledOnce();
    expect(defaultProps.onConfirm).not.toHaveBeenCalled();
  });

  it("should focus cancel so an accidental Enter does not confirm", () => {
    renderWithProviders(<ConfirmDialog {...defaultProps} />);

    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
  });

  it("prevents the default of the Escape that cancels it, so the window does not act on it too", () => {
    renderWithProviders(<ConfirmDialog {...defaultProps} />);

    const esc = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    screen.getByRole("button", { name: "Cancel" }).dispatchEvent(esc);

    expect(esc.defaultPrevented).toBe(true);
    expect(defaultProps.onCancel).toHaveBeenCalledOnce();
  });

  it("should render nothing when closed", () => {
    renderWithProviders(<ConfirmDialog {...defaultProps} open={false} />);

    expect(screen.queryByText("Delete this collection?")).not.toBeInTheDocument();
  });

  it("passes disableRestoreFocus to the dialog", async () => {
    const opener = document.createElement("button");
    document.body.appendChild(opener);
    opener.focus();
    const { rerender } = renderWithProviders(
      <ConfirmDialog {...defaultProps} disableRestoreFocus />,
    );
    expect(document.activeElement).not.toBe(opener);

    rerender(<ConfirmDialog {...defaultProps} open={false} disableRestoreFocus />);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(document.activeElement).not.toBe(opener);
    opener.remove();
  });
});
