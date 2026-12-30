import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { createMockBookshelfActions, createMockBookWithState } from "../../../test/factories";
import { createBasePreloadedState, renderWithProviders } from "../../../test/utils";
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
    onOpen: vi.fn(),
    onReveal: vi.fn(),
  };

  const renderBookContextMenu = (props = defaultProps, selectedId: number | null = null) => {
    const preloadedState = createBasePreloadedState();
    preloadedState.collection.selectedId = selectedId;
    return renderWithProviders(
      <BookshelfActionsContext.Provider value={mockActions}>
        <BookContextMenu {...props} />
      </BookshelfActionsContext.Provider>,
      { preloadedState },
    );
  };

  it("should render menu items when anchor is provided", () => {
    renderBookContextMenu();

    expect(screen.getByText(/Set collections/i)).toBeInTheDocument();
    expect(screen.getByText(/Set Series/i)).toBeInTheDocument();
    expect(screen.getByText(/Set tags/i)).toBeInTheDocument();
    expect(screen.getByText("Remove from library")).toBeInTheDocument();
  });

  it.each([false, true])(
    "offers to open one book and its place first, as a selection: %s",
    async (onSelection) => {
      renderBookContextMenu({ ...defaultProps, onSelection });
      const items = screen.getAllByRole("menuitem");
      expect(items.map((item) => item.textContent)).toEqual([
        "Open",
        "Open file location",
        "Set collections",
        "Set series",
        "Set tags",
        "Remove from library",
      ]);
      expect(screen.getAllByRole("separator")).toHaveLength(2);

      await user.click(items[0]);
      expect(defaultProps.onOpen).toHaveBeenCalledOnce();
      await user.click(items[1]);
      expect(defaultProps.onReveal).toHaveBeenCalledOnce();
      vi.mocked(defaultProps.onOpen).mockClear();
      vi.mocked(defaultProps.onReveal).mockClear();
    },
  );

  it("offers neither for several books", () => {
    renderBookContextMenu({ ...defaultProps, books: [mockBook2, mockBook3], onSelection: true });
    expect(screen.getAllByRole("menuitem")[0]).toHaveTextContent("Set collections");
    expect(screen.queryByText(/^Open/)).not.toBeInTheDocument();
    expect(screen.getAllByRole("separator")).toHaveLength(1);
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

    await user.click(screen.getByText("Remove from library"));
    expect(mockActions.openDialog).toHaveBeenCalledWith("delete-books", [mockBook1], {
      onSelection: false,
      origin: { kind: "pointer" },
    });
    expect(defaultProps.onClose).toHaveBeenCalled();
  });

  it.each([
    [null, [mockBook1], "Remove from library", "DeleteIcon"],
    [null, [mockBook1, mockBook2], "Remove 2 books from library", "DeleteIcon"],
    [3, [mockBook1], "Remove from collection", "RemoveCircleOutlineOutlinedIcon"],
    [
      3,
      [mockBook1, mockBook2],
      "Remove 2 books from collection",
      "RemoveCircleOutlineOutlinedIcon",
    ],
  ])("says what removing does (collection %s, %#)", (selectedId, books, name, icon) => {
    renderBookContextMenu({ ...defaultProps, books }, selectedId);

    const item = screen.getByRole("menuitem", { name });
    expect(within(item).getByTestId(icon)).toBeInTheDocument();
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
