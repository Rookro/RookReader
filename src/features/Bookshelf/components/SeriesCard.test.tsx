import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import dummy_thumbnail from "../../../assets/dummy_thumbnail.svg";
import { createMockBookshelfActions, createMockBookWithState } from "../../../test/factories";
import { testTheme } from "../../../test/theme";
import { createBasePreloadedState, renderWithProviders } from "../../../test/utils";
import { BookshelfActionsContext } from "./BookshelfActionsContext";
import { focusRingShadow } from "./focusRing";
import SeriesCard, { type SeriesCardProps } from "./SeriesCard";

/** The element's box-shadow, with the separators emotion drops normalized away. */
const shadowOf = (element: HTMLElement) =>
  getComputedStyle(element).boxShadow.replace(/,\s*/g, ",");
const normalized = (shadow: string) => shadow.replace(/,\s*/g, ",");

describe("SeriesCard", () => {
  const user = userEvent.setup();

  const mockSeries = {
    id: 1,
    name: "Test Series",
    createdAt: "2026-03-01T15:30:00Z",
  };

  const mockBooks = [
    createMockBookWithState({ id: 101, displayName: "Book 1", seriesId: 1, seriesOrder: 1 }),
    createMockBookWithState({ id: 102, displayName: "Book 2", seriesId: 1, seriesOrder: 2 }),
  ];

  const mockActions = createMockBookshelfActions();

  const defaultProps = {
    series: mockSeries,
    books: mockBooks,
    matches: null,
    size: "medium" as const,
    onClick: vi.fn(),
  };
  const cellAttributes = { role: "gridcell" as const, "aria-colindex": 1, id: "cell" };

  const seriesCardElement = (props: SeriesCardProps = defaultProps) => (
    <BookshelfActionsContext.Provider value={mockActions}>
      <SeriesCard {...props} />
    </BookshelfActionsContext.Provider>
  );

  const renderSeriesCard = (props: SeriesCardProps = defaultProps) => {
    return renderWithProviders(seriesCardElement(props));
  };

  const volumes = () => [
    createMockBookWithState({
      id: 101,
      displayName: "Book 1",
      seriesId: 1,
      seriesOrder: 1,
      thumbnailPath: "broken.jpg",
    }),
    createMockBookWithState({
      id: 102,
      displayName: "Book 2",
      seriesId: 1,
      seriesOrder: 2,
      thumbnailPath: "two.jpg",
    }),
  ];

  it("should render series name and volume count badge", () => {
    renderSeriesCard();

    expect(screen.getByText("Test Series")).toBeInTheDocument();
    // Badge content "2" should be present
    expect(screen.getByText("2")).toBeInTheDocument();
  });

  it("should call onClick when clicked", async () => {
    const onClick = vi.fn();
    renderSeriesCard({ ...defaultProps, onClick });

    await user.click(screen.getByText("Test Series"));

    expect(onClick).toHaveBeenCalledWith(1);
  });

  it("should render multiple book thumbnails in a stack", () => {
    const { container } = renderSeriesCard();

    // There should be two CardMedia images (for the two mock books)
    const images = container.querySelectorAll("img");
    expect(images.length).toBe(2);
  });

  it("stacks the covers in series order, with unnumbered volumes last by name", () => {
    const book = (id: number, displayName: string, seriesOrder: number | null) =>
      createMockBookWithState({ id, displayName, seriesId: 1, seriesOrder });
    const { container } = renderSeriesCard({
      ...defaultProps,
      books: [book(101, "Extra", null), book(102, "Book 2", 2), book(103, "Book 1", 1)],
    });

    const alts = [...container.querySelectorAll("img")].map((img) => img.alt);
    expect(alts).toEqual(["Book 1", "Book 2", "Extra"]);
  });

  it("orders volumes with the same number by name", () => {
    const book = (id: number, displayName: string) =>
      createMockBookWithState({ id, displayName, seriesId: 1, seriesOrder: 1 });
    const { container } = renderSeriesCard({
      ...defaultProps,
      books: [book(101, "Book B"), book(102, "Book A")],
    });

    const alts = [...container.querySelectorAll("img")].map((img) => img.alt);
    expect(alts).toEqual(["Book A", "Book B"]);
  });

  it("loads a volume's new cover after its old one failed", () => {
    const books = volumes();
    const { rerender } = renderSeriesCard({ ...defaultProps, books });
    fireEvent.error(screen.getByAltText("Book 1"));
    expect(screen.getByAltText("Book 1")).toHaveAttribute("src", dummy_thumbnail);
    expect(screen.getByAltText("Book 2")).toHaveAttribute("src", "asset://two.jpg");

    rerender(
      seriesCardElement({
        ...defaultProps,
        books: [{ ...books[0], thumbnailPath: "fixed.jpg" }, books[1]],
      }),
    );
    expect(screen.getByAltText("Book 1")).toHaveAttribute("src", "asset://fixed.jpg");
  });

  it("keeps each volume's failure with that volume when the volumes are reordered", () => {
    const books = volumes();
    const { rerender } = renderSeriesCard({ ...defaultProps, books });
    fireEvent.error(screen.getByAltText("Book 1"));

    // Book 2 moves to the top of the stack, Book 1 below it.
    rerender(
      seriesCardElement({
        ...defaultProps,
        books: [
          { ...books[0], seriesOrder: 2 },
          { ...books[1], seriesOrder: 1 },
        ],
      }),
    );
    expect(screen.getByAltText("Book 1")).toHaveAttribute("src", dummy_thumbnail);
    expect(screen.getByAltText("Book 2")).toHaveAttribute("src", "asset://two.jpg");
  });

  describe("while one of its volumes is read", () => {
    const renderReading = (bookId: number, props: Partial<SeriesCardProps> = {}) => {
      const preloadedState = createBasePreloadedState();
      preloadedState.reader.book = createMockBookWithState({ id: bookId });
      const { container } = renderWithProviders(
        seriesCardElement({ ...defaultProps, cellAttributes, ...props }),
        { preloadedState },
      );
      return container.querySelector(".MuiCard-root") as HTMLElement;
    };
    const secondary = testTheme.palette.secondary.main;

    it("looks like the card of the book, with the chip over the covers", () => {
      const card = renderReading(102);

      expect(card).toHaveStyle({ outline: `3px solid ${secondary}` });
      const chip = screen.getByText("Reading").closest(".MuiChip-root") as HTMLElement;
      expect(chip).toHaveStyle({ left: "4px" });
      expect(Number(getComputedStyle(chip).zIndex)).toBeGreaterThan(3);
      expect(screen.getByRole("gridcell")).toHaveAccessibleDescription("Reading");
    });

    it("keeps the mark's color inside the focus ring", () => {
      expect(shadowOf(renderReading(102, { isFocused: true }))).toBe(
        normalized(focusRingShadow(testTheme, secondary, testTheme.shadows[8])),
      );
    });

    it("describes the cell by the chip and the search result", () => {
      renderReading(102, { matches: mockBooks });

      expect(screen.getByRole("gridcell")).toHaveAccessibleDescription("Reading 2 volumes match");
    });

    it("shows nothing for a book of another series", () => {
      const card = renderReading(103);

      expect(card).not.toHaveStyle({ outline: `3px solid ${secondary}` });
      expect(screen.queryByText("Reading")).not.toBeInTheDocument();
      expect(screen.getByRole("gridcell")).not.toHaveAttribute("aria-describedby");
    });
  });

  it("shows the mean of what was read of its volumes", () => {
    const book = (id: number, more: Partial<ReturnType<typeof createMockBookWithState>>) =>
      createMockBookWithState({ id, seriesId: 1, seriesOrder: id, totalPages: 10, ...more });
    renderSeriesCard({
      ...defaultProps,
      books: [
        book(1, { lastReadPageIndex: 9 }),
        book(2, { progress: 0.5, totalPages: 0 }),
        book(3, { lastReadPageIndex: null }),
      ],
    });

    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "50");
  });

  it.each([
    [1, "1 volume matches"],
    [2, "2 volumes match"],
  ])("tells that the search found it by %i of its volumes", (count, text) => {
    renderSeriesCard({ ...defaultProps, cellAttributes, matches: mockBooks.slice(0, count) });

    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.getByRole("gridcell")).toHaveAccessibleDescription(text);
  });

  it("keeps the height of the line without a match, so that the covers of a row line up", () => {
    const { container } = renderSeriesCard();
    const line = container.querySelector("[role=progressbar]")?.previousElementSibling;

    expect(line).toBeEmptyDOMElement();
    expect(line).toHaveStyle({ height: "14px", marginBottom: "4px" });
  });

  describe("keyboard focus", () => {
    const card = (container: HTMLElement) =>
      container.querySelector(".MuiCard-root") as HTMLElement;

    it("a focused card draws the N2 ring", () => {
      const { container } = renderSeriesCard({ ...defaultProps, isFocused: true });
      expect(shadowOf(card(container))).toBe(normalized(focusRingShadow(testTheme, null, null)));
      expect(card(container)).toHaveStyle({ transition: "none" });
    });

    it("the card is not a button and not a Tab stop", () => {
      const { container } = renderSeriesCard();
      expect(screen.queryByRole("button")).toBeNull();
      expect(container.querySelector("[tabindex]")).toBeNull();
    });

    it("the focused card shows its tooltip", async () => {
      renderSeriesCard({ ...defaultProps, isFocused: true });
      expect(await screen.findByRole("tooltip")).toHaveTextContent("Test Series");
    });
  });
});
