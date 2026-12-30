import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import dummy_thumbnail from "../../../assets/dummy_thumbnail.svg";
import type { CoverImageProps } from "../../../components/ui/CoverImage";
import { ViewShownContext } from "../../../hooks/useViewShown";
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
import { focusRingShadow } from "./focusRing";

/** The element's box-shadow, with the separators emotion drops normalized away. */
const shadowOf = (element: HTMLElement) =>
  getComputedStyle(element).boxShadow.replace(/,\s*/g, ",");
const normalized = (shadow: string) => shadow.replace(/,\s*/g, ",");

/** How often a card rendered: it renders its cover each time. */
let cardRenders = 0;
vi.mock("../../../components/ui/CoverImage", async (importOriginal) => {
  const { default: RealCoverImage } =
    await importOriginal<typeof import("../../../components/ui/CoverImage")>();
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

  describe("tags", () => {
    const cellAttributes = { role: "gridcell" as const, "aria-colindex": 1, id: "cell-0" };
    const manyTags = (count: number) => ({
      tags: Array.from({ length: count }, (_, i) =>
        createMockTag({ id: i + 1, name: `Tag${i + 1}` }),
      ),
      book: { ...mockBook, tagIds: Array.from({ length: count }, (_, i) => i + 1) },
    });
    /** The dot at `index`; the one after the last dot is `+N`. */
    const dot = (index: number) => {
      const element = document.querySelector(`[data-tag-index="${index}"]`);
      if (!(element instanceof HTMLElement)) throw new Error(`no dot ${index}`);
      return element;
    };
    /** The names in the tooltip that have a frame. */
    const framed = () =>
      [...screen.getByRole("tooltip").querySelectorAll(".MuiChip-root")]
        .filter((chip) => getComputedStyle(chip).outline.includes("solid"))
        .map((chip) => chip.textContent);

    it("shows no tag name on the card itself", () => {
      renderBookCard();
      expect(screen.queryByText("Tag1")).toBeNull();
      expect(screen.getByRole("img", { name: "Tags: Tag1, Tag2" })).toBeInTheDocument();
    });

    it("pointing at a dot shows every name and frames the pointed one", async () => {
      renderBookCard();
      await user.hover(dot(1));
      const tooltip = await screen.findByRole("tooltip");
      expect(tooltip).toHaveTextContent("Tag1Tag2");
      expect(tooltip).not.toHaveTextContent("Test Book");
      expect(framed()).toEqual(["Tag2"]);
      expect(dot(0).firstChild).toHaveStyle({ transform: "none" });
      expect(dot(1).firstChild).toHaveStyle({ transform: "scale(1.3)" });
    });

    it("tells two tags of the same color apart", async () => {
      const same = mockTags.map((tag) => ({ ...tag, colorCode: "#ff0000" }));
      renderBookCard({ ...defaultProps, tags: same });
      await user.hover(dot(0));
      await screen.findByRole("tooltip");
      expect(framed()).toEqual(["Tag1"]);
    });

    it("pointing at +N frames the tags without a dot", async () => {
      renderBookCard({ ...defaultProps, ...manyTags(10) });
      await user.hover(screen.getByText("+2"));
      await screen.findByRole("tooltip");
      expect(framed()).toEqual(["Tag9", "Tag10"]);
    });

    it("keeps tag names readable on both pale and dark tag colors", async () => {
      const tags = [
        createMockTag({ id: 1, name: "Pale", colorCode: "#FFEB3B" }),
        createMockTag({ id: 2, name: "Dark", colorCode: "#212121" }),
      ];
      renderBookCard({ ...defaultProps, tags });
      await user.hover(dot(0));
      const pale = getComputedStyle(await screen.findByText("Pale"));
      const dark = getComputedStyle(screen.getByText("Dark"));
      // The chip label inherits its color from the chip root.
      expect(pale.color).not.toBe(dark.color);
    });

    it("renders a tag whose color cannot be parsed", async () => {
      const tags = [createMockTag({ id: 1, name: "Odd", colorCode: "no color" })];
      renderBookCard({ ...defaultProps, tags });
      await user.hover(dot(0));
      expect(await screen.findByText("Odd")).toBeInTheDocument();
    });

    it("many tags get a wider bubble", async () => {
      const { unmount } = renderBookCard({ ...defaultProps, ...manyTags(12) });
      await user.hover(dot(0));
      expect((await screen.findByRole("tooltip")).firstChild).toHaveStyle({ maxWidth: "240px" });
      unmount();
      renderBookCard({ ...defaultProps, ...manyTags(13) });
      await user.hover(dot(0));
      expect((await screen.findByRole("tooltip")).firstChild).toHaveStyle({ maxWidth: "480px" });
    });

    it("moving on to the cover shows the title again", async () => {
      renderBookCard();
      await user.hover(dot(1));
      await screen.findByRole("tooltip");
      await user.hover(screen.getByAltText("Test Book"));
      expect(screen.getByRole("tooltip")).toHaveTextContent(/^Test Book$/);
    });

    it("leaving the card from a dot does not bring the title back", async () => {
      renderBookCard({ ...defaultProps, cellAttributes });
      await user.hover(dot(1));
      await screen.findByRole("tooltip");
      // The cell's padding, outside the card.
      await user.hover(screen.getByRole("gridcell"));
      expect(screen.getByRole("tooltip")).toHaveTextContent("Tag1Tag2");
      await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());
    });

    it("the focused card shows its title and at most six names", async () => {
      renderBookCard({ ...defaultProps, ...manyTags(8), isFocused: true });
      const tooltip = await screen.findByRole("tooltip");
      expect(tooltip).toHaveTextContent("Test BookTag1Tag2Tag3Tag4Tag5Tag6and 2 more");
      expect(framed()).toEqual([]);
    });

    it("pointing at a dot of the focused card shows the names, and leaving brings the title back", async () => {
      renderBookCard({ ...defaultProps, ...manyTags(8), isFocused: true });
      await screen.findByRole("tooltip");
      await user.hover(dot(7));
      expect(screen.getByRole("tooltip")).not.toHaveTextContent("Test Book");
      expect(framed()).toEqual(["Tag8"]);
      await user.unhover(dot(7));
      expect(screen.getByRole("tooltip")).toHaveTextContent("Test Book");
    });

    it("a card focused after its dots were pointed at shows its title", async () => {
      const { rerender } = renderBookCard();
      await user.hover(dot(1));
      await user.unhover(dot(1));
      rerender(bookCardElement({ ...defaultProps, isFocused: true }));
      expect(await screen.findByRole("tooltip")).toHaveTextContent("Test Book");
    });

    it.each([
      ["never pointed at", false],
      ["pointed at before", true],
    ])("a card with tags %s keeps its keyboard tooltip while it fades out", async (_, pointed) => {
      const { rerender } = renderBookCard();
      if (pointed) {
        await user.hover(dot(1));
        await user.unhover(dot(1));
      }
      rerender(bookCardElement({ ...defaultProps, isFocused: true }));
      const shown = (await screen.findByRole("tooltip")).textContent;
      expect(shown).toBe("Test BookTag1Tag2");
      rerender(bookCardElement());
      expect(screen.getByRole("tooltip").textContent).toBe(shown);
      expect(framed()).toEqual([]);
      await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());
    });

    it("a tooltip the pointer opened on the cover stays the title when the card is focused", async () => {
      const { rerender } = renderBookCard();
      await user.hover(screen.getByAltText("Test Book"));
      await screen.findByRole("tooltip");
      rerender(bookCardElement({ ...defaultProps, isFocused: true }));
      expect(screen.getByRole("tooltip")).toHaveTextContent(/^Test Book$/);
    });

    it("a closing tooltip keeps its content when the pointer crosses a dot", async () => {
      const { rerender } = renderBookCard({ ...defaultProps, isFocused: true });
      await screen.findByRole("tooltip");
      rerender(bookCardElement());
      fireEvent.mouseOver(dot(1));
      expect(screen.getByRole("tooltip")).toHaveTextContent("Test BookTag1Tag2");
    });

    it("the names stand at the dots, not at the pointer", async () => {
      renderBookCard();
      const row = screen.getByRole("img", { name: "Tags: Tag1, Tag2" });
      vi.spyOn(row, "getBoundingClientRect").mockReturnValue(new DOMRect(123, 456, 30, 10));
      await user.hover(dot(1));
      const tooltip = await screen.findByRole("tooltip");
      await waitFor(() => expect(tooltip.style.transform).toContain("123px"));
    });

    it("a hidden view forgets the pointer", async () => {
      const element = (shown: boolean) => (
        <ViewShownContext.Provider value={shown}>
          {bookCardElement({ ...defaultProps, isFocused: true })}
        </ViewShownContext.Provider>
      );
      const { rerender } = renderWithProviders(element(true));
      await user.hover(dot(1));
      expect(screen.getByRole("tooltip")).not.toHaveTextContent("Test Book");
      rerender(element(false));
      rerender(element(true));
      expect(await screen.findByRole("tooltip")).toHaveTextContent("Test Book");
    });

    it("a book that loses its tags while they are pointed at shows its title", async () => {
      const { rerender } = renderBookCard();
      await user.hover(dot(1));
      await screen.findByRole("tooltip");
      rerender(bookCardElement({ ...defaultProps, book: { ...mockBook, tagIds: [] } }));
      expect(screen.getByRole("tooltip")).toHaveTextContent(/^Test Book$/);
    });

    it("describes the cell with its tags", () => {
      const { rerender } = renderBookCard({ ...defaultProps, cellAttributes });
      const cell = screen.getByRole("gridcell", { name: "Test Book" });
      // Not toHaveAccessibleDescription: its library ignores the label of the element referred to.
      expect(cell).toHaveAttribute(
        "aria-describedby",
        screen.getByRole("img", { name: "Tags: Tag1, Tag2" }).id,
      );
      rerender(
        bookCardElement({ ...defaultProps, cellAttributes, book: { ...mockBook, tagIds: [] } }),
      );
      expect(cell).not.toHaveAttribute("aria-describedby");
    });

    it("a click on a dot is a click on the card", async () => {
      const onBookClick = vi.fn();
      renderBookCard({ ...defaultProps, onBookClick });
      await user.click(dot(0));
      expect(onBookClick).toHaveBeenCalledExactlyOnceWith(mockBook, expect.anything());
    });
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

  it("describes the cell by the reading chip and the tags", () => {
    const base = createBasePreloadedState();
    renderWithProviders(
      bookCardElement({
        ...defaultProps,
        cellAttributes: { role: "gridcell", "aria-colindex": 1, id: "cell" },
      }),
      { preloadedState: { reader: { ...base.reader, book: mockBook } } },
    );

    const chip = screen.getByText("Reading").closest(".MuiChip-root");
    const tags = screen.getByRole("img", { name: "Tags: Tag1, Tag2" });
    expect(screen.getByRole("gridcell")).toHaveAttribute(
      "aria-describedby",
      `${chip?.id} ${tags.id}`,
    );
    expect(chip?.id).toBe("cell-reading");
  });

  it("puts the reading chip at the left and the checkbox at the right, side by side", () => {
    const base = createBasePreloadedState();
    renderWithProviders(bookCardElement(), {
      preloadedState: { reader: { ...base.reader, book: mockBook } },
    });

    // The chip lets the card take the click.
    expect(screen.getByText("Reading").closest(".MuiChip-root")).toHaveStyle({
      top: "4px",
      left: "4px",
      pointerEvents: "none",
    });
    expect(screen.getByTestId("selection-mark")).toHaveStyle({ top: "0px", right: "0px" });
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
