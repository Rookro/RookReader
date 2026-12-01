import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../../../i18n/config";
import { createMockBookWithState, createMockCollection } from "../../../../test/factories";
import { createBasePreloadedState, renderWithProviders } from "../../../../test/utils";
import * as CollectionReducer from "../../slice";
import BookDeleteDialog from "./BookDeleteDialog";

vi.mock("../../slice", async (importOriginal) => {
  const actual = await importOriginal<typeof CollectionReducer>();
  return {
    ...actual,
    deleteBooksFromCollection: vi.fn(() => ({ type: "mock/deleteBooks" })),
  };
});

describe("BookDeleteDialog", () => {
  const user = userEvent.setup();

  const mockBook = createMockBookWithState({
    id: 1,
    displayName: "Test Book",
  });

  const defaultProps = {
    open: true,
    books: [mockBook],
    onClose: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should render correctly and show book name", () => {
    renderWithProviders(<BookDeleteDialog {...defaultProps} />);
    expect(
      screen.getByText(i18n.t("bookshelf.book-deletion.title", { count: 1 })),
    ).toBeInTheDocument();
    expect(screen.getByText(/Test Book/)).toBeInTheDocument();
  });

  it("should call batch delete thunk and onClose when delete button is clicked", async () => {
    const onClose = vi.fn();
    renderWithProviders(<BookDeleteDialog {...defaultProps} onClose={onClose} />);

    const deleteButton = screen.getByText(i18n.t("bookshelf.book-deletion.delete-button"));
    await user.click(deleteButton);

    await waitFor(() => {
      expect(CollectionReducer.deleteBooksFromCollection).toHaveBeenCalledTimes(1);
      expect(CollectionReducer.deleteBooksFromCollection).toHaveBeenCalledWith({
        bookIds: [mockBook.id],
        collectionId: null,
      });
      expect(onClose).toHaveBeenCalled();
    });
  });

  it("dispatches one batch delete call for multiple books", async () => {
    const onClose = vi.fn();
    const preloadedState = createBasePreloadedState();
    preloadedState.collection.selectedId = 3;
    renderWithProviders(
      <BookDeleteDialog
        {...defaultProps}
        books={[mockBook, createMockBookWithState({ id: 2, displayName: "Book 2" })]}
        onClose={onClose}
      />,
      { preloadedState },
    );

    await user.click(screen.getByText(i18n.t("bookshelf.book-deletion.delete-button")));

    await waitFor(() => {
      expect(CollectionReducer.deleteBooksFromCollection).toHaveBeenCalledTimes(1);
      expect(CollectionReducer.deleteBooksFromCollection).toHaveBeenCalledWith({
        bookIds: [1, 2],
        collectionId: 3,
      });
      expect(onClose).toHaveBeenCalled();
    });
  });

  it("should call onClose when cancel button is clicked", async () => {
    const onClose = vi.fn();
    renderWithProviders(<BookDeleteDialog {...defaultProps} onClose={onClose} />);

    const cancelButton = screen.getByText(i18n.t("bookshelf.book-deletion.cancel-button"));
    await user.click(cancelButton);

    expect(onClose).toHaveBeenCalled();
  });

  it("should handle collectionName fallback when collection is selected", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.collection.collections = [createMockCollection({ id: 1, name: "Shelf 1" })];
    preloadedState.collection.selectedId = 1;
    preloadedState.collection.books = [];
    preloadedState.collection.status = "idle";

    renderWithProviders(<BookDeleteDialog {...defaultProps} />, { preloadedState });
    expect(screen.getByText(/Shelf 1/)).toBeInTheDocument();
  });

  it("should not call delete if books is empty (edge case)", async () => {
    const onClose = vi.fn();
    renderWithProviders(<BookDeleteDialog {...defaultProps} books={[]} onClose={onClose} />);

    const deleteButton = screen.getByText(i18n.t("bookshelf.book-deletion.delete-button"));
    await user.click(deleteButton);

    await waitFor(() => {
      expect(CollectionReducer.deleteBooksFromCollection).not.toHaveBeenCalled();
      expect(onClose).toHaveBeenCalled();
    });
  });

  it("should use the plural title when several books are selected", () => {
    renderWithProviders(
      <BookDeleteDialog {...defaultProps} books={[mockBook, { ...mockBook, id: 2 }]} />,
    );

    expect(
      screen.getByText(i18n.t("bookshelf.book-deletion.title", { count: 2 })),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(i18n.t("bookshelf.book-deletion.title", { count: 1 })),
    ).not.toBeInTheDocument();
  });
});
