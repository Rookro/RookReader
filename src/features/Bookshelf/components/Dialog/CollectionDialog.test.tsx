import { fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../../../i18n/config";
import { createMockCollection } from "../../../../test/factories";
import { createBasePreloadedState, renderWithProviders } from "../../../../test/utils";
import { CollectionIcons } from "../CollectionIcons";
import { CollectionDialog } from "./CollectionDialog";

describe("CollectionDialog", () => {
  const user = userEvent.setup();

  const defaultProps = {
    open: true,
    onSave: vi.fn(async () => true),
    onClose: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  // Verify that title and name input field are displayed correctly when the dialog is open
  it("should render correctly when open", () => {
    renderWithProviders(<CollectionDialog {...defaultProps} />);

    expect(screen.getByText(i18n.t("bookshelf.collection.creation.title"))).toBeInTheDocument();
    expect(
      screen.getByLabelText(i18n.t("bookshelf.collection.creation.name-placeholder")),
    ).toBeInTheDocument();
  });

  // Verify that the create button is enabled only when a name is entered
  it("should enable create button only when name is entered", async () => {
    renderWithProviders(<CollectionDialog {...defaultProps} />);

    const createButton = screen.getByText(i18n.t("bookshelf.collection.creation.creation-button"));
    expect(createButton).toBeDisabled();

    const nameInput = screen.getByLabelText(
      i18n.t("bookshelf.collection.creation.name-placeholder"),
    );
    await user.type(nameInput, "My Bookshelf");

    expect(createButton).not.toBeDisabled();
  });

  // Verify that onSave is called with the entered name and icon info when the create button is clicked
  it("should call onSave with name and icon when create button is clicked", async () => {
    const onSave = vi.fn(async () => true);
    renderWithProviders(<CollectionDialog {...defaultProps} onSave={onSave} />);

    const nameInput = screen.getByLabelText(
      i18n.t("bookshelf.collection.creation.name-placeholder"),
    );
    await user.type(nameInput, "My Bookshelf");

    const createButton = screen.getByText(i18n.t("bookshelf.collection.creation.creation-button"));
    await user.click(createButton);

    expect(onSave).toHaveBeenCalledWith("My Bookshelf", expect.any(String));
  });

  // Verify that onClose is called when the cancel button is clicked
  it("should call onClose when cancel button is clicked", async () => {
    const onClose = vi.fn();
    renderWithProviders(<CollectionDialog {...defaultProps} onClose={onClose} />);

    const cancelButton = screen.getByText(i18n.t("bookshelf.collection.creation.cancel-button"));
    await user.click(cancelButton);

    expect(onClose).toHaveBeenCalled();
  });

  it("creates with Enter in the name field", async () => {
    renderWithProviders(<CollectionDialog {...defaultProps} />);
    await user.type(
      screen.getByLabelText(i18n.t("bookshelf.collection.creation.name-placeholder")),
      "Comics{Enter}",
    );
    expect(defaultProps.onSave).toHaveBeenCalledWith("Comics", "book");
    expect(defaultProps.onClose).toHaveBeenCalled();
  });

  it("does not create with Enter when the name is blank", async () => {
    renderWithProviders(<CollectionDialog {...defaultProps} />);
    const field = screen.getByLabelText(i18n.t("bookshelf.collection.creation.name-placeholder"));
    await user.type(field, "   {Enter}");
    expect(defaultProps.onSave).not.toHaveBeenCalled();
  });

  it("does not create with Enter during IME composition", async () => {
    renderWithProviders(<CollectionDialog {...defaultProps} />);
    const field = screen.getByLabelText(i18n.t("bookshelf.collection.creation.name-placeholder"));
    await user.type(field, "Comics");
    fireEvent.keyDown(field, { key: "Enter", isComposing: true });
    expect(defaultProps.onSave).not.toHaveBeenCalled();
  });

  it("clears its fields when closed with Esc", async () => {
    const { rerender } = renderWithProviders(<CollectionDialog {...defaultProps} />);
    const field = screen.getByLabelText(i18n.t("bookshelf.collection.creation.name-placeholder"));
    await user.type(field, "Comics");
    await user.tab();
    await user.keyboard("{ArrowRight}");
    expect(
      screen.getByRole("radio", { name: i18n.t("bookshelf.collection.icons.menu-book") }),
    ).toBeChecked();
    await user.keyboard("{Escape}");
    expect(defaultProps.onClose).toHaveBeenCalled();
    rerender(<CollectionDialog {...defaultProps} open={false} />);
    rerender(<CollectionDialog {...defaultProps} />);
    expect(
      screen.getByLabelText(i18n.t("bookshelf.collection.creation.name-placeholder")),
    ).toHaveValue("");
    expect(
      screen.getByRole("radio", { name: i18n.t("bookshelf.collection.icons.book") }),
    ).toBeChecked();
  });

  describe("with a used name", () => {
    /** Renders the dialog over a store that holds Comics and Manga. */
    const renderWithItems = () => {
      const state = createBasePreloadedState();
      state.collection.collections = [
        createMockCollection({ id: 1, name: "Comics" }),
        createMockCollection({ id: 2, name: "Manga" }),
      ];
      return renderWithProviders(<CollectionDialog {...defaultProps} />, { preloadedState: state });
    };

    it("says that the name is used and does not create it", async () => {
      renderWithItems();
      const field = screen.getByLabelText(i18n.t("bookshelf.collection.creation.name-placeholder"));
      const createButton = screen.getByRole("button", { name: "Create" });

      await user.type(field, "Comics");
      expect(field).toBeInvalid();
      expect(field).toHaveAccessibleDescription("A collection with this name already exists.");
      expect(screen.getByRole("alert")).toHaveTextContent(
        "A collection with this name already exists.",
      );
      expect(createButton).toBeDisabled();
      await user.keyboard("{Enter}");
      expect(defaultProps.onSave).not.toHaveBeenCalled();

      await user.type(field, "2");
      expect(field).toBeValid();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(createButton).toBeEnabled();
    });
  });

  it("stays open with its contents when saving fails", async () => {
    const onSave = vi.fn(async () => false);
    renderWithProviders(<CollectionDialog {...defaultProps} onSave={onSave} />);
    const field = screen.getByLabelText(i18n.t("bookshelf.collection.creation.name-placeholder"));
    await user.type(field, "Comics");
    await user.click(
      screen.getByRole("radio", { name: i18n.t("bookshelf.collection.icons.folder") }),
    );
    await user.click(screen.getByRole("button", { name: "Create" }));

    expect(onSave).toHaveBeenCalledExactlyOnceWith("Comics", "folder");
    expect(defaultProps.onClose).not.toHaveBeenCalled();
    expect(field).toHaveValue("Comics");
    expect(
      screen.getByRole("radio", { name: i18n.t("bookshelf.collection.icons.folder") }),
    ).toBeChecked();
  });

  it("saves the name without the spaces around it", async () => {
    renderWithProviders(<CollectionDialog {...defaultProps} />);
    await user.type(
      screen.getByLabelText(i18n.t("bookshelf.collection.creation.name-placeholder")),
      " Comics {Enter}",
    );
    expect(defaultProps.onSave).toHaveBeenCalledWith("Comics", expect.any(String));
  });

  describe("editing", () => {
    const edited = createMockCollection({ id: 1, name: "Comics", iconId: "folder" });
    const nameField = () =>
      screen.getByLabelText(i18n.t("bookshelf.collection.creation.name-placeholder"));
    const saveButton = () => screen.getByRole("button", { name: "Save" });

    /** Renders the dialog editing `item`, over a store that also holds Manga. */
    const renderEditing = (item = edited) => {
      const state = createBasePreloadedState();
      state.collection.collections = [item, createMockCollection({ id: 2, name: "Manga" })];
      return renderWithProviders(<CollectionDialog {...defaultProps} collection={item} />, {
        preloadedState: state,
      });
    };

    it("starts from the values and saves the changed ones", async () => {
      renderEditing();
      expect(screen.getByRole("dialog", { name: "Edit Collection" })).toBeInTheDocument();
      expect(nameField()).toHaveValue("Comics");
      expect(
        screen.getByRole("radio", { name: i18n.t("bookshelf.collection.icons.folder") }),
      ).toBeChecked();

      await user.clear(nameField());
      await user.type(nameField(), "Novels");
      await user.click(
        screen.getByRole("radio", { name: i18n.t("bookshelf.collection.icons.archive") }),
      );
      await user.click(saveButton());

      expect(defaultProps.onSave).toHaveBeenCalledExactlyOnceWith("Novels", "archive");
      expect(defaultProps.onClose).toHaveBeenCalledOnce();
    });

    it("keeps its own name", async () => {
      renderEditing();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      await user.click(
        screen.getByRole("radio", { name: i18n.t("bookshelf.collection.icons.archive") }),
      );
      await user.click(saveButton());
      expect(defaultProps.onSave).toHaveBeenCalledExactlyOnceWith("Comics", "archive");
    });

    it("refuses the name of another one", async () => {
      renderEditing();
      await user.clear(nameField());
      await user.type(nameField(), "Manga{Enter}");
      expect(screen.getByRole("alert")).toBeInTheDocument();
      expect(saveButton()).toBeDisabled();
      expect(defaultProps.onSave).not.toHaveBeenCalled();
    });

    it("closes without a save when nothing changed", async () => {
      renderEditing();
      await user.click(saveButton());
      expect(defaultProps.onClose).toHaveBeenCalledOnce();
      expect(defaultProps.onSave).not.toHaveBeenCalled();
    });

    it("keeps a value that is not offered", async () => {
      renderEditing({ ...edited, iconId: "unknown-icon" });
      for (const radio of screen.getAllByRole("radio")) {
        expect(radio).not.toBeChecked();
      }
      await user.type(nameField(), "2{Enter}");
      expect(defaultProps.onSave).toHaveBeenCalledExactlyOnceWith("Comics2", "unknown-icon");
    });

    it("starts from another item at the next opening", () => {
      const { rerender } = renderEditing();
      rerender(<CollectionDialog {...defaultProps} open={false} collection={edited} />);
      rerender(
        <CollectionDialog
          {...defaultProps}
          collection={createMockCollection({ id: 2, name: "Manga", iconId: "archive" })}
        />,
      );
      expect(nameField()).toHaveValue("Manga");
      expect(
        screen.getByRole("radio", { name: i18n.t("bookshelf.collection.icons.archive") }),
      ).toBeChecked();
    });
  });

  it("ignores Esc in the name field during IME composition", () => {
    renderWithProviders(<CollectionDialog {...defaultProps} />);
    const field = screen.getByLabelText(i18n.t("bookshelf.collection.creation.name-placeholder"));
    fireEvent.keyDown(field, { key: "Escape", isComposing: true });
    expect(defaultProps.onClose).not.toHaveBeenCalled();
  });

  it("names the close button", () => {
    renderWithProviders(<CollectionDialog {...defaultProps} />);
    expect(screen.getByRole("button", { name: i18n.t("common.close") })).toBeInTheDocument();
  });

  it("offers the icons as one labelled radio group moved with arrows", async () => {
    renderWithProviders(<CollectionDialog {...defaultProps} />);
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
    expect(defaultProps.onSave).toHaveBeenCalledWith("X", "menu-book");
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
    renderWithProviders(<CollectionDialog {...defaultProps} />);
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
