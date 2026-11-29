import { ThemeProvider } from "@mui/material";
import {
  render as baseRender,
  fireEvent,
  type RenderOptions,
  screen,
} from "@testing-library/react";
import { useGridCallbackRef } from "react-window";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useResizeObserver } from "../../../hooks/useResizeObserver";
import { type RootState, useAppDispatch, useAppSelector } from "../../../store/store";
import { createMockBookWithState, createMockSeries } from "../../../test/factories";
import { testTheme } from "../../../test/theme";
import { useBookSelection } from "../hooks/useBookSelection";
import { useBookshelfDialogs } from "../hooks/useBookshelfDialogs";
import { useReadingBookIndex } from "../hooks/useReadingBookIndex";
import { useRevealReadingBook } from "../hooks/useRevealReadingBook";
import BookGrid from "./BookGrid";
import { BookSelectionContext } from "./BookSelectionContext";
import { useBookshelfActions } from "./BookshelfActionsContext";

// Mocks
vi.mock("../../../store/store");
vi.mock("../hooks/useBookSelection");
vi.mock("../hooks/useBookshelfDialogs");
vi.mock("../hooks/useReadingBookIndex");
vi.mock("../hooks/useRevealReadingBook");
vi.mock("../../../hooks/useResizeObserver");
vi.mock("../slice", async (importOriginal) => {
  return await importOriginal<typeof import("../slice")>();
});
vi.mock("../../Settings/slice", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../Settings/slice")>();
  return {
    ...actual,
    updateSettings: vi.fn((payload) => ({ type: "settings/updateSettings", payload })),
  };
});
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: { searchText?: string }) => {
      if (key === "bookshelf.reading-chip-label") return "Reading";
      return options?.searchText ? `${key}:${options.searchText}` : key;
    },
  }),
  Trans: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

// Mock child components that are not the focus of this test or too complex
vi.mock("./BookshelfToolbar", () => ({
  default: () => {
    const { openDialog } = useBookshelfActions();
    return (
      <div data-testid="bookshelf-toolbar">
        <button
          type="button"
          data-testid="context-open-dialog"
          onClick={() => openDialog("set-collections", [])}
        >
          Context Open
        </button>
      </div>
    );
  },
}));
vi.mock("./GridSizeControl", () => ({
  default: ({ value, onChange }: { value: number; onChange: (v: number) => void }) => (
    <div data-testid="grid-size-control">
      <button type="button" onClick={() => onChange(value + 1)}>
        Increase
      </button>
    </div>
  ),
}));
vi.mock("./FloatingActionBar", () => ({
  default: ({
    selectionCount,
    onClear,
    onSetCollections,
    onSetTags,
    onSetSeries,
    onDelete,
  }: {
    selectionCount: number;
    onClear: () => void;
    onSetCollections: () => void;
    onSetTags: () => void;
    onSetSeries: () => void;
    onDelete: () => void;
  }) => (
    <div data-testid="floating-action-bar">
      Selection: {selectionCount}
      <button type="button" onClick={onClear}>
        Clear
      </button>
      <button type="button" onClick={onSetCollections}>
        Add to Bookshelf
      </button>
      <button type="button" onClick={onSetTags}>
        Set Tags
      </button>
      <button type="button" onClick={onSetSeries}>
        Set Series
      </button>
      <button type="button" onClick={onDelete}>
        Delete
      </button>
    </div>
  ),
}));

// Mock the dialog host so its close callbacks can be triggered.
vi.mock("./Dialog/BookshelfDialogs", () => ({
  default: ({
    dialogType,
    editSeriesOrderSeriesId,
    onBookDialogClose,
    onEditSeriesOrderClose,
  }: {
    dialogType: string | null;
    editSeriesOrderSeriesId: number | null;
    onBookDialogClose: () => void;
    onEditSeriesOrderClose: () => void;
  }) => (
    <div
      data-testid="bookshelf-dialogs"
      data-dialog-type={dialogType ?? ""}
      data-series-id={editSeriesOrderSeriesId ?? ""}
    >
      <button type="button" data-testid="book-dialog-close" onClick={onBookDialogClose}>
        Close
      </button>
      <button type="button" data-testid="edit-series-order-close" onClick={onEditSeriesOrderClose}>
        Close
      </button>
    </div>
  ),
}));

/** Renders under the app theme, which `BookGrid` reads its scrollbar size from. */
const render = (ui: React.ReactElement, options?: RenderOptions) =>
  baseRender(ui, {
    wrapper: ({ children }) => <ThemeProvider theme={testTheme}>{children}</ThemeProvider>,
    ...options,
  });

