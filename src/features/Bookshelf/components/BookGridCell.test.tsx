import { convertFileSrc } from "@tauri-apps/api/core";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement, ReactNode } from "react";
import type { CellComponentProps } from "react-window";
import { beforeEach, describe, expect, it, vi } from "vitest";
import dummy_thumbnail from "../../../assets/dummy_thumbnail.svg";
import type { BookWithState, Tag } from "../../../domain/entities";
import type { RootState } from "../../../store/store";
import {
  createMockBookshelfActions,
  createMockBookWithState,
  createMockSeries,
  createMockTag,
} from "../../../test/factories";
import { createBasePreloadedState, createTestWrapper } from "../../../test/utils";
import BookGridCell, { areEqual, type BookGridCellProps, type GridItem } from "./BookGridCell";
import { BookshelfActionsContext } from "./BookshelfActionsContext";
import { createGridFocusStore, GridFocusContext } from "./GridFocusContext";

// Mock dependencies
vi.mock("@tauri-apps/api/core", () => ({
  convertFileSrc: vi.fn(),
}));
vi.mock("../../../components/ui/AutoScrollTypography/AutoScrollTypography", () => ({
  default: ({ text }: { text: string }) => <div>{text}</div>,
}));

/** Renders a cell inside the providers a grid gives it; `rerender` keeps them. */
const renderCell = (ui: ReactElement, preloadedState?: Partial<RootState>) => {
  const focus = createGridFocusStore();
  const actions = createMockBookshelfActions();
  const AppProviders = createTestWrapper({ preloadedState });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <AppProviders>
      <BookshelfActionsContext.Provider value={actions}>
        <GridFocusContext.Provider value={focus}>{children}</GridFocusContext.Provider>
      </BookshelfActionsContext.Provider>
    </AppProviders>
  );
  return { focus, actions, ...render(ui, { wrapper }) };
};

