import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../../../i18n/config";
import { renderWithProviders } from "../../../../test/utils";
import CreateBookTagDialog from "./CreateBookTagDialog";

describe("CreateBookTagDialog", () => {
  const user = userEvent.setup();

  const defaultProps = {
    open: true,
    onCreate: vi.fn(),
    onClose: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should render dialog with title", () => {
    renderWithProviders(<CreateBookTagDialog open={true} onCreate={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText(/Create a Tag/i)).toBeInTheDocument();
  });

  it("should enable create button only when name is entered", async () => {
    renderWithProviders(<CreateBookTagDialog open={true} onCreate={vi.fn()} onClose={vi.fn()} />);

    const createButton = screen.getByRole("button", { name: /create/i });
    expect(createButton).toBeDisabled();

    const input = screen.getByLabelText(/Tag name/i);
    await user.type(input, "New Tag");

    expect(createButton).toBeEnabled();
  });

  it("should call onCreate with name and selected color", async () => {
    const onCreate = vi.fn();
    const onClose = vi.fn();
    renderWithProviders(<CreateBookTagDialog open={true} onCreate={onCreate} onClose={onClose} />);

    await user.type(screen.getByLabelText(/Tag name/i), "Blue Tag");

    // In MUI Dialog, we have:
    // 1 close icon button
    // 40 color icon buttons
    // 2 action buttons (cancel, create)
    const buttons = screen.getAllByRole("button");
    // The 11th color button (index 1 + 10 = 11) is Blue 500
    await user.click(buttons[11]);

    await user.click(screen.getByRole("button", { name: /create/i }));

    expect(onCreate).toHaveBeenCalledWith("Blue Tag", "#2196F3");
    expect(onClose).toHaveBeenCalled();
  });

  it("should call onClose when cancel is clicked", async () => {
    const onClose = vi.fn();
    renderWithProviders(<CreateBookTagDialog open={true} onCreate={vi.fn()} onClose={onClose} />);

    await user.click(screen.getByRole("button", { name: /cancel/i }));
    expect(onClose).toHaveBeenCalled();
  });

  it("creates with Enter in the name field", async () => {
    renderWithProviders(<CreateBookTagDialog {...defaultProps} />);
    await user.type(
      screen.getByLabelText(i18n.t("bookshelf.tag.creation.name-placeholder")),
      "Comics{Enter}",
    );
    expect(defaultProps.onCreate).toHaveBeenCalledWith("Comics", "#F44336");
    expect(defaultProps.onClose).toHaveBeenCalled();
  });

  it("does not create with Enter when the name is blank", async () => {
    renderWithProviders(<CreateBookTagDialog {...defaultProps} />);
    const field = screen.getByLabelText(i18n.t("bookshelf.tag.creation.name-placeholder"));
    await user.type(field, "   {Enter}");
    expect(defaultProps.onCreate).not.toHaveBeenCalled();
  });

  it("does not create with Enter during IME composition", async () => {
    renderWithProviders(<CreateBookTagDialog {...defaultProps} />);
    const field = screen.getByLabelText(i18n.t("bookshelf.tag.creation.name-placeholder"));
    await user.type(field, "Comics");
    fireEvent.keyDown(field, { key: "Enter", isComposing: true });
    expect(defaultProps.onCreate).not.toHaveBeenCalled();
  });

  it("clears its fields when closed with Esc", async () => {
    const { rerender } = renderWithProviders(<CreateBookTagDialog {...defaultProps} />);
    const field = screen.getByLabelText(i18n.t("bookshelf.tag.creation.name-placeholder"));
    await user.type(field, "Comics");
    await user.keyboard("{Escape}");
    expect(defaultProps.onClose).toHaveBeenCalled();
    rerender(<CreateBookTagDialog {...defaultProps} open={false} />);
    rerender(<CreateBookTagDialog {...defaultProps} />);
    expect(screen.getByLabelText(i18n.t("bookshelf.tag.creation.name-placeholder"))).toHaveValue("");
  });

  it("names the close button", () => {
    renderWithProviders(<CreateBookTagDialog {...defaultProps} />);
    expect(screen.getByRole("button", { name: i18n.t("common.close") })).toBeInTheDocument();
  });
});
