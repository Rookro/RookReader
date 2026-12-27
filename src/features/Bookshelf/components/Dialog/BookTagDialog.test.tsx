import { fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../../../i18n/config";
import { createMockTag } from "../../../../test/factories";
import { createBasePreloadedState, renderWithProviders } from "../../../../test/utils";
import BookTagDialog, { tagColors } from "./BookTagDialog";

describe("BookTagDialog", () => {
  const user = userEvent.setup();

  const defaultProps = {
    open: true,
    onSave: vi.fn(async () => true),
    onClose: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should render dialog with title", () => {
    renderWithProviders(<BookTagDialog open={true} onSave={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText(/Create a Tag/i)).toBeInTheDocument();
  });

  it("should enable create button only when name is entered", async () => {
    renderWithProviders(<BookTagDialog open={true} onSave={vi.fn()} onClose={vi.fn()} />);

    const createButton = screen.getByRole("button", { name: /create/i });
    expect(createButton).toBeDisabled();

    const input = screen.getByLabelText(/Tag name/i);
    await user.type(input, "New Tag");

    expect(createButton).toBeEnabled();
  });

  it("should call onSave with name and selected color", async () => {
    const onSave = vi.fn(async () => true);
    const onClose = vi.fn();
    renderWithProviders(<BookTagDialog open={true} onSave={onSave} onClose={onClose} />);

    await user.type(screen.getByLabelText(/Tag name/i), "Blue Tag");

    await user.click(screen.getByRole("radio", { name: i18n.t("bookshelf.tag.colors.blue") }));

    await user.click(screen.getByRole("button", { name: /create/i }));

    expect(onSave).toHaveBeenCalledWith("Blue Tag", "#2196F3");
    expect(onClose).toHaveBeenCalled();
  });

  it("should call onClose when cancel is clicked", async () => {
    const onClose = vi.fn();
    renderWithProviders(<BookTagDialog open={true} onSave={vi.fn()} onClose={onClose} />);

    await user.click(screen.getByRole("button", { name: /cancel/i }));
    expect(onClose).toHaveBeenCalled();
  });

  it("creates with Enter in the name field", async () => {
    renderWithProviders(<BookTagDialog {...defaultProps} />);
    await user.type(
      screen.getByLabelText(i18n.t("bookshelf.tag.creation.name-placeholder")),
      "Comics{Enter}",
    );
    expect(defaultProps.onSave).toHaveBeenCalledWith("Comics", "#F44336");
    expect(defaultProps.onClose).toHaveBeenCalled();
  });

  it("does not create with Enter when the name is blank", async () => {
    renderWithProviders(<BookTagDialog {...defaultProps} />);
    const field = screen.getByLabelText(i18n.t("bookshelf.tag.creation.name-placeholder"));
    await user.type(field, "   {Enter}");
    expect(defaultProps.onSave).not.toHaveBeenCalled();
  });

  it("does not create with Enter during IME composition", async () => {
    renderWithProviders(<BookTagDialog {...defaultProps} />);
    const field = screen.getByLabelText(i18n.t("bookshelf.tag.creation.name-placeholder"));
    await user.type(field, "Comics");
    fireEvent.keyDown(field, { key: "Enter", isComposing: true });
    expect(defaultProps.onSave).not.toHaveBeenCalled();
  });

  it("clears its fields when closed with Esc", async () => {
    const { rerender } = renderWithProviders(<BookTagDialog {...defaultProps} />);
    const field = screen.getByLabelText(i18n.t("bookshelf.tag.creation.name-placeholder"));
    await user.type(field, "Comics");
    await user.tab();
    await user.keyboard("{ArrowRight}");
    expect(
      screen.getByRole("radio", { name: i18n.t("bookshelf.tag.colors.red-dark") }),
    ).toBeChecked();
    await user.keyboard("{Escape}");
    expect(defaultProps.onClose).toHaveBeenCalled();
    rerender(<BookTagDialog {...defaultProps} open={false} />);
    rerender(<BookTagDialog {...defaultProps} />);
    expect(screen.getByLabelText(i18n.t("bookshelf.tag.creation.name-placeholder"))).toHaveValue(
      "",
    );
    expect(screen.getByRole("radio", { name: i18n.t("bookshelf.tag.colors.red") })).toBeChecked();
  });

  describe("with a used name", () => {
    /** Renders the dialog over a store that holds Comics and Manga. */
    const renderWithItems = () => {
      const state = createBasePreloadedState();
      state.tag.tags = [
        createMockTag({ id: 1, name: "Comics" }),
        createMockTag({ id: 2, name: "Manga" }),
      ];
      return renderWithProviders(<BookTagDialog {...defaultProps} />, { preloadedState: state });
    };

    it("says that the name is used and does not create it", async () => {
      renderWithItems();
      const field = screen.getByLabelText(i18n.t("bookshelf.tag.creation.name-placeholder"));
      const createButton = screen.getByRole("button", { name: "Create" });

      await user.type(field, "Comics");
      expect(field).toBeInvalid();
      expect(field).toHaveAccessibleDescription("A tag with this name already exists.");
      expect(screen.getByRole("alert")).toHaveTextContent("A tag with this name already exists.");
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
    renderWithProviders(<BookTagDialog {...defaultProps} onSave={onSave} />);
    const field = screen.getByLabelText(i18n.t("bookshelf.tag.creation.name-placeholder"));
    await user.type(field, "Comics");
    await user.click(screen.getByRole("radio", { name: i18n.t("bookshelf.tag.colors.blue") }));
    await user.click(screen.getByRole("button", { name: "Create" }));

    expect(onSave).toHaveBeenCalledExactlyOnceWith("Comics", "#2196F3");
    expect(defaultProps.onClose).not.toHaveBeenCalled();
    expect(field).toHaveValue("Comics");
    expect(screen.getByRole("radio", { name: i18n.t("bookshelf.tag.colors.blue") })).toBeChecked();
  });

  it("saves the name without the spaces around it", async () => {
    renderWithProviders(<BookTagDialog {...defaultProps} />);
    await user.type(
      screen.getByLabelText(i18n.t("bookshelf.tag.creation.name-placeholder")),
      " Comics {Enter}",
    );
    expect(defaultProps.onSave).toHaveBeenCalledWith("Comics", expect.any(String));
  });

  describe("editing", () => {
    const edited = createMockTag({ id: 1, name: "Comics", colorCode: "#4CAF50" });
    const nameField = () =>
      screen.getByLabelText(i18n.t("bookshelf.tag.creation.name-placeholder"));
    const saveButton = () => screen.getByRole("button", { name: "Save" });

    /** Renders the dialog editing `item`, over a store that also holds Manga. */
    const renderEditing = (item = edited) => {
      const state = createBasePreloadedState();
      state.tag.tags = [item, createMockTag({ id: 2, name: "Manga" })];
      return renderWithProviders(<BookTagDialog {...defaultProps} tag={item} />, {
        preloadedState: state,
      });
    };

    it("starts from the values and saves the changed ones", async () => {
      renderEditing();
      expect(screen.getByRole("dialog", { name: "Edit Tag" })).toBeInTheDocument();
      expect(nameField()).toHaveValue("Comics");
      expect(
        screen.getByRole("radio", { name: i18n.t("bookshelf.tag.colors.green") }),
      ).toBeChecked();

      await user.clear(nameField());
      await user.type(nameField(), "Novels");
      await user.click(screen.getByRole("radio", { name: i18n.t("bookshelf.tag.colors.blue") }));
      await user.click(saveButton());

      expect(defaultProps.onSave).toHaveBeenCalledExactlyOnceWith("Novels", "#2196F3");
      expect(defaultProps.onClose).toHaveBeenCalledOnce();
    });

    it("keeps its own name", async () => {
      renderEditing();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      await user.click(screen.getByRole("radio", { name: i18n.t("bookshelf.tag.colors.blue") }));
      await user.click(saveButton());
      expect(defaultProps.onSave).toHaveBeenCalledExactlyOnceWith("Comics", "#2196F3");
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
      renderEditing({ ...edited, colorCode: "#123456" });
      for (const radio of screen.getAllByRole("radio")) {
        expect(radio).not.toBeChecked();
      }
      await user.type(nameField(), "2{Enter}");
      expect(defaultProps.onSave).toHaveBeenCalledExactlyOnceWith("Comics2", "#123456");
    });

    it("starts from another item at the next opening", () => {
      const { rerender } = renderEditing();
      rerender(<BookTagDialog {...defaultProps} open={false} tag={edited} />);
      rerender(
        <BookTagDialog
          {...defaultProps}
          tag={createMockTag({ id: 2, name: "Manga", colorCode: "#2196F3" })}
        />,
      );
      expect(nameField()).toHaveValue("Manga");
      expect(
        screen.getByRole("radio", { name: i18n.t("bookshelf.tag.colors.blue") }),
      ).toBeChecked();
    });
  });

  it("ignores Esc in the name field during IME composition", () => {
    renderWithProviders(<BookTagDialog {...defaultProps} />);
    const field = screen.getByLabelText(i18n.t("bookshelf.tag.creation.name-placeholder"));
    fireEvent.keyDown(field, { key: "Escape", isComposing: true });
    expect(defaultProps.onClose).not.toHaveBeenCalled();
  });

  it("names the close button", () => {
    renderWithProviders(<BookTagDialog {...defaultProps} />);
    expect(screen.getByRole("button", { name: i18n.t("common.close") })).toBeInTheDocument();
  });

  it("offers the colours as one labelled radio group moved with arrows", async () => {
    renderWithProviders(<BookTagDialog {...defaultProps} />);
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
    expect(defaultProps.onSave).toHaveBeenCalledWith("X", "#D32F2F");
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
    renderWithProviders(<BookTagDialog {...defaultProps} />);
    const radioInput = screen.getByRole("radio", { name: i18n.t("bookshelf.tag.colors.red") });
    const radioRoot = radioInput.closest(".MuiRadio-root");
    expect(radioRoot?.querySelector(":scope > .swatch")).not.toBeNull();
    const cssText = [...document.querySelectorAll("style")]
      .map((s) => s.textContent ?? "")
      .join("\n");
    expect(cssText).toMatch(/:hover\s*>\s*\.swatch/);
  });
});
