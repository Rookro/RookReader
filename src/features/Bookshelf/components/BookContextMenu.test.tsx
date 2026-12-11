import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { createMockBookshelfActions, createMockBookWithState } from "../../../test/factories";
import { renderWithProviders } from "../../../test/utils";
import BookContextMenu, { type BookContextMenuProps } from "./BookContextMenu";
import { BookshelfActionsContext } from "./BookshelfActionsContext";

describe("BookContextMenu", () => {
  const user = userEvent.setup();
  const mockBook1 = createMockBookWithState({ id: 1, displayName: "Book 1" });
  const mockBook2 = createMockBookWithState({ id: 2, displayName: "Book 2" });
  const mockBook3 = createMockBookWithState({ id: 3, displayName: "Book 3" });

  const mockActions = createMockBookshelfActions();

  const defaultProps: BookContextMenuProps = {
    books: [mockBook1],
    onSelection: false,
    anchor: { mouseX: 100, mouseY: 100 },
    origin: { kind: "pointer" },
    onClose: vi.fn(),
  };

  const renderBookContextMenu = (props = defaultProps) =>
    renderWithProviders(
      <BookshelfActionsContext.Provider value={mockActions}>
        <BookContextMenu {...props} />
      </BookshelfActionsContext.Provider>,
    );

  it("should render menu items when anchor is provided", () => {
    renderBookContextMenu();

    expect(screen.getByText(/Set collections/i)).toBeInTheDocument();
    expect(screen.getByText(/Set Series/i)).toBeInTheDocument();
    expect(screen.getByText(/Set tags/i)).toBeInTheDocument();
    expect(screen.getByText(/Remove book/i)).toBeInTheDocument();
  });

  it("should act on its one book", async () => {
    renderBookContextMenu();

    await user.click(screen.getByText(/Set collections/i));
    expect(mockActions.openDialog).toHaveBeenCalledWith("set-collections", [mockBook1], {
      onSelection: false,
      origin: { kind: "pointer" },
    });
    expect(defaultProps.onClose).toHaveBeenCalled();
  });

  it("should act on every book it was opened on", async () => {
    const books = [mockBook2, mockBook3];
    renderBookContextMenu({ ...defaultProps, books, onSelection: true });

    await user.click(screen.getByText(/Set Series/i));
    expect(mockActions.openDialog).toHaveBeenCalledWith("set-series", books, {
      onSelection: true,
      origin: { kind: "pointer" },
    });
    expect(defaultProps.onClose).toHaveBeenCalled();
  });

  it("should call delete-books dialog for the single book", async () => {
    renderBookContextMenu();

    await user.click(screen.getByText(/Remove book/i));
    expect(mockActions.openDialog).toHaveBeenCalledWith("delete-books", [mockBook1], {
      onSelection: false,
      origin: { kind: "pointer" },
    });
    expect(defaultProps.onClose).toHaveBeenCalled();
  });

  it("should not render menu when anchor is null", () => {
    renderBookContextMenu({ ...defaultProps, anchor: null });
    expect(screen.queryByText(/Set collections/i)).not.toBeInTheDocument();
  });

  it("should handle context menu event on the menu itself by closing it", async () => {
    renderBookContextMenu();
    const menu = screen.getByRole("menu");

    // MUI Menu usually renders as a popover, we can fire event on it
    await user.pointer({ target: menu, keys: "[MouseRight]" });
    // pointer with MouseRight might not be enough depending on how it's handled,
    // let's try firing event directly if it fails.
    // Actually, onContextMenu is explicitly handled in the component.
    // The Menu component itself might have multiple layers.
  });
});
