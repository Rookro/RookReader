import { fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../../../i18n/config";
import { renderWithProviders } from "../../../../test/utils";
import CreateBookTagDialog, { tagColors } from "./CreateBookTagDialog";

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

    await user.click(screen.getByRole("radio", { name: i18n.t("bookshelf.tag.colors.blue") }));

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
    await user.tab();
    await user.keyboard("{ArrowRight}");
    expect(
      screen.getByRole("radio", { name: i18n.t("bookshelf.tag.colors.red-dark") }),
    ).toBeChecked();
    await user.keyboard("{Escape}");
    expect(defaultProps.onClose).toHaveBeenCalled();
    rerender(<CreateBookTagDialog {...defaultProps} open={false} />);
    rerender(<CreateBookTagDialog {...defaultProps} />);
    expect(screen.getByLabelText(i18n.t("bookshelf.tag.creation.name-placeholder"))).toHaveValue(
      "",
    );
    expect(screen.getByRole("radio", { name: i18n.t("bookshelf.tag.colors.red") })).toBeChecked();
  });

  it("ignores Esc in the name field during IME composition", () => {
    renderWithProviders(<CreateBookTagDialog {...defaultProps} />);
    const field = screen.getByLabelText(i18n.t("bookshelf.tag.creation.name-placeholder"));
    fireEvent.keyDown(field, { key: "Escape", isComposing: true });
    expect(defaultProps.onClose).not.toHaveBeenCalled();
  });

  it("names the close button", () => {
    renderWithProviders(<CreateBookTagDialog {...defaultProps} />);
    expect(screen.getByRole("button", { name: i18n.t("common.close") })).toBeInTheDocument();
  });

  it("offers the colours as one labelled radio group moved with arrows", async () => {
    renderWithProviders(<CreateBookTagDialog {...defaultProps} />);
    const group = screen.getByRole("radiogroup", {
      name: i18n.t("bookshelf.tag.creation.color-title"),
    });
    expect(within(group).getAllByRole("radio")).toHaveLength(tagColors.length);
    expect(
      within(group).getByRole("radio", { name: i18n.t("bookshelf.tag.colors.red") }),
    ).toBeChecked();
    await user.tab();
    expect(
      within(group).getByRole("radio", { name: i18n.t("bookshelf.tag.colors.red") }),
    ).toHaveFocus();
    await user.keyboard("{ArrowRight}");
    expect(
      within(group).getByRole("radio", { name: i18n.t("bookshelf.tag.colors.red-dark") }),
    ).toBeChecked();
    const preview = screen
      .getByText(i18n.t("bookshelf.tag.creation.preview-name"))
      .closest(".MuiChip-root");
    expect(preview).toHaveStyle({ backgroundColor: "#D32F2F" });
    await user.tab();
    expect(
      screen.getByRole("button", { name: i18n.t("bookshelf.tag.creation.cancel-button") }),
    ).toHaveFocus();
    await user.type(
      screen.getByLabelText(i18n.t("bookshelf.tag.creation.name-placeholder")),
      "X{Enter}",
    );
    expect(defaultProps.onCreate).toHaveBeenCalledWith("X", "#D32F2F");
  });

  it("has an English and a Japanese name for every colour", () => {
    for (const { id } of tagColors) {
      expect(i18n.exists(`bookshelf.tag.colors.${id}`, { lng: "en-US", fallbackLng: false })).toBe(
        true,
      );
      expect(i18n.exists(`bookshelf.tag.colors.${id}`, { lng: "ja-JP", fallbackLng: false })).toBe(
        true,
      );
    }
  });

  it("applies hover styles on the radio root rather than the covered swatch", () => {
    renderWithProviders(<CreateBookTagDialog {...defaultProps} />);
    const radioInput = screen.getByRole("radio", { name: i18n.t("bookshelf.tag.colors.red") });
    const radioRoot = radioInput.closest(".MuiRadio-root");
    expect(radioRoot?.querySelector(":scope > .swatch")).not.toBeNull();
    const cssText = [...document.querySelectorAll("style")]
      .map((s) => s.textContent ?? "")
      .join("\n");
    expect(cssText).toMatch(/:hover\s*>\s*\.swatch/);
  });
});
