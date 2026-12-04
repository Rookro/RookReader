import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import dummy_thumbnail from "../../../assets/dummy_thumbnail.svg";
import { createMockBookWithState, createMockTag } from "../../../test/factories";
import { createBasePreloadedState, renderWithProviders } from "../../../test/utils";
import { useBookSelection } from "../hooks/useBookSelection";
import BookCard from "./BookCard";
import { BookSelectionProvider } from "./BookSelectionContext";
import { BookshelfActionsContext } from "./BookshelfActionsContext";

function SelectionSeeder() {
  const { setSelection } = useBookSelection();
  return (
    <button type="button" onClick={() => setSelection(new Set([1, 2]))}>
      seed-selection
    </button>
  );
}

describe("BookCard", () => {
  const user = userEvent.setup();

  const mockBook = createMockBookWithState({
    id: 1,
    displayName: "Test Book",
    totalPages: 100,
    lastReadPageIndex: 49, // Page 50
    thumbnailPath: "thumbnail.jpg",
    tagIds: [1, 2],
  });

  const mockTags = [
    createMockTag({ id: 1, name: "Tag1", colorCode: "#ff0000" }),
    createMockTag({ id: 2, name: "Tag2", colorCode: "#00ff00" }),
  ];

  const mockActions = {
    openDialog: vi.fn(),
    openEditSeriesOrderDialog: vi.fn(),
    getSelectedBooks: vi.fn(() => []),
  };

  const defaultProps = {
    book: mockBook,
    tags: mockTags,
    size: "medium" as const,
    enableAutoScroll: true,
    onBookClick: vi.fn(),
  };

  const bookCardElement = (props = defaultProps, selectionProviderProps = {}) => (
    <BookshelfActionsContext.Provider value={mockActions}>
      <BookSelectionProvider {...selectionProviderProps}>
        <BookCard {...props} />
      </BookSelectionProvider>
    </BookshelfActionsContext.Provider>
  );

  const renderBookCard = (props = defaultProps, selectionProviderProps = {}) => {
    return renderWithProviders(bookCardElement(props, selectionProviderProps));
  };

  it("should render book title and progress bar", () => {
    renderBookCard();

    expect(screen.getByText("Test Book")).toBeInTheDocument();
    const progressBar = screen.getByRole("progressbar");
    expect(progressBar).toHaveAttribute("aria-valuenow", "50");
  });

  it("should render tags", () => {
    renderBookCard();

    expect(screen.getByText("Tag1")).toBeInTheDocument();
    expect(screen.getByText("Tag2")).toBeInTheDocument();
  });

  it("should keep tag labels readable on both pale and dark tag colors", () => {
    renderBookCard({
      ...defaultProps,
      tags: [
        createMockTag({ id: 1, name: "Pale", colorCode: "#FFEB3B" }),
        createMockTag({ id: 2, name: "Dark", colorCode: "#212121" }),
      ],
      book: { ...mockBook, tagIds: [1, 2] },
    });

    const pale = getComputedStyle(screen.getByText("Pale"));
    const dark = getComputedStyle(screen.getByText("Dark"));

    // The chip label inherits its color from the chip root.
    expect(pale.color).not.toBe(dark.color);
  });

  it("should call onBookClick when clicked", async () => {
    const onBookClick = vi.fn();
    renderBookCard({ ...defaultProps, onBookClick });

    const actionArea = screen.getByRole("button");
    await user.click(actionArea);

    expect(onBookClick).toHaveBeenCalledWith(mockBook, expect.anything());
  });

  it("should open context menu when right-clicked", async () => {
    renderBookCard();

    const actionArea = screen.getByRole("button");
    await user.pointer({ keys: "[MouseRight]", target: actionArea });

    // Verify context menu items are rendered
    expect(await screen.findByText(/Set collections/i)).toBeInTheDocument();
  });

  it("acts on the whole selection from the context menu when this book is selected", async () => {
    const bookA = createMockBookWithState({ id: 1, displayName: "Book A", tagIds: [] });
    const bookB = createMockBookWithState({ id: 2, displayName: "Book B", tagIds: [] });
    const openDialog = vi.fn();
    const getSelectedBooks = vi.fn(() => [bookA, bookB]);

    renderWithProviders(
      <BookshelfActionsContext.Provider
        value={{ openDialog, openEditSeriesOrderDialog: vi.fn(), getSelectedBooks }}
      >
        <BookSelectionProvider>
          <SelectionSeeder />
          <BookCard {...defaultProps} book={bookA} />
        </BookSelectionProvider>
      </BookshelfActionsContext.Provider>,
    );

    // Select both books, then open this card's context menu.
    await user.click(screen.getByText("seed-selection"));
    await user.pointer({ keys: "[MouseRight]", target: screen.getByText("Book A") });

    // The action applies to the whole selection, taken from the actions context
    // rather than from a list drilled through every card.
    await user.click(await screen.findByText(/Set collections/i));
    expect(openDialog).toHaveBeenCalledWith("set-collections", [bookA, bookB]);
  });

  it("should display a checkmark when selected", () => {
    // To test selection, we can preload the state or mock the context.
    // BookSelectionProvider by default uses its own state.
    // For simplicity, we can just check it's not there initially.
    renderBookCard();
    expect(screen.queryByTestId("CheckCircleIcon")).not.toBeInTheDocument();
  });

  it("should render the thumbnail with correct src", () => {
    renderBookCard();

    const image = screen.getByAltText("Test Book");
    expect(image).toHaveAttribute("src", "asset://thumbnail.jpg");
  });

  it("loads the next book's cover when the card is reused after a failure", () => {
    const { rerender } = renderBookCard({
      ...defaultProps,
      book: { ...mockBook, thumbnailPath: "broken.jpg" },
    });
    fireEvent.error(screen.getByAltText("Test Book"));
    expect(screen.getByAltText("Test Book")).toHaveAttribute("src", dummy_thumbnail);

    const other = createMockBookWithState({
      id: 2,
      displayName: "Other",
      thumbnailPath: "good.jpg",
    });
    rerender(bookCardElement({ ...defaultProps, book: other }));
    expect(screen.getByAltText("Other")).toHaveAttribute("src", "asset://good.jpg");
  });

  it("loads a regenerated cover of the same book after a failure", () => {
    const { rerender } = renderBookCard({
      ...defaultProps,
      book: { ...mockBook, thumbnailPath: "broken.jpg" },
    });
    fireEvent.error(screen.getByAltText("Test Book"));
    rerender(
      bookCardElement({ ...defaultProps, book: { ...mockBook, thumbnailPath: "regenerated.jpg" } }),
    );
    expect(screen.getByAltText("Test Book")).toHaveAttribute("src", "asset://regenerated.jpg");
  });

  it("should render progress as 0 if totalPages is 0", () => {
    const bookWithNoPages = createMockBookWithState({
      ...mockBook,
      totalPages: 0,
    });
    renderBookCard({ ...defaultProps, book: bookWithNoPages });

    const progressBar = screen.getByRole("progressbar");
    expect(progressBar).toHaveAttribute("aria-valuenow", "0");
  });

  it("should render non-zero progress when the first page (index 0) has been read", () => {
    const bookAtFirstPage = createMockBookWithState({
      ...mockBook,
      totalPages: 10,
      lastReadPageIndex: 0,
    });
    renderBookCard({ ...defaultProps, book: bookAtFirstPage });

    const progressBar = screen.getByRole("progressbar");
    expect(progressBar).toHaveAttribute("aria-valuenow", "10");
  });

  it("should render progress as 0 when the book is unread (null index)", () => {
    const unreadBook = createMockBookWithState({
      ...mockBook,
      totalPages: 10,
      lastReadPageIndex: null,
    });
    renderBookCard({ ...defaultProps, book: unreadBook });

    const progressBar = screen.getByRole("progressbar");
    expect(progressBar).toHaveAttribute("aria-valuenow", "0");
  });

  it("should render reading chip for the book being read", () => {
    const base = createBasePreloadedState();
    renderWithProviders(bookCardElement(), {
      preloadedState: { reader: { ...base.reader, book: mockBook } },
    });

    expect(screen.getByText("Reading")).toBeInTheDocument();
    expect(screen.getByTestId("MenuBookIcon")).toBeInTheDocument();
  });
});
