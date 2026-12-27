import { act, fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import dummy_thumbnail from "../../../assets/dummy_thumbnail.svg";
import {
  createMockBookshelfActions,
  createMockBookWithState,
  createMockTag,
} from "../../../test/factories";
import { testTheme } from "../../../test/theme";
import { createBasePreloadedState, renderWithProviders } from "../../../test/utils";
import { toggleBookSelection } from "../selectionSlice";
import BookCard, { type BookCardProps } from "./BookCard";
import { BookshelfActionsContext } from "./BookshelfActionsContext";
import type { CoverImageProps } from "./CoverImage";
import { focusRingShadow } from "./focusRing";

/** The element's box-shadow, with the separators emotion drops normalized away. */
const shadowOf = (element: HTMLElement) =>
  getComputedStyle(element).boxShadow.replace(/,\s*/g, ",");
const normalized = (shadow: string) => shadow.replace(/,\s*/g, ",");

/** How often a card rendered: it renders its cover each time. */
let cardRenders = 0;
vi.mock("./CoverImage", async (importOriginal) => {
  const { default: RealCoverImage } = await importOriginal<typeof import("./CoverImage")>();
  return {
    default: (props: CoverImageProps) => {
      cardRenders += 1;
      return <RealCoverImage {...props} />;
    },
  };
});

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

  const mockActions = createMockBookshelfActions();

  const defaultProps = {
    book: mockBook,
    tags: mockTags,
    size: "medium" as const,
    enableAutoScroll: true,
    onBookClick: vi.fn(),
  };

  const bookCardElement = (props: BookCardProps = defaultProps) => (
    <BookshelfActionsContext.Provider value={mockActions}>
      <BookCard {...props} />
    </BookshelfActionsContext.Provider>
  );

  const renderBookCard = (props: BookCardProps = defaultProps) => {
    return renderWithProviders(bookCardElement(props));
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

    await user.click(screen.getByText("Test Book"));

    expect(onBookClick).toHaveBeenCalledWith(mockBook, expect.anything());
  });

  it("asks the grid's menu host to open the book menu when right-clicked", async () => {
    renderBookCard();

    await user.pointer({ keys: "[MouseRight]", target: screen.getByText("Test Book") });

    expect(mockActions.openBookMenu).toHaveBeenCalledWith(mockBook, expect.anything());
  });

  it("should display a checkmark only when selected", () => {
    const { unmount } = renderBookCard();
    expect(screen.queryByTestId("CheckIcon")).not.toBeInTheDocument();
    unmount();

    renderWithProviders(bookCardElement(), {
      preloadedState: {
        bookshelfSelection: {
          selectedIds: { [mockBook.id]: true },
          selectedCount: 1,
          anchorBookId: null,
          shiftRun: null,
        },
      },
    });
    expect(screen.getByTestId("CheckIcon")).toBeInTheDocument();
  });

  it("shows its mark without rendering when another book is selected first", () => {
    const { store } = renderBookCard();
    cardRenders = 0;
    act(() => {
      store.dispatch(toggleBookSelection(99));
    });
    expect(screen.getByTestId("selection-mark")).toHaveStyle({ opacity: "1" });
    expect(cardRenders).toBe(0);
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

  it.each([
    ["the share of the text of a novel", 0.25, 9, 0, "25"],
    ["nothing for a novel without a stored share", null, 9, 0, "0"],
    ["no more than the whole of a book that lost pages", null, 20, 16, "100"],
  ])("shows %s", (_, progress, lastReadPageIndex, totalPages, shown) => {
    const book = { ...mockBook, progress, lastReadPageIndex, totalPages };
    renderBookCard({ ...defaultProps, book });

    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", shown);
  });

  it("should render reading chip for the book being read", () => {
    const base = createBasePreloadedState();
    renderWithProviders(bookCardElement(), {
      preloadedState: { reader: { ...base.reader, book: mockBook } },
    });

    expect(screen.getByText("Reading")).toBeInTheDocument();
    expect(screen.getByTestId("MenuBookIcon")).toBeInTheDocument();
  });

  describe("keyboard focus", () => {
    const card = (container: HTMLElement) =>
      container.querySelector(".MuiCard-root") as HTMLElement;
    const selected = {
      bookshelfSelection: {
        selectedIds: { [mockBook.id]: true as const },
        selectedCount: 1,
        anchorBookId: mockBook.id,
        shiftRun: null,
      },
    };

    it("a focused card draws the N2 ring around its selection ring", () => {
      const { container } = renderWithProviders(
        bookCardElement({ ...defaultProps, isFocused: true }),
        { preloadedState: selected },
      );
      expect(shadowOf(card(container))).toBe(
        normalized(focusRingShadow(testTheme, testTheme.palette.primary.main, null)),
      );
    });

    it("a focused reading card keeps its elevation", () => {
      const state = createBasePreloadedState();
      state.reader = { ...state.reader, book: mockBook };
      const { container } = renderWithProviders(
        bookCardElement({ ...defaultProps, isFocused: true }),
        { preloadedState: state },
      );
      expect(shadowOf(card(container))).toBe(
        normalized(
          focusRingShadow(testTheme, testTheme.palette.secondary.main, testTheme.shadows[8]),
        ),
      );
    });

    it("the card has no transition", () => {
      const { container } = renderBookCard();
      expect(card(container)).toHaveStyle({ transition: "none" });
    });

    it("the card is not a button and not a Tab stop", () => {
      const { container } = renderBookCard();
      expect(screen.queryByRole("button")).toBeNull();
      expect(container.querySelector("[tabindex]")).toBeNull();
    });

    it("the focused card shows its tooltip", async () => {
      renderBookCard({ ...defaultProps, isFocused: true });
      expect(await screen.findByRole("tooltip")).toHaveTextContent("Test Book");
    });
  });
});
