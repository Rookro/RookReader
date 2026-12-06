import { fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../../../i18n/config";
import { renderWithProviders } from "../../../../test/utils";
import { CollectionIcons } from "../CollectionIcons";
import { CreateCollectionDialog } from "./CreateCollectionDialog";

describe("CreateCollectionDialog", () => {
  const user = userEvent.setup();

  const defaultProps = {
    open: true,
    onCreate: vi.fn(),
    onClose: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  // Verify that title and name input field are displayed correctly when the dialog is open
  it("should render correctly when open", () => {
    renderWithProviders(<CreateCollectionDialog {...defaultProps} />);

    expect(screen.getByText(i18n.t("bookshelf.collection.creation.title"))).toBeInTheDocument();
    expect(
      screen.getByLabelText(i18n.t("bookshelf.collection.creation.name-placeholder")),
    ).toBeInTheDocument();
  });

  // Verify that the create button is enabled only when a name is entered
  it("should enable create button only when name is entered", async () => {
    renderWithProviders(<CreateCollectionDialog {...defaultProps} />);

    const createButton = screen.getByText(i18n.t("bookshelf.collection.creation.creation-button"));
    expect(createButton).toBeDisabled();

    const nameInput = screen.getByLabelText(
      i18n.t("bookshelf.collection.creation.name-placeholder"),
    );
    await user.type(nameInput, "My Bookshelf");

    expect(createButton).not.toBeDisabled();
  });

  // Verify that onCreate is called with the entered name and icon info when the create button is clicked
  it("should call onCreate with name and icon when create button is clicked", async () => {
    const onCreate = vi.fn();
    renderWithProviders(<CreateCollectionDialog {...defaultProps} onCreate={onCreate} />);

    const nameInput = screen.getByLabelText(
      i18n.t("bookshelf.collection.creation.name-placeholder"),
    );
    await user.type(nameInput, "My Bookshelf");

    const createButton = screen.getByText(i18n.t("bookshelf.collection.creation.creation-button"));
    await user.click(createButton);

    expect(onCreate).toHaveBeenCalledWith("My Bookshelf", expect.any(String));
  });

  // Verify that onClose is called when the cancel button is clicked
  it("should call onClose when cancel button is clicked", async () => {
    const onClose = vi.fn();
    renderWithProviders(<CreateCollectionDialog {...defaultProps} onClose={onClose} />);

    const cancelButton = screen.getByText(i18n.t("bookshelf.collection.creation.cancel-button"));
    await user.click(cancelButton);

    expect(onClose).toHaveBeenCalled();
  });

  it("creates with Enter in the name field", async () => {
    renderWithProviders(<CreateCollectionDialog {...defaultProps} />);
    await user.type(
      screen.getByLabelText(i18n.t("bookshelf.collection.creation.name-placeholder")),
      "Comics{Enter}",
    );
    expect(defaultProps.onCreate).toHaveBeenCalledWith("Comics", "book");
    expect(defaultProps.onClose).toHaveBeenCalled();
  });

  it("does not create with Enter when the name is blank", async () => {
    renderWithProviders(<CreateCollectionDialog {...defaultProps} />);
    const field = screen.getByLabelText(i18n.t("bookshelf.collection.creation.name-placeholder"));
    await user.type(field, "   {Enter}");
    expect(defaultProps.onCreate).not.toHaveBeenCalled();
  });

  it("does not create with Enter during IME composition", async () => {
    renderWithProviders(<CreateCollectionDialog {...defaultProps} />);
    const field = screen.getByLabelText(i18n.t("bookshelf.collection.creation.name-placeholder"));
    await user.type(field, "Comics");
    fireEvent.keyDown(field, { key: "Enter", isComposing: true });
    expect(defaultProps.onCreate).not.toHaveBeenCalled();
  });

  it("clears its fields when closed with Esc", async () => {
    const { rerender } = renderWithProviders(<CreateCollectionDialog {...defaultProps} />);
    const field = screen.getByLabelText(i18n.t("bookshelf.collection.creation.name-placeholder"));
    await user.type(field, "Comics");
    await user.tab();
    await user.keyboard("{ArrowRight}");
    expect(
      screen.getByRole("radio", { name: i18n.t("bookshelf.collection.icons.menu-book") }),
    ).toBeChecked();
    await user.keyboard("{Escape}");
    expect(defaultProps.onClose).toHaveBeenCalled();
    rerender(<CreateCollectionDialog {...defaultProps} open={false} />);
    rerender(<CreateCollectionDialog {...defaultProps} />);
    expect(
      screen.getByLabelText(i18n.t("bookshelf.collection.creation.name-placeholder")),
    ).toHaveValue("");
    expect(
      screen.getByRole("radio", { name: i18n.t("bookshelf.collection.icons.book") }),
    ).toBeChecked();
  });

  it("ignores Esc in the name field during IME composition", () => {
    renderWithProviders(<CreateCollectionDialog {...defaultProps} />);
    const field = screen.getByLabelText(i18n.t("bookshelf.collection.creation.name-placeholder"));
    fireEvent.keyDown(field, { key: "Escape", isComposing: true });
    expect(defaultProps.onClose).not.toHaveBeenCalled();
  });

  it("names the close button", () => {
    renderWithProviders(<CreateCollectionDialog {...defaultProps} />);
    expect(screen.getByRole("button", { name: i18n.t("common.close") })).toBeInTheDocument();
  });

  it("offers the icons as one labelled radio group moved with arrows", async () => {
    renderWithProviders(<CreateCollectionDialog {...defaultProps} />);
    const group = screen.getByRole("radiogroup", {
      name: i18n.t("bookshelf.collection.creation.icon-selection-title"),
    });
    expect(within(group).getAllByRole("radio")).toHaveLength(CollectionIcons.length);
    expect(
      within(group).getByRole("radio", { name: i18n.t("bookshelf.collection.icons.book") }),
    ).toBeChecked();
    await user.tab();
    expect(
      within(group).getByRole("radio", { name: i18n.t("bookshelf.collection.icons.book") }),
    ).toHaveFocus();
    await user.keyboard("{ArrowRight}");
    expect(
      within(group).getByRole("radio", { name: i18n.t("bookshelf.collection.icons.menu-book") }),
    ).toBeChecked();
    await user.tab();
    expect(
      screen.getByRole("button", { name: i18n.t("bookshelf.collection.creation.cancel-button") }),
    ).toHaveFocus();
    await user.type(
      screen.getByLabelText(i18n.t("bookshelf.collection.creation.name-placeholder")),
      "X{Enter}",
    );
    expect(defaultProps.onCreate).toHaveBeenCalledWith("X", "menu-book");
  });

  it("has an English and a Japanese name for every icon", () => {
    for (const { key } of CollectionIcons) {
      expect(
        i18n.exists(`bookshelf.collection.icons.${key}`, { lng: "en-US", fallbackLng: false }),
      ).toBe(true);
      expect(
        i18n.exists(`bookshelf.collection.icons.${key}`, { lng: "ja-JP", fallbackLng: false }),
      ).toBe(true);
    }
    expect(i18n.t("bookshelf.collection.icons.bookmarks", { lng: "ja-JP" })).toBe("しおり（複数）");
  });

  it("applies hover styles on the radio root rather than the covered swatch", () => {
    renderWithProviders(<CreateCollectionDialog {...defaultProps} />);
    const radioInput = screen.getByRole("radio", {
      name: i18n.t("bookshelf.collection.icons.book"),
    });
    const radioRoot = radioInput.closest(".MuiRadio-root");
    expect(radioRoot?.querySelector(":scope > .swatch")).not.toBeNull();
    const cssText = [...document.querySelectorAll("style")]
      .map((s) => s.textContent ?? "")
      .join("\n");
    expect(cssText).toMatch(/:hover\s*>\s*\.swatch/);
  });
});
