import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../../bindings/api";
import i18n from "../../../../i18n/config";
import { createMockBookWithState, createMockCollection } from "../../../../test/factories";
import { createBasePreloadedState, renderWithProviders, testI18n } from "../../../../test/utils";
import BookDeleteDialog from "./BookDeleteDialog";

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
    expect(screen.getByText(i18n.t("bookshelf.book-deletion.title"))).toBeInTheDocument();
    expect(screen.getByText(/Test Book/)).toBeInTheDocument();
  });

  it("removes the book and reports confirmed when delete button is clicked", async () => {
    const onClose = vi.fn();
    renderWithProviders(<BookDeleteDialog {...defaultProps} onClose={onClose} />);

    const deleteButton = screen.getByText(i18n.t("bookshelf.book-deletion.delete-button"));
    await user.click(deleteButton);

    await waitFor(() => {
      expect(onClose).toHaveBeenCalledWith("confirmed");
    });
    expect(api.deleteBooks).toHaveBeenCalledTimes(1);
    expect(api.deleteBooks).toHaveBeenCalledWith([mockBook.id]);
  });

  it("stays open and reports nothing when the removal fails", async () => {
    vi.mocked(api.deleteBooks).mockRejectedValueOnce(new Error("Delete failed"));
    const onClose = vi.fn();
    const { store } = renderWithProviders(<BookDeleteDialog {...defaultProps} onClose={onClose} />);

    await user.click(screen.getByText(i18n.t("bookshelf.book-deletion.delete-button")));

    await waitFor(() => expect(store.getState().errorNotification.pending).toHaveLength(1));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("reports cancelled on Esc", async () => {
    const onClose = vi.fn();
    renderWithProviders(<BookDeleteDialog {...defaultProps} onClose={onClose} />);

    await user.keyboard("{Escape}");

    expect(onClose).toHaveBeenCalledWith("cancelled");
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
      expect(onClose).toHaveBeenCalledWith("confirmed");
    });
    expect(api.removeBooksFromCollection).toHaveBeenCalledTimes(1);
    expect(api.removeBooksFromCollection).toHaveBeenCalledWith(3, [1, 2]);
  });

  it("should call onClose when cancel button is clicked", async () => {
    const onClose = vi.fn();
    renderWithProviders(<BookDeleteDialog {...defaultProps} onClose={onClose} />);

    const cancelButton = screen.getByText(i18n.t("bookshelf.book-deletion.cancel-button"));
    await user.click(cancelButton);

    expect(onClose).toHaveBeenCalledWith("cancelled");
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
      expect(onClose).toHaveBeenCalledWith("confirmed");
    });
    expect(api.deleteBooks).not.toHaveBeenCalled();
  });

  it("asks without a count in Japanese when one book is selected", async () => {
    await testI18n.changeLanguage("ja-JP");
    try {
      renderWithProviders(<BookDeleteDialog {...defaultProps} />);

      expect(screen.getByText("本当に削除しますか？")).toBeInTheDocument();
    } finally {
      await testI18n.changeLanguage("en-US");
    }
  });

  it("should use the plural title when several books are selected", () => {
    renderWithProviders(
      <BookDeleteDialog {...defaultProps} books={[mockBook, { ...mockBook, id: 2 }]} />,
    );

    expect(
      screen.getByText(i18n.t("bookshelf.book-deletion.title-multiple", { count: 2 })),
    ).toBeInTheDocument();
    expect(screen.queryByText(i18n.t("bookshelf.book-deletion.title"))).not.toBeInTheDocument();
  });
});