describe("BookGridCell", () => {
  const mockOnBookClick = vi.fn();
  const mockOnSeriesClick = vi.fn();
  const mockTags: Tag[] = [createMockTag({ id: 1, name: "Tag 1", colorCode: "#ff0000" })];

  const defaultProps: CellComponentProps<BookGridCellProps> = {
    columnIndex: 0,
    rowIndex: 0,
    style: { top: 0, left: 0, width: 200, height: 300 },
    items: [],
    tags: mockTags,
    columnCount: 2,
    size: "medium",
    enableAutoScroll: false,
    onBookClick: mockOnBookClick,
    onSeriesClick: mockOnSeriesClick,
    onCellPointerDown: vi.fn(),
    horizontalOffset: 0,
    idPrefix: "cell",
    ariaAttributes: {
      "aria-colindex": 1,
      role: "gridcell",
    },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(convertFileSrc).mockImplementation((path: string) => `asset://${path}`);
  });

  it("renders a BookCard when the item type is book", () => {
    const book = createMockBookWithState({ id: 101, displayName: "Test Book" });
    const items: GridItem[] = [{ type: "book", data: book }];

    renderCell(<BookGridCell {...defaultProps} items={items} />);

    expect(screen.getByText("Test Book")).toBeInTheDocument();
  });

  it("renders a SeriesCard when the item type is series", () => {
    const series = createMockSeries({ id: 201, name: "Test Series" });
    const items: GridItem[] = [
      { type: "series", data: series, books: [createMockBookWithState()], matches: null },
    ];

    renderCell(<BookGridCell {...defaultProps} items={items} />);

    expect(screen.getByText("Test Series")).toBeInTheDocument();
    expect(screen.queryByTestId("selection-mark")).toBeNull();
  });

  it("tells on a series' card by how many volumes the search found it", () => {
    const book = createMockBookWithState();
    renderCell(
      <BookGridCell
        {...defaultProps}
        items={[{ type: "series", data: createMockSeries(), books: [book], matches: [book] }]}
      />,
    );

    expect(screen.getByText("1 volume matches")).toBeInTheDocument();
  });

  it("returns null when no item is found at the index", () => {
    const { container } = renderCell(<BookGridCell {...defaultProps} items={[]} columnIndex={5} />);
    expect(container.firstChild).toBeNull();
  });

  it("handles book click correctly", () => {
    const book = createMockBookWithState({ id: 101, displayName: "Test Book" });
    const items: GridItem[] = [{ type: "book", data: book }];

    renderCell(<BookGridCell {...defaultProps} items={items} />);

    fireEvent.click(screen.getByText("Test Book"));
    expect(mockOnBookClick).toHaveBeenCalledWith(book, expect.anything());
  });

  it("handles series click correctly", () => {
    const series = createMockSeries({ id: 201, name: "Test Series" });
    const items: GridItem[] = [
      { type: "series", data: series, books: [createMockBookWithState()], matches: null },
    ];

    renderCell(<BookGridCell {...defaultProps} items={items} />);

    fireEvent.click(screen.getByText("Test Series"));
    expect(mockOnSeriesClick).toHaveBeenCalledWith(201);
  });

  it("renders book tags correctly", () => {
    const book = createMockBookWithState({
      id: 101,
      displayName: "Test Book",
      tagIds: [1],
    });
    const items: GridItem[] = [{ type: "book", data: book }];

    renderCell(<BookGridCell {...defaultProps} items={items} />);

    expect(screen.getByRole("img", { name: "Tags: Tag 1" })).toBeInTheDocument();
  });

  it("a cell that gets another book forgets what was pointed at", async () => {
    const user = userEvent.setup();
    const items = (id: number, tagIds: number[]): GridItem[] => [
      { type: "book", data: createMockBookWithState({ id, displayName: `Book ${id}`, tagIds }) },
    ];
    const { container, rerender } = renderCell(
      <BookGridCell {...defaultProps} items={items(1, [1])} />,
    );
    await user.hover(container.querySelector("[data-tag-index]") as HTMLElement);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Tag 1");
    rerender(<BookGridCell {...defaultProps} items={items(2, [])} />);
    expect(screen.getByText("Book 2")).toBeInTheDocument();
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("displays selection indicator when book is selected", () => {
    const book = createMockBookWithState({ id: 101, displayName: "Test Book" });
    const items: GridItem[] = [{ type: "book", data: book }];

    renderCell(<BookGridCell {...defaultProps} items={items} />, {
      bookshelfSelection: {
        selectedIds: { 101: true },
        selectedCount: 1,
        anchorBookId: null,
        shiftRun: null,
      },
    });

    expect(screen.getByTestId("CheckIcon")).toBeInTheDocument();
  });

  it("displays reading indicator for the book being read", () => {
    const book = createMockBookWithState({ id: 101, displayName: "Test Book" });
    const items: GridItem[] = [{ type: "book", data: book }];
    const base = createBasePreloadedState();

    renderCell(<BookGridCell {...defaultProps} items={items} />, {
      reader: { ...base.reader, book },
    });

    expect(screen.getByTestId("MenuBookIcon")).toBeInTheDocument();
  });

  it("shows progress bar based on lastReadPageIndex", () => {
    const book = createMockBookWithState({
      id: 101,
      displayName: "Test Book",
      totalPages: 100,
      lastReadPageIndex: 49, // 50th page, so 50%
    });
    const items: GridItem[] = [{ type: "book", data: book }];

    renderCell(<BookGridCell {...defaultProps} items={items} />);

    const progress = screen.getByRole("progressbar");
    expect(progress).toHaveAttribute("aria-valuenow", "50");
  });

  it("shows progress bar as 0 when totalPages is 0", () => {
    const book = createMockBookWithState({
      id: 101,
      displayName: "Test Book",
      totalPages: 0,
      lastReadPageIndex: 49,
    });
    const items: GridItem[] = [{ type: "book", data: book }];

    renderCell(<BookGridCell {...defaultProps} items={items} />);

    const progress = screen.getByRole("progressbar");
    expect(progress).toHaveAttribute("aria-valuenow", "0");
  });

  it("shows progress bar as 0 when lastReadPageIndex is undefined", () => {
    const book = createMockBookWithState({
      id: 101,
      displayName: "Test Book",
      totalPages: 100,
      lastReadPageIndex: undefined,
    });
    const items: GridItem[] = [{ type: "book", data: book }];

    renderCell(<BookGridCell {...defaultProps} items={items} />);

    const progress = screen.getByRole("progressbar");
    expect(progress).toHaveAttribute("aria-valuenow", "0");
  });

  it("shows series book count badge", () => {
    const series = createMockSeries({ id: 201, name: "Test Series" });
    const books = [createMockBookWithState({ id: 1 }), createMockBookWithState({ id: 2 })];
    const items: GridItem[] = [{ type: "series", data: series, books, matches: null }];

    renderCell(<BookGridCell {...defaultProps} items={items} />);

    expect(screen.getByText("2")).toBeInTheDocument(); // Badge content
  });

  it("asks for the book menu on right click", () => {
    const book = createMockBookWithState({ id: 101, displayName: "Test Book" });
    const items: GridItem[] = [{ type: "book", data: book }];

    const { actions } = renderCell(<BookGridCell {...defaultProps} items={items} />);

    fireEvent.contextMenu(screen.getByText("Test Book"));
    expect(actions.openBookMenu).toHaveBeenCalledWith(book, expect.anything());
  });

  it("asks for the series menu on right click", () => {
    const series = createMockSeries({ id: 201, name: "Test Series" });
    const items: GridItem[] = [
      { type: "series", data: series, books: [createMockBookWithState()], matches: null },
    ];

    const { actions } = renderCell(<BookGridCell {...defaultProps} items={items} />);

    fireEvent.contextMenu(screen.getByText("Test Series"));
    expect(actions.openSeriesMenu).toHaveBeenCalledWith(series, expect.anything());
  });

  it("uses dummy thumbnail when book thumbnailPath is missing", () => {
    const book = createMockBookWithState({
      id: 101,
      displayName: "Test Book",
      thumbnailPath: "",
    });
    const items: GridItem[] = [{ type: "book", data: book }];

    renderCell(<BookGridCell {...defaultProps} items={items} />);

    const img = screen.getByAltText("Test Book");
    expect(img).toHaveAttribute("src", dummy_thumbnail);
  });

  it("switches to dummy thumbnail on image load error in BookCard", () => {
    const book = createMockBookWithState({
      id: 101,
      displayName: "Test Book",
      thumbnailPath: "valid.jpg",
    });
    const items: GridItem[] = [{ type: "book", data: book }];

    renderCell(<BookGridCell {...defaultProps} items={items} />);

    const img = screen.getByAltText("Test Book");
    expect(img).toHaveAttribute("src", "asset://valid.jpg");

    fireEvent.error(img);

    expect(img).toHaveAttribute("src", dummy_thumbnail);
  });

  it("loads the cover of the next book shown in the same cell after a failure", () => {
    const broken = createMockBookWithState({
      id: 101,
      displayName: "Broken",
      thumbnailPath: "broken.jpg",
    });
    const good = createMockBookWithState({
      id: 102,
      displayName: "Good",
      thumbnailPath: "good.jpg",
    });
    const { rerender } = renderCell(
      <BookGridCell {...defaultProps} items={[{ type: "book", data: broken }]} />,
    );
    fireEvent.error(screen.getByAltText("Broken"));
    expect(screen.getByAltText("Broken")).toHaveAttribute("src", dummy_thumbnail);

    // Same cell position, another book: react-window reuses the component.
    rerender(<BookGridCell {...defaultProps} items={[{ type: "book", data: good }]} />);
    expect(screen.getByAltText("Good")).toHaveAttribute("src", "asset://good.jpg");
  });

  it("switches to dummy thumbnail on image load error in SeriesCard", () => {
    const series = createMockSeries({ id: 201, name: "Test Series" });
    const book = createMockBookWithState({
      id: 101,
      displayName: "Book 1",
      thumbnailPath: "valid.jpg",
    });
    const items: GridItem[] = [{ type: "series", data: series, books: [book], matches: null }];

    renderCell(<BookGridCell {...defaultProps} items={items} />);

    const img = screen.getByAltText("Book 1");
    expect(img).toHaveAttribute("src", "asset://valid.jpg");

    fireEvent.error(img);

    expect(img).toHaveAttribute("src", dummy_thumbnail);
  });

  describe("areEqual", () => {
    const item1: GridItem = { type: "book", data: createMockBookWithState({ id: 1 }) };
    const item2: GridItem = { type: "book", data: createMockBookWithState({ id: 2 }) };

    const props: CellComponentProps<BookGridCellProps> = {
      ...defaultProps,
      items: [item1],
    };

    it("returns true if props are identical", () => {
      expect(areEqual(props, props)).toBe(true);
    });

    describe("compares the entities behind the item", () => {
      const book = createMockBookWithState({ id: 1 });
      const series = createMockSeries({ id: 10 });
      const b1 = createMockBookWithState({ id: 11 });
      const b2 = createMockBookWithState({ id: 12 });
      const withItem = (item: GridItem) => ({ ...props, items: [item] });

      it("fresh wrappers around the same book are equal", () => {
        expect(
          areEqual(withItem({ type: "book", data: book }), withItem({ type: "book", data: book })),
        ).toBe(true);
      });

      it("fresh wrappers around the same series and books are equal", () => {
        expect(
          areEqual(
            withItem({ type: "series", data: series, books: [b1, b2], matches: null }),
            withItem({ type: "series", data: series, books: [b1, b2], matches: null }),
          ),
        ).toBe(true);
      });

      it("a changed book is not equal", () => {
        expect(
          areEqual(
            withItem({ type: "book", data: book }),
            withItem({ type: "book", data: { ...book } }),
          ),
        ).toBe(false);
      });

      it("a series whose book list changed is not equal", () => {
        const before = withItem({ type: "series", data: series, books: [b1, b2], matches: null });
        expect(
          areEqual(
            before,
            withItem({ type: "series", data: series, books: [b1, { ...b2 }], matches: null }),
          ),
        ).toBe(false);
        expect(
          areEqual(before, withItem({ type: "series", data: series, books: [b1], matches: null })),
        ).toBe(false);
      });

      it("a series found by another number of volumes is not equal", () => {
        const found = (matches: BookWithState[] | null) =>
          withItem({ type: "series", data: series, books: [b1, b2], matches });
        expect(areEqual(found([b1]), found([b1, b2]))).toBe(false);
        expect(areEqual(found([b1]), found(null))).toBe(false);
        expect(areEqual(found([b1]), found([b2]))).toBe(true);
      });

      it("a book and a series at the same index are not equal", () => {
        expect(
          areEqual(
            withItem({ type: "book", data: book }),
            withItem({ type: "series", data: series, books: [book], matches: null }),
          ),
        ).toBe(false);
      });
    });

    // A cell kept on a stale handler acts on the selection it was rendered with
    it("returns false when onBookClick changes", () => {
      expect(areEqual(props, { ...props, onBookClick: vi.fn() })).toBe(false);
    });

    it("returns false when onMarkClick changes", () => {
      expect(areEqual(props, { ...props, onMarkClick: vi.fn() })).toBe(false);
    });

    it("returns false when onSeriesClick changes", () => {
      expect(areEqual(props, { ...props, onSeriesClick: vi.fn() })).toBe(false);
    });

    it("returns false when idPrefix changes", () => {
      expect(areEqual(props, { ...props, idPrefix: "other" })).toBe(false);
    });

    it("returns false when onCellPointerDown changes", () => {
      expect(areEqual(props, { ...props, onCellPointerDown: vi.fn() })).toBe(false);
    });

    it("returns false if columnIndex changes", () => {
      expect(areEqual(props, { ...props, columnIndex: 1 })).toBe(false);
    });

    it("returns false if rowIndex changes", () => {
      expect(areEqual(props, { ...props, rowIndex: 1 })).toBe(false);
    });

    it("returns false if columnCount changes", () => {
      expect(areEqual(props, { ...props, columnCount: 3 })).toBe(false);
    });

    it("returns false if size changes", () => {
      expect(areEqual(props, { ...props, size: "small" })).toBe(false);
    });

    it("returns false if tags change", () => {
      expect(areEqual(props, { ...props, tags: [] })).toBe(false);
    });

    it("returns false if enableAutoScroll changes", () => {
      expect(areEqual(props, { ...props, enableAutoScroll: true })).toBe(false);
    });

    it("returns false if the item at the current index changes", () => {
      const otherProps = { ...props, items: [item2] };
      expect(areEqual(props, otherProps)).toBe(false);
    });

    it("returns false if style.transform changes", () => {
      const otherProps = { ...props, style: { ...props.style, transform: "translate(10px, 0px)" } };
      expect(areEqual(props, otherProps)).toBe(false);
    });

    it("returns false if style.width changes", () => {
      const otherProps = { ...props, style: { ...props.style, width: 300 } };
      expect(areEqual(props, otherProps)).toBe(false);
    });

    it("returns false if style.height changes", () => {
      const otherProps = { ...props, style: { ...props.style, height: 400 } };
      expect(areEqual(props, otherProps)).toBe(false);
    });

    it("returns true if style changes but values are the same", () => {
      const otherProps = { ...props, style: { ...props.style } };
      // By default object comparison is false, but values are the same
      // areEqual checks values if style object reference is different
      expect(areEqual(props, otherProps)).toBe(true);
    });
  });
});
