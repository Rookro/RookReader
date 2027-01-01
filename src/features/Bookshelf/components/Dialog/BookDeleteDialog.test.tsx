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

  const mockBook2 = createMockBookWithState({ id: 2, displayName: "Book 2" });
  const inCollection = () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.collection.collections = [createMockCollection({ id: 3, name: "Shelf 1" })];
    preloadedState.collection.selectedId = 3;
    return { preloadedState };
  };
  /** The dialog's paragraphs. */
  const texts = () =>
    [...screen.getByRole("dialog").querySelectorAll(".MuiDialogContentText-root")].map(
      (paragraph) => paragraph.textContent,
    );

  it.each([
    [
      [mockBook],
      "Remove this book from your library?",
      [
        '"Test Book" will be removed from your library. Its reading position, history, bookmarks and tags are deleted too. This action cannot be undone.',
        "The file on your disk is not deleted.",
      ],
    ],
    [
      [mockBook, mockBook2],
      "Remove 2 books from your library?",
      [
        "2 books will be removed from your library. Their reading positions, history, bookmarks and tags are deleted too. This action cannot be undone.",
        "The files on your disk are not deleted.",
      ],
    ],
  ])("tells what is lost with a book, and that its file stays (%#)", (books, title, paragraphs) => {
    renderWithProviders(<BookDeleteDialog {...defaultProps} books={books} />);

    expect(screen.getByRole("dialog", { name: title })).toBeInTheDocument();
    expect(texts()).toEqual(paragraphs);
    expect(screen.getByRole("button", { name: "Remove from library" })).toHaveClass(
      "MuiButton-colorError",
    );
  });

  it.each([
    [
      [mockBook],
      "Remove this book from the collection?",
      '"Test Book" will be removed from "Shelf 1". The book stays in your library.',
    ],
    [
      [mockBook, mockBook2],
      "Remove 2 books from the collection?",
      '2 books will be removed from "Shelf 1". The books stay in your library.',
    ],
  ])("tells that a book taken out of a collection stays (%#)", (books, title, text) => {
    renderWithProviders(<BookDeleteDialog {...defaultProps} books={books} />, inCollection());

    expect(screen.getByRole("dialog", { name: title })).toBeInTheDocument();
    expect(texts()).toEqual([text]);
    expect(screen.getByRole("button", { name: "Remove from collection" })).toHaveClass(
      "MuiButton-colorPrimary",
    );
  });

  // The markup, the variables and the key are ones the dialog's own text could resolve.
  it.each([
    "Tom & Jerry",
    "Tom &amp; Jerry",
    "1/2 a <strong>x</strong> <bold>y</bold>",
    "50% {{collectionName}} $t(common.cancel)",
  ])("shows the title %s as it is written", (displayName) => {
    const books = [createMockBookWithState({ id: 1, displayName })];
    const library = renderWithProviders(<BookDeleteDialog {...defaultProps} books={books} />);
    expect(screen.getByText(`"${displayName}"`)).toBeInTheDocument();
    library.unmount();

    renderWithProviders(<BookDeleteDialog {...defaultProps} books={books} />, inCollection());
    expect(screen.getByText(`"${displayName}"`)).toBeInTheDocument();
  });

  it.each([
    "Tom & Jerry",
    "1/2 a <strong>x</strong> <bold>y</bold>",
    "50% {{bookName}} {{count}} $t(common.cancel)",
  ])("shows the collection's name %s as it is written", (name) => {
    const { preloadedState } = inCollection();
    preloadedState.collection.collections = [createMockCollection({ id: 3, name })];

    renderWithProviders(<BookDeleteDialog {...defaultProps} />, { preloadedState });
    expect(screen.getByText(`"${name}"`)).toBeInTheDocument();
  });

  it("removes the book and reports confirmed when delete button is clicked", async () => {
    const onClose = vi.fn();
    renderWithProviders(<BookDeleteDialog {...defaultProps} onClose={onClose} />);

    const deleteButton = screen.getByText("Remove from library");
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

    await user.click(screen.getByText("Remove from library"));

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

    await user.click(screen.getByText("Remove from collection"));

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

  it('shows "..." while the name of the collection is not known', () => {
    const { preloadedState } = inCollection();
    preloadedState.collection.collections = [];

    renderWithProviders(<BookDeleteDialog {...defaultProps} />, { preloadedState });
    expect(screen.getByText('"..."')).toBeInTheDocument();
  });

  it("should not call delete if books is empty (edge case)", async () => {
    const onClose = vi.fn();
    renderWithProviders(<BookDeleteDialog {...defaultProps} books={[]} onClose={onClose} />);

    const deleteButton = screen.getByText("Remove from library");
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

      expect(screen.getByText("この本を本棚から削除しますか？")).toBeInTheDocument();
      expect(texts()).toEqual([
        "「Test Book」を本棚から削除します。読書位置、履歴、しおり、タグも消えます。この操作は取り消せません。",
        "元のファイルは削除されません。",
      ]);
    } finally {
      await testI18n.changeLanguage("en-US");
    }
  });
});