describe("BookGrid", () => {
  const mockDispatch = vi.fn();
  const mockHandleSelectionClick = vi.fn();
  const mockClearSelection = vi.fn();
  const mockOpenDialog = vi.fn();
  const mockCloseDialog = vi.fn();

  const defaultState = {
    settings: {
      bookshelf: {
        gridSize: 1,
        sortOrder: "name_asc",
        enableAutoScroll: false,
      },
      general: {
        appFontFamily: "sans-serif",
      },
    },
    collection: {
      searchText: "",
      books: [],
      collections: [],
      selectedId: 1,
      status: "idle",
    },
    tag: {
      selectedId: null,
      tags: [],
    },
    series: {
      series: [],
      selectedId: null,
    },
    reader: {
      book: null,
    },
    view: {
      activeView: "bookshelf",
    },
  };

  const mockSelectionValue = {
    selectedBookIds: new Set<number>(),
    toggleSelection: vi.fn(),
    setSelection: vi.fn(),
    clearSelection: mockClearSelection,
    handleSelectionClick: mockHandleSelectionClick,
  };

  const mockOpenEditSeriesOrderDialog = vi.fn();
  const mockDialogsValue = {
    dialogType: null,
    dialogBooks: [],
    dialogBookIds: [],
    editSeriesOrderSeriesId: null,
    openDialog: mockOpenDialog,
    openEditSeriesOrderDialog: mockOpenEditSeriesOrderDialog,
    closeDialog: mockCloseDialog,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useAppSelector).mockReset();
    vi.mocked(useAppDispatch).mockReset();
    vi.mocked(useAppDispatch).mockReturnValue(mockDispatch);
    vi.mocked(useAppSelector).mockImplementation(<T,>(selector: (state: RootState) => T): T => {
      return selector(defaultState as unknown as RootState);
    });
    vi.mocked(useResizeObserver).mockReturnValue(1000);
    vi.mocked(useReadingBookIndex).mockReturnValue(-1);
    vi.mocked(useBookSelection).mockReturnValue(
      mockSelectionValue as unknown as ReturnType<typeof useBookSelection>,
    );
    vi.mocked(useBookshelfDialogs).mockReturnValue(
      mockDialogsValue as unknown as ReturnType<typeof useBookshelfDialogs>,
    );
  });

  it("renders the loading state when status is loading", () => {
    vi.mocked(useAppSelector).mockImplementation(<T,>(selector: (state: RootState) => T): T => {
      return selector({
        ...defaultState,
        collection: {
          ...defaultState.collection,
          status: "loading",
        },
      } as unknown as RootState);
    });

    render(
      <BookSelectionContext.Provider value={mockSelectionValue}>
        <BookGrid />
      </BookSelectionContext.Provider>,
    );

    expect(screen.getByRole("progressbar")).toBeInTheDocument();
  });

  it("renders empty state when no books are present", () => {
    render(
      <BookSelectionContext.Provider value={mockSelectionValue}>
        <BookGrid />
      </BookSelectionContext.Provider>,
    );

    expect(screen.getByText("bookshelf.no-books")).toBeInTheDocument();
  });

  it("does not fetch books if active view is not bookshelf", () => {
    vi.mocked(useAppSelector).mockImplementation(<T,>(selector: (state: RootState) => T): T => {
      return selector({
        ...defaultState,
        view: { activeView: "history" },
      } as unknown as RootState);
    });

    render(
      <BookSelectionContext.Provider value={mockSelectionValue}>
        <BookGrid />
      </BookSelectionContext.Provider>,
    );

    // Initial fetch should only happen if view is bookshelf
    expect(mockDispatch).not.toHaveBeenCalled();
  });

  it("renders books and series in the grid", () => {
    const book = createMockBookWithState({ id: 1, displayName: "Standalone Book" });
    const series = createMockSeries({ id: 10, name: "Series Name" });
    const seriesBook = createMockBookWithState({
      id: 2,
      displayName: "Series Book",
      seriesId: 10,
    });

    vi.mocked(useAppSelector).mockImplementation(<T,>(selector: (state: RootState) => T): T => {
      return selector({
        ...defaultState,
        collection: {
          ...defaultState.collection,
          books: [book, seriesBook],
        },
        series: { ...defaultState.series, series: [series] },
      } as unknown as RootState);
    });

    render(
      <BookSelectionContext.Provider value={mockSelectionValue}>
        <BookGrid />
      </BookSelectionContext.Provider>,
    );

    expect(screen.getByText("Standalone Book")).toBeInTheDocument();
    expect(screen.getByText("Series Name")).toBeInTheDocument();
  });

  it("filters books by search text", () => {
    const book1 = createMockBookWithState({ id: 1, displayName: "Apple" });
    const book2 = createMockBookWithState({ id: 2, displayName: "Banana" });

    vi.mocked(useAppSelector).mockImplementation(<T,>(selector: (state: RootState) => T): T => {
      return selector({
        ...defaultState,
        collection: {
          ...defaultState.collection,
          searchText: "app",
          books: [book1, book2],
        },
      } as unknown as RootState);
    });

    render(
      <BookSelectionContext.Provider value={mockSelectionValue}>
        <BookGrid />
      </BookSelectionContext.Provider>,
    );

    expect(screen.getByText("Apple")).toBeInTheDocument();
    expect(screen.queryByText("Banana")).not.toBeInTheDocument();
  });

  it("shows no results message when search matches nothing", () => {
    vi.mocked(useAppSelector).mockImplementation(<T,>(selector: (state: RootState) => T): T => {
      return selector({
        ...defaultState,
        collection: {
          ...defaultState.collection,
          searchText: "nothing",
          books: [],
        },
      } as unknown as RootState);
    });

    render(
      <BookSelectionContext.Provider value={mockSelectionValue}>
        <BookGrid />
      </BookSelectionContext.Provider>,
    );

    expect(screen.getByText("bookshelf.no-search-results:nothing")).toBeInTheDocument();
  });

  it("handles grid size change", () => {
    render(
      <BookSelectionContext.Provider value={mockSelectionValue}>
        <BookGrid />
      </BookSelectionContext.Provider>,
    );

    fireEvent.click(screen.getByText("Increase"));
    expect(mockDispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        type: expect.stringContaining("updateSettings"),
        payload: { key: "bookshelf", value: expect.objectContaining({ gridSize: 2 }) },
      }),
    );
  });

  it("drills down into a series when clicked", () => {
    const series = createMockSeries({ id: 10, name: "Series Name" });
    const seriesBook = createMockBookWithState({
      id: 2,
      displayName: "Series Book",
      seriesId: 10,
    });

    vi.mocked(useAppSelector).mockImplementation(<T,>(selector: (state: RootState) => T): T => {
      return selector({
        ...defaultState,
        collection: {
          ...defaultState.collection,
          books: [seriesBook],
        },
        series: { ...defaultState.series, series: [series] },
      } as unknown as RootState);
    });

    render(
      <BookSelectionContext.Provider value={mockSelectionValue}>
        <BookGrid />
      </BookSelectionContext.Provider>,
    );

    fireEvent.click(screen.getByText("Series Name"));
    expect(mockDispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: 10, // setSelectedSeriesId payload
      }),
    );
    expect(mockDispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "collection/setSearchText",
        payload: "",
      }),
    );
  });

  it("calls handleSelectionClick when a book is clicked", () => {
    const book = createMockBookWithState({ id: 1, displayName: "Test Book" });

    vi.mocked(useAppSelector).mockImplementation(<T,>(selector: (state: RootState) => T): T => {
      return selector({
        ...defaultState,
        collection: {
          ...defaultState.collection,
          books: [book],
        },
      } as unknown as RootState);
    });

    render(
      <BookSelectionContext.Provider value={mockSelectionValue}>
        <BookGrid />
      </BookSelectionContext.Provider>,
    );

    fireEvent.click(screen.getByText("Test Book"));
    expect(mockHandleSelectionClick).toHaveBeenCalledWith(
      book,
      expect.anything(),
      expect.arrayContaining([book]),
      undefined,
    );
  });

  it("handles floating action bar actions", () => {
    const book = createMockBookWithState({ id: 1, displayName: "Test Book" });
    const mockSelection = {
      ...mockSelectionValue,
      selectedBookIds: new Set([1]),
    };

    vi.mocked(useAppSelector).mockImplementation(<T,>(selector: (state: RootState) => T): T => {
      return selector({
        ...defaultState,
        collection: {
          ...defaultState.collection,
          books: [book],
        },
      } as unknown as RootState);
    });

    vi.mocked(useBookSelection).mockReturnValue(
      mockSelection as unknown as ReturnType<typeof useBookSelection>,
    );

    render(
      <BookSelectionContext.Provider value={mockSelection}>
        <BookGrid />
      </BookSelectionContext.Provider>,
    );

    fireEvent.click(screen.getByText("Clear"));
    expect(mockClearSelection).toHaveBeenCalled();

    fireEvent.click(screen.getByText("Add to Bookshelf"));
    expect(mockOpenDialog).toHaveBeenCalledWith("set-collections", [book]);

    fireEvent.click(screen.getByText("Set Tags"));
    expect(mockOpenDialog).toHaveBeenCalledWith("set-tags", [book]);

    fireEvent.click(screen.getByText("Set Series"));
    expect(mockOpenDialog).toHaveBeenCalledWith("set-series", [book]);

    fireEvent.click(screen.getByText("Delete"));
    expect(mockOpenDialog).toHaveBeenCalledWith("delete-books", [book]);
  });

  it("handles keyboard navigation", () => {
    const book1 = createMockBookWithState({ id: 1, displayName: "Book 1" });
    const book2 = createMockBookWithState({ id: 2, displayName: "Book 2" });
    const series = createMockSeries({ id: 10, name: "Series" });

    const state = {
      ...defaultState,
      collection: {
        ...defaultState.collection,
        books: [book1, book2],
      },
      series: { ...defaultState.series, series: [series] },
    };

    vi.mocked(useAppSelector).mockImplementation(<T,>(selector: (state: RootState) => T): T => {
      return selector(state as unknown as RootState);
    });

    render(
      <BookSelectionContext.Provider value={mockSelectionValue}>
        <BookGrid />
      </BookSelectionContext.Provider>,
    );

    const container = screen.getByTestId("book-grid-container");

    // Start navigation with ArrowRight
    fireEvent.keyDown(container, { key: "ArrowRight" });
    fireEvent.keyDown(container, { key: "ArrowRight" });
    fireEvent.keyDown(container, { key: "ArrowLeft" });
    fireEvent.keyDown(container, { key: "ArrowDown" });
    fireEvent.keyDown(container, { key: "ArrowUp" });
    fireEvent.keyDown(container, { key: "End" });
    fireEvent.keyDown(container, { key: "Home" });
    fireEvent.keyDown(container, { key: "Enter" });
  });

  it("triggers actions on focused items via Enter key", () => {
    const book = createMockBookWithState({ id: 1, displayName: "Test Book" });
    const state = {
      ...defaultState,
      collection: {
        ...defaultState.collection,
        books: [book],
      },
    };

    vi.mocked(useAppSelector).mockImplementation(<T,>(selector: (state: RootState) => T): T => {
      return selector(state as unknown as RootState);
    });

    render(
      <BookSelectionContext.Provider value={mockSelectionValue}>
        <BookGrid />
      </BookSelectionContext.Provider>,
    );

    const container = screen.getByTestId("book-grid-container");

    // Focus and press Enter
    fireEvent.keyDown(container, { key: "ArrowRight" });
    fireEvent.keyDown(container, { key: "Enter" });

    expect(mockHandleSelectionClick).toHaveBeenCalledWith(
      book,
      expect.anything(),
      expect.arrayContaining([book]),
      undefined,
    );
  });

  it("calls onBookSelect when a book is clicked and no items are selected", () => {
    const book = createMockBookWithState({ id: 1, displayName: "Test Book" });
    const onBookSelect = vi.fn();
    const state = {
      ...defaultState,
      collection: {
        ...defaultState.collection,
        books: [book],
      },
    };

    vi.mocked(useAppSelector).mockImplementation(<T,>(selector: (state: RootState) => T): T => {
      return selector(state as unknown as RootState);
    });

    // Mock handleSelectionClick to call onBookSelect (simulating the real behavior)
    mockHandleSelectionClick.mockImplementation((b, _e, _books, onSelect) => {
      onSelect?.(b);
    });

    render(
      <BookSelectionContext.Provider value={mockSelectionValue}>
        <BookGrid onBookSelect={onBookSelect} />
      </BookSelectionContext.Provider>,
    );

    fireEvent.click(screen.getByText("Test Book"));
    expect(onBookSelect).toHaveBeenCalledWith(book);
  });

  it("handles keyboard navigation boundary conditions and other keys", () => {
    const book1 = createMockBookWithState({ id: 1, displayName: "A" });
    const book2 = createMockBookWithState({ id: 2, displayName: "B" });
    const state = {
      ...defaultState,
      collection: {
        ...defaultState.collection,
        books: [book1, book2],
      },
    };

    vi.mocked(useAppSelector).mockImplementation(<T,>(selector: (state: RootState) => T): T => {
      return selector(state as unknown as RootState);
    });

    render(
      <BookSelectionContext.Provider value={mockSelectionValue}>
        <BookGrid />
      </BookSelectionContext.Provider>,
    );

    const container = screen.getByTestId("book-grid-container");

    // Home/End
    fireEvent.keyDown(container, { key: "Home" });
    fireEvent.keyDown(container, { key: "End" });

    // Arrows from -1
    fireEvent.keyDown(container, { key: "ArrowLeft" }); // should go to 0
    fireEvent.keyDown(container, { key: "ArrowDown" }); // should go to 0
    fireEvent.keyDown(container, { key: "ArrowUp" }); // should go to 0

    // Space key
    fireEvent.keyDown(container, { key: " " });
    expect(mockHandleSelectionClick).toHaveBeenCalled();

    // Other key
    fireEvent.keyDown(container, { key: "Escape" });
  });

  it("handles empty grid keyboard navigation", () => {
    render(
      <BookSelectionContext.Provider value={mockSelectionValue}>
        <BookGrid />
      </BookSelectionContext.Provider>,
    );

    const container = screen.getByTestId("book-grid-container");
    fireEvent.keyDown(container, { key: "ArrowRight" });
    // Should not crash
  });

  it("sorts multiple items", () => {
    const book1 = createMockBookWithState({ id: 1, displayName: "B" });
    const book2 = createMockBookWithState({ id: 2, displayName: "A" });
    const state = {
      ...defaultState,
      collection: {
        ...defaultState.collection,
        books: [book1, book2],
      },
    };

    vi.mocked(useAppSelector).mockImplementation(<T,>(selector: (state: RootState) => T): T => {
      return selector(state as unknown as RootState);
    });

    render(
      <BookSelectionContext.Provider value={mockSelectionValue}>
        <BookGrid />
      </BookSelectionContext.Provider>,
    );

    expect(screen.getByText("A")).toBeInTheDocument();
    expect(screen.getByText("B")).toBeInTheDocument();
  });

  it("passes the open dialog to the dialog host", () => {
    vi.mocked(useBookshelfDialogs).mockReturnValue({
      ...mockDialogsValue,
      dialogType: "edit-series-order",
      editSeriesOrderSeriesId: 10,
    } as unknown as ReturnType<typeof useBookshelfDialogs>);

    render(
      <BookSelectionContext.Provider value={mockSelectionValue}>
        <BookGrid />
      </BookSelectionContext.Provider>,
    );

    const host = screen.getByTestId("bookshelf-dialogs");
    expect(host.dataset.dialogType).toBe("edit-series-order");
    expect(host.dataset.seriesId).toBe("10");
  });

  it("closing a book dialog also clears the selection; closing the edit-order dialog does not", () => {
    render(
      <BookSelectionContext.Provider value={mockSelectionValue}>
        <BookGrid />
      </BookSelectionContext.Provider>,
    );

    // Entering the bookshelf already clears the selection once on mount.
    const clearsOnMount = mockClearSelection.mock.calls.length;

    fireEvent.click(screen.getByTestId("book-dialog-close"));
    expect(mockCloseDialog).toHaveBeenCalledTimes(1);
    expect(mockClearSelection).toHaveBeenCalledTimes(clearsOnMount + 1);

    fireEvent.click(screen.getByTestId("edit-series-order-close"));
    expect(mockCloseDialog).toHaveBeenCalledTimes(2);
    expect(mockClearSelection).toHaveBeenCalledTimes(clearsOnMount + 1);
  });

  // A selection made in one view would act on books the user can no longer see
  it.each([
    ["collection", { collection: { ...defaultState.collection, selectedId: 2 } }],
    ["tag", { tag: { ...defaultState.tag, selectedId: 3 } }],
    ["series", { series: { ...defaultState.series, selectedId: 4 } }],
    ["search", { collection: { ...defaultState.collection, searchText: "x" } }],
  ])("clears the selection when the %s changes", (_, change) => {
    const { rerender } = render(
      <BookSelectionContext.Provider value={mockSelectionValue}>
        <BookGrid />
      </BookSelectionContext.Provider>,
    );
    const clearsOnMount = mockClearSelection.mock.calls.length;

    rerender(
      <BookSelectionContext.Provider value={mockSelectionValue}>
        <BookGrid />
      </BookSelectionContext.Provider>,
    );
    expect(mockClearSelection).toHaveBeenCalledTimes(clearsOnMount);

    vi.mocked(useAppSelector).mockImplementation(<T,>(selector: (state: RootState) => T): T => {
      return selector({ ...defaultState, ...change } as unknown as RootState);
    });
    rerender(
      <BookSelectionContext.Provider value={mockSelectionValue}>
        <BookGrid />
      </BookSelectionContext.Provider>,
    );
    expect(mockClearSelection).toHaveBeenCalledTimes(clearsOnMount + 1);
  });

  it("triggers series drill-down on focused series item via Enter key", () => {
    const series = createMockSeries({ id: 10, name: "Test Series" });
    const book = createMockBookWithState({ id: 1, seriesId: 10 });
    const state = {
      ...defaultState,
      collection: {
        ...defaultState.collection,
        books: [book],
      },
      series: { ...defaultState.series, series: [series] },
    };

    vi.mocked(useAppSelector).mockImplementation(<T,>(selector: (state: RootState) => T): T => {
      return selector(state as unknown as RootState);
    });

    render(
      <BookSelectionContext.Provider value={mockSelectionValue}>
        <BookGrid />
      </BookSelectionContext.Provider>,
    );

    const container = screen.getByTestId("book-grid-container");

    // Focus on the first item (should be the series because of sorting)
    fireEvent.keyDown(container, { key: "ArrowRight" });
    fireEvent.keyDown(container, { key: "Enter" });

    // Should call handleSeriesClick which dispatches setSelectedSeriesId
    expect(mockDispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: 10,
      }),
    );
  });

  it("calls openDialog from bookshelfActions context", () => {
    render(
      <BookSelectionContext.Provider value={mockSelectionValue}>
        <BookGrid />
      </BookSelectionContext.Provider>,
    );

    fireEvent.click(screen.getByTestId("context-open-dialog"));
    expect(mockOpenDialog).toHaveBeenCalledWith("set-collections", []);
  });

  it("filters books by tag", () => {
    const book1 = createMockBookWithState({ id: 1, displayName: "Tagged Book", tagIds: [5] });
    const book2 = createMockBookWithState({ id: 2, displayName: "Untagged Book" });

    vi.mocked(useAppSelector).mockImplementation(<T,>(selector: (state: RootState) => T): T => {
      return selector({
        ...defaultState,
        collection: {
          ...defaultState.collection,
          books: [book1, book2],
        },
        tag: { ...defaultState.tag, selectedId: 5 },
      } as unknown as RootState);
    });

    render(
      <BookSelectionContext.Provider value={mockSelectionValue}>
        <BookGrid />
      </BookSelectionContext.Provider>,
    );

    expect(screen.getByText("Tagged Book")).toBeInTheDocument();
    expect(screen.queryByText("Untagged Book")).not.toBeInTheDocument();
  });

  it("falls back to standalone books when series data is missing", () => {
    const book = createMockBookWithState({ id: 1, displayName: "Orphaned Book", seriesId: 99 });

    vi.mocked(useAppSelector).mockImplementation(<T,>(selector: (state: RootState) => T): T => {
      return selector({
        ...defaultState,
        collection: {
          ...defaultState.collection,
          books: [book],
        },
        series: { ...defaultState.series, series: [] }, // Missing series 99
      } as unknown as RootState);
    });

    render(
      <BookSelectionContext.Provider value={mockSelectionValue}>
        <BookGrid />
      </BookSelectionContext.Provider>,
    );

    expect(screen.getByText("Orphaned Book")).toBeInTheDocument();
  });

  it("renders books in a series when drilled down", () => {
    const series = createMockSeries({ id: 10, name: "Series Name" });
    const seriesBook = createMockBookWithState({
      id: 2,
      displayName: "Series Book",
      seriesId: 10,
    });
    const standaloneBook = createMockBookWithState({ id: 1, displayName: "Standalone" });

    vi.mocked(useAppSelector).mockImplementation(<T,>(selector: (state: RootState) => T): T => {
      return selector({
        ...defaultState,
        collection: {
          ...defaultState.collection,
          books: [seriesBook, standaloneBook],
        },
        series: { ...defaultState.series, series: [series], selectedId: 10 },
      } as unknown as RootState);
    });

    render(
      <BookSelectionContext.Provider value={mockSelectionValue}>
        <BookGrid />
      </BookSelectionContext.Provider>,
    );

    expect(screen.getByText("Series Book")).toBeInTheDocument();
    expect(screen.queryByText("Standalone")).not.toBeInTheDocument();
  });

  it("covers all keyboard navigation branches", () => {
    const book1 = createMockBookWithState({ id: 1, displayName: "A" });
    const book2 = createMockBookWithState({ id: 2, displayName: "B" });
    const book3 = createMockBookWithState({ id: 3, displayName: "C" });
    const book4 = createMockBookWithState({ id: 4, displayName: "D" });

    // 400px / 190px = 2 columns
    vi.mocked(useResizeObserver).mockReturnValue(400);

    vi.mocked(useAppSelector).mockImplementation(<T,>(selector: (state: RootState) => T): T => {
      return selector({
        ...defaultState,
        collection: {
          ...defaultState.collection,
          books: [book1, book2, book3, book4],
        },
      } as unknown as RootState);
    });

    const { unmount } = render(
      <BookSelectionContext.Provider value={mockSelectionValue}>
        <BookGrid />
      </BookSelectionContext.Provider>,
    );

    let container = screen.getByTestId("book-grid-container");

    // Test each arrow from -1 (fresh render for each to hit the true branch of focusedIndex === -1)
    fireEvent.keyDown(container, { key: "ArrowRight" });
    unmount();

    const { unmount: unmount2 } = render(
      <BookSelectionContext.Provider value={mockSelectionValue}>
        <BookGrid />
      </BookSelectionContext.Provider>,
    );
    container = screen.getByTestId("book-grid-container");
    fireEvent.keyDown(container, { key: "ArrowLeft" });
    unmount2();

    const { unmount: unmount3 } = render(
      <BookSelectionContext.Provider value={mockSelectionValue}>
        <BookGrid />
      </BookSelectionContext.Provider>,
    );
    container = screen.getByTestId("book-grid-container");
    fireEvent.keyDown(container, { key: "ArrowDown" });
    unmount3();

    render(
      <BookSelectionContext.Provider value={mockSelectionValue}>
        <BookGrid />
      </BookSelectionContext.Provider>,
    );
    container = screen.getByTestId("book-grid-container");
    fireEvent.keyDown(container, { key: "ArrowUp" });

    // Now test boundaries from non -1
    fireEvent.keyDown(container, { key: "ArrowRight" }); // -> 1
    fireEvent.keyDown(container, { key: "ArrowRight" }); // -> 2
    fireEvent.keyDown(container, { key: "ArrowRight" }); // -> 3
    fireEvent.keyDown(container, { key: "ArrowRight" }); // -> 3 (clamped)

    fireEvent.keyDown(container, { key: "ArrowDown" }); // -> 3 (clamped)
    fireEvent.keyDown(container, { key: "ArrowLeft" }); // -> 2
    fireEvent.keyDown(container, { key: "ArrowUp" }); // -> 0 (2 - 2)
    fireEvent.keyDown(container, { key: "ArrowUp" }); // -> 0 (clamped)
  });

  it("sorts books in drill-down mode by seriesOrder", () => {
    const series = createMockSeries({ id: 10, name: "Series" });
    const bookB = createMockBookWithState({
      id: 2,
      displayName: "B",
      seriesId: 10,
      seriesOrder: 2,
    });
    const bookA = createMockBookWithState({
      id: 1,
      displayName: "A",
      seriesId: 10,
      seriesOrder: 1,
    });
    const bookC = createMockBookWithState({
      id: 3,
      displayName: "C",
      seriesId: 10,
      seriesOrder: null,
    });

    vi.mocked(useAppSelector).mockImplementation(<T,>(selector: (state: RootState) => T): T => {
      return selector({
        ...defaultState,
        collection: {
          ...defaultState.collection,
          books: [bookC, bookB, bookA],
        },
        series: { ...defaultState.series, series: [series], selectedId: 10 },
      } as unknown as RootState);
    });

    const { container } = render(
      <BookSelectionContext.Provider value={mockSelectionValue}>
        <BookGrid />
      </BookSelectionContext.Provider>,
    );

    // Verify visual rendering (A should be first, B second, C last because of null order)
    const elements = container.querySelectorAll(".MuiTypography-root");
    const textContents = Array.from(elements).map((e) => e.textContent);

    // We expect the text to contain A, B, C in that order. Since Grid virtualizes, it renders them in DOM order
    expect(textContents).toEqual(expect.arrayContaining(["A", "B", "C"]));

    const indexA = textContents.indexOf("A");
    const indexB = textContents.indexOf("B");
    const indexC = textContents.indexOf("C");

    expect(indexA).toBeLessThan(indexB);
    expect(indexB).toBeLessThan(indexC);
  });

  it("groups multiple books in the same series", () => {
    const series = createMockSeries({ id: 10, name: "Series" });
    const book1 = createMockBookWithState({ id: 1, displayName: "Book 1", seriesId: 10 });
    const book2 = createMockBookWithState({ id: 2, displayName: "Book 2", seriesId: 10 });

    vi.mocked(useAppSelector).mockImplementation(<T,>(selector: (state: RootState) => T): T => {
      return selector({
        ...defaultState,
        collection: {
          ...defaultState.collection,
          books: [book1, book2],
        },
        series: { ...defaultState.series, series: [series] },
      } as unknown as RootState);
    });

    render(
      <BookSelectionContext.Provider value={mockSelectionValue}>
        <BookGrid />
      </BookSelectionContext.Provider>,
    );

    expect(screen.getByText("Series")).toBeInTheDocument();
  });

  it("does not activate a stale focus index after the list shrinks", () => {
    const book1 = createMockBookWithState({ id: 1, displayName: "Apple" });
    const book2 = createMockBookWithState({ id: 2, displayName: "Banana" });

    let currentState = {
      ...defaultState,
      collection: {
        ...defaultState.collection,
        books: [book1, book2],
      },
    };

    vi.mocked(useAppSelector).mockImplementation(<T,>(selector: (state: RootState) => T): T => {
      return selector(currentState as unknown as RootState);
    });

    const { rerender } = render(
      <BookSelectionContext.Provider value={mockSelectionValue}>
        <BookGrid />
      </BookSelectionContext.Provider>,
    );

    const container = screen.getByTestId("book-grid-container");

    // Focus the last item (index 1).
    fireEvent.keyDown(container, { key: "ArrowRight" });
    fireEvent.keyDown(container, { key: "ArrowRight" });

    // Shrink the list via search so only "Apple" (index 0) remains; the focus
    // (index 1) is now out of range.
    currentState = {
      ...currentState,
      collection: {
        ...currentState.collection,
        searchText: "app",
      },
    };
    rerender(
      <BookSelectionContext.Provider value={mockSelectionValue}>
        <BookGrid />
      </BookSelectionContext.Provider>,
    );

    mockHandleSelectionClick.mockClear();

    // Pressing Enter must neither throw nor activate the stale index.
    expect(() => fireEvent.keyDown(container, { key: "Enter" })).not.toThrow();
    expect(mockHandleSelectionClick).not.toHaveBeenCalled();
  });

  it("calls useReadingBookIndex with the reading book from state", () => {
    const readingBook = createMockBookWithState({ id: 5, displayName: "Reading Book" });
    const state = {
      ...defaultState,
      reader: {
        book: readingBook,
      },
      collection: {
        ...defaultState.collection,
        books: [readingBook],
      },
    };

    vi.mocked(useAppSelector).mockImplementation(<T,>(selector: (state: RootState) => T): T => {
      return selector(state as unknown as RootState);
    });

    render(
      <BookSelectionContext.Provider value={mockSelectionValue}>
        <BookGrid />
      </BookSelectionContext.Provider>,
    );

    expect(useReadingBookIndex).toHaveBeenCalledWith(
      readingBook,
      expect.arrayContaining([expect.objectContaining({ data: readingBook })]),
    );
  });

  it("moves to the level that holds the reading book", () => {
    render(
      <BookSelectionContext.Provider value={mockSelectionValue}>
        <BookGrid />
      </BookSelectionContext.Provider>,
    );

    expect(useRevealReadingBook).toHaveBeenCalled();
  });

  it("does not observe or render cards while isLayoutReady is false", () => {
    const book = createMockBookWithState({ id: 1, displayName: "Deferred Book" });
    vi.mocked(useAppSelector).mockImplementation(<T,>(selector: (state: RootState) => T): T => {
      return selector({
        ...defaultState,
        collection: { ...defaultState.collection, books: [book] },
      } as unknown as RootState);
    });
    vi.mocked(useResizeObserver).mockReturnValue(1000);

    const { rerender } = render(
      <BookSelectionContext.Provider value={mockSelectionValue}>
        <BookGrid isLayoutReady={false} />
      </BookSelectionContext.Provider>,
    );

    expect(useResizeObserver).toHaveBeenLastCalledWith(expect.any(Object), 100, false);
    expect(screen.getByTestId("book-grid-container")).toBeInTheDocument();
    expect(screen.queryByText("Deferred Book")).not.toBeInTheDocument();

    rerender(
      <BookSelectionContext.Provider value={mockSelectionValue}>
        <BookGrid isLayoutReady={true} />
      </BookSelectionContext.Provider>,
    );

    expect(useResizeObserver).toHaveBeenLastCalledWith(expect.any(Object), 100, true);
    expect(screen.getByText("Deferred Book")).toBeInTheDocument();
  });

  it("defers rendering grid cards until containerWidth is measured", () => {
    const book = createMockBookWithState({ id: 1, displayName: "Hidden Book" });
    vi.mocked(useAppSelector).mockImplementation(<T,>(selector: (state: RootState) => T): T => {
      return selector({
        ...defaultState,
        collection: { ...defaultState.collection, books: [book] },
      } as unknown as RootState);
    });
    vi.mocked(useResizeObserver).mockReturnValue(0);

    const { rerender } = render(
      <BookSelectionContext.Provider value={mockSelectionValue}>
        <BookGrid />
      </BookSelectionContext.Provider>,
    );

    expect(screen.getByTestId("book-grid-container")).toBeInTheDocument();
    expect(screen.queryByText("Hidden Book")).not.toBeInTheDocument();

    vi.mocked(useResizeObserver).mockReturnValue(1000);
    rerender(
      <BookSelectionContext.Provider value={mockSelectionValue}>
        <BookGrid />
      </BookSelectionContext.Provider>,
    );

    expect(screen.getByText("Hidden Book")).toBeInTheDocument();
  });

  it("still renders the grid when containerWidth is positive but narrower than the scrollbar", () => {
    const book = createMockBookWithState({ id: 1, displayName: "Narrow Book" });
    vi.mocked(useAppSelector).mockImplementation(<T,>(selector: (state: RootState) => T): T => {
      return selector({
        ...defaultState,
        collection: { ...defaultState.collection, books: [book] },
      } as unknown as RootState);
    });
    vi.mocked(useResizeObserver).mockReturnValue(5);

    render(
      <BookSelectionContext.Provider value={mockSelectionValue}>
        <BookGrid />
      </BookSelectionContext.Provider>,
    );

    expect(screen.getByText("Narrow Book")).toBeInTheDocument();
  });

  it("still renders loading and empty states while layout or width is not ready", () => {
    vi.mocked(useResizeObserver).mockReturnValue(0);

    const { rerender } = render(
      <BookSelectionContext.Provider value={mockSelectionValue}>
        <BookGrid isLayoutReady={false} />
      </BookSelectionContext.Provider>,
    );
    expect(screen.getByText("bookshelf.no-books")).toBeInTheDocument();

    vi.mocked(useAppSelector).mockImplementation(<T,>(selector: (state: RootState) => T): T => {
      return selector({
        ...defaultState,
        collection: { ...defaultState.collection, status: "loading" },
      } as unknown as RootState);
    });
    rerender(
      <BookSelectionContext.Provider value={mockSelectionValue}>
        <BookGrid isLayoutReady={false} />
      </BookSelectionContext.Provider>,
    );
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
  });

  it("ignores keyboard navigation without throwing when grid is unmounted (grid === null)", () => {
    const book = createMockBookWithState({ id: 1, displayName: "Unmeasured Book" });
    const onBookSelect = vi.fn();
    vi.mocked(useAppSelector).mockImplementation(<T,>(selector: (state: RootState) => T): T => {
      return selector({
        ...defaultState,
        collection: { ...defaultState.collection, books: [book] },
      } as unknown as RootState);
    });
    vi.mocked(useResizeObserver).mockReturnValue(0);

    const mockedGridRef = vi.mocked(useGridCallbackRef);
    const previousImpl = mockedGridRef.getMockImplementation();
    mockedGridRef.mockReturnValue([null, vi.fn()]);
    try {
      render(
        <BookSelectionContext.Provider value={mockSelectionValue}>
          <BookGrid onBookSelect={onBookSelect} />
        </BookSelectionContext.Provider>,
      );

      const container = screen.getByTestId("book-grid-container");
      expect(() => {
        fireEvent.keyDown(container, { key: "ArrowRight" });
        fireEvent.keyDown(container, { key: "Enter" });
      }).not.toThrow();
      expect(mockHandleSelectionClick).not.toHaveBeenCalled();
      expect(onBookSelect).not.toHaveBeenCalled();
    } finally {
      if (previousImpl) {
        mockedGridRef.mockImplementation(previousImpl);
      }
    }
  });
});
