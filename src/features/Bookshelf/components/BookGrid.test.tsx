import { ThemeProvider } from "@mui/material";
import {
  render as baseRender,
  fireEvent,
  type RenderOptions,
  screen,
} from "@testing-library/react";
import { useGridCallbackRef } from "react-window";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useElementSize } from "../../../hooks/useElementSize";
import { type RootState, useAppDispatch, useAppSelector, useAppStore } from "../../../store/store";
import { createMockBookWithState, createMockSeries } from "../../../test/factories";
import { testTheme } from "../../../test/theme";
import { BookshelfKeyboardProvider } from "../BookshelfKeyboardContext";
import { useBookshelfDialogs } from "../hooks/useBookshelfDialogs";
import { useReadingBookIndex } from "../hooks/useReadingBookIndex";
import { useRevealReadingBook } from "../hooks/useRevealReadingBook";
import { clearBookSelection, toggleBookSelection } from "../selectionSlice";
import BookGrid from "./BookGrid";
import { useBookshelfActions } from "./BookshelfActionsContext";

// Mocks
vi.mock("../../../store/store");
vi.mock("../hooks/useBookshelfDialogs");
vi.mock("../hooks/useReadingBookIndex");
vi.mock("../hooks/useRevealReadingBook");
vi.mock("../../../hooks/useElementSize");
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
          onClick={() =>
            openDialog("set-collections", [], { onSelection: false, origin: { kind: "pointer" } })
          }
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
    onBookDialogClose: (outcome: "confirmed" | "cancelled") => void;
    onEditSeriesOrderClose: () => void;
  }) => (
    <div
      data-testid="bookshelf-dialogs"
      data-dialog-type={dialogType ?? ""}
      data-series-id={editSeriesOrderSeriesId ?? ""}
    >
      <button
        type="button"
        data-testid="book-dialog-cancel"
        onClick={() => onBookDialogClose("cancelled")}
      >
        Cancel
      </button>
      <button
        type="button"
        data-testid="book-dialog-confirm"
        onClick={() => onBookDialogClose("confirmed")}
      >
        Confirm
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
    wrapper: ({ children }) => (
      <ThemeProvider theme={testTheme}>
        <BookshelfKeyboardProvider isActive={false}>{children}</BookshelfKeyboardProvider>
      </ThemeProvider>
    ),
    ...options,
  });

describe("BookGrid", () => {
  const mockDispatch = vi.fn();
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
      shortcuts: { reader: {}, sidePane: {}, bookshelf: {}, global: {}, settingsWindow: {} },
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
    bookshelfSelection: { selectedIds: {}, selectedCount: 0, anchorBookId: null },
  };

  const mockOpenEditSeriesOrderDialog = vi.fn();
  const mockDialogsValue = {
    dialogType: null,
    dialogBooks: [],
    dialogBookIds: [],
    editSeriesOrderSeriesId: null,
    dialogOnSelection: false,
    dialogOrigin: { kind: "pointer" },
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
    vi.mocked(useElementSize).mockReturnValue({ width: 1000, height: 800 });
    vi.mocked(useReadingBookIndex).mockReturnValue(-1);
    // The store BookGrid reads in its handlers is whatever state the selector mock serves.
    vi.mocked(useAppStore).mockReturnValue({
      getState: () => {
        let state: RootState | undefined;
        vi.mocked(useAppSelector).getMockImplementation()?.((s: RootState) => {
          state = s;
          return s;
        });
        return state as RootState;
      },
      dispatch: mockDispatch,
    } as unknown as ReturnType<typeof useAppStore>);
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

    render(<BookGrid />);

    expect(screen.getByRole("progressbar")).toBeInTheDocument();
  });

  it("renders empty state when no books are present", () => {
    render(<BookGrid />);

    expect(screen.getByText("bookshelf.no-books")).toBeInTheDocument();
  });

  it("does not fetch books if active view is not bookshelf", () => {
    vi.mocked(useAppSelector).mockImplementation(<T,>(selector: (state: RootState) => T): T => {
      return selector({
        ...defaultState,
        view: { activeView: "history" },
      } as unknown as RootState);
    });

    render(<BookGrid />);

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

    render(<BookGrid />);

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

    render(<BookGrid />);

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

    render(<BookGrid />);

    expect(screen.getByText("bookshelf.no-search-results:nothing")).toBeInTheDocument();
  });

  it("handles grid size change", () => {
    render(<BookGrid />);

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

    render(<BookGrid />);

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

  it("opens a clicked book when nothing is selected", () => {
    const book = createMockBookWithState({ id: 1, displayName: "Test Book" });
    const onBookSelect = vi.fn();

    vi.mocked(useAppSelector).mockImplementation(<T,>(selector: (state: RootState) => T): T => {
      return selector({
        ...defaultState,
        collection: {
          ...defaultState.collection,
          books: [book],
        },
      } as unknown as RootState);
    });

    render(<BookGrid onBookSelect={onBookSelect} />);

    fireEvent.click(screen.getByText("Test Book"));
    expect(onBookSelect).toHaveBeenCalledWith(book);
  });

  it("handles floating action bar actions", () => {
    const book = createMockBookWithState({ id: 1, displayName: "Test Book" });

    vi.mocked(useAppSelector).mockImplementation(<T,>(selector: (state: RootState) => T): T => {
      return selector({
        ...defaultState,
        collection: {
          ...defaultState.collection,
          books: [book],
        },
        bookshelfSelection: { selectedIds: { 1: true }, selectedCount: 1, anchorBookId: 1 },
      } as unknown as RootState);
    });

    render(<BookGrid />);

    fireEvent.click(screen.getByText("Clear"));
    expect(mockDispatch).toHaveBeenCalledWith(clearBookSelection());

    fireEvent.click(screen.getByText("Add to Bookshelf"));
    const fromBar = { onSelection: true, origin: { kind: "actionBar" } };
    expect(mockOpenDialog).toHaveBeenCalledWith("set-collections", [book], fromBar);

    fireEvent.click(screen.getByText("Set Tags"));
    expect(mockOpenDialog).toHaveBeenCalledWith("set-tags", [book], fromBar);

    fireEvent.click(screen.getByText("Set Series"));
    expect(mockOpenDialog).toHaveBeenCalledWith("set-series", [book], fromBar);

    fireEvent.click(screen.getByText("Delete"));
    expect(mockOpenDialog).toHaveBeenCalledWith("delete-books", [book], fromBar);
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

    render(<BookGrid />);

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

    const onBookSelect = vi.fn();
    render(<BookGrid onBookSelect={onBookSelect} />);

    const container = screen.getByTestId("book-grid-container");

    // Focus and press Enter
    fireEvent.keyDown(container, { key: "ArrowRight" });
    fireEvent.keyDown(container, { key: "Enter" });

    expect(onBookSelect).toHaveBeenCalledWith(book);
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

    render(<BookGrid onBookSelect={onBookSelect} />);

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

    const onBookSelect = vi.fn();
    render(<BookGrid onBookSelect={onBookSelect} />);

    const container = screen.getByTestId("book-grid-container");

    // Home/End
    fireEvent.keyDown(container, { key: "Home" });
    fireEvent.keyDown(container, { key: "End" });

    // Arrows from -1
    fireEvent.keyDown(container, { key: "ArrowLeft" }); // should go to 0
    fireEvent.keyDown(container, { key: "ArrowDown" }); // should go to 0
    fireEvent.keyDown(container, { key: "ArrowUp" }); // should go to 0

    // Space selects the focused book; it does not open it.
    fireEvent.keyDown(container, { key: " " });
    expect(onBookSelect).not.toHaveBeenCalled();
    expect(mockDispatch).toHaveBeenCalledWith(toggleBookSelection(1));

    // Other key
    fireEvent.keyDown(container, { key: "Escape" });
  });

  it("handles empty grid keyboard navigation", () => {
    render(<BookGrid />);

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

    render(<BookGrid />);

    expect(screen.getByText("A")).toBeInTheDocument();
    expect(screen.getByText("B")).toBeInTheDocument();
  });

  it("passes the open dialog to the dialog host", () => {
    vi.mocked(useBookshelfDialogs).mockReturnValue({
      ...mockDialogsValue,
      dialogType: "edit-series-order",
      editSeriesOrderSeriesId: 10,
    } as unknown as ReturnType<typeof useBookshelfDialogs>);

    render(<BookGrid />);

    const host = screen.getByTestId("bookshelf-dialogs");
    expect(host.dataset.dialogType).toBe("edit-series-order");
    expect(host.dataset.seriesId).toBe("10");
  });

  it("a book dialog clears the selection only when confirmed on the selection", () => {
    const clears = () =>
      mockDispatch.mock.calls.filter(([action]) => clearBookSelection.match(action)).length;
    // A dialog is open; its results close it.
    vi.mocked(useBookshelfDialogs).mockReturnValue({
      ...mockDialogsValue,
      dialogType: "set-tags",
      dialogSession: 1,
      dialogOnSelection: true,
    } as unknown as ReturnType<typeof useBookshelfDialogs>);
    const { unmount } = render(<BookGrid />);

    fireEvent.click(screen.getByTestId("book-dialog-cancel"));
    expect(mockCloseDialog).toHaveBeenCalledTimes(1);
    expect(clears()).toBe(0);

    fireEvent.click(screen.getByTestId("book-dialog-confirm"));
    expect(mockCloseDialog).toHaveBeenCalledTimes(2);
    expect(clears()).toBe(1);

    fireEvent.click(screen.getByTestId("edit-series-order-close"));
    expect(mockCloseDialog).toHaveBeenCalledTimes(3);
    expect(clears()).toBe(1);
    unmount();

    vi.mocked(useBookshelfDialogs).mockReturnValue({
      ...mockDialogsValue,
      dialogType: "set-tags",
      dialogSession: 2,
    } as unknown as ReturnType<typeof useBookshelfDialogs>);
    render(<BookGrid />);
    fireEvent.click(screen.getByTestId("book-dialog-confirm"));
    expect(clears()).toBe(1);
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

    render(<BookGrid />);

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
    render(<BookGrid />);

    fireEvent.click(screen.getByTestId("context-open-dialog"));
    expect(mockOpenDialog).toHaveBeenCalledWith("set-collections", [], {
      onSelection: false,
      origin: { kind: "pointer" },
    });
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

    render(<BookGrid />);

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

    render(<BookGrid />);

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

    render(<BookGrid />);

    expect(screen.getByText("Series Book")).toBeInTheDocument();
    expect(screen.queryByText("Standalone")).not.toBeInTheDocument();
  });

  it("covers all keyboard navigation branches", () => {
    const book1 = createMockBookWithState({ id: 1, displayName: "A" });
    const book2 = createMockBookWithState({ id: 2, displayName: "B" });
    const book3 = createMockBookWithState({ id: 3, displayName: "C" });
    const book4 = createMockBookWithState({ id: 4, displayName: "D" });

    // 400px / 190px = 2 columns
    vi.mocked(useElementSize).mockReturnValue({ width: 400, height: 800 });

    vi.mocked(useAppSelector).mockImplementation(<T,>(selector: (state: RootState) => T): T => {
      return selector({
        ...defaultState,
        collection: {
          ...defaultState.collection,
          books: [book1, book2, book3, book4],
        },
      } as unknown as RootState);
    });

    const { unmount } = render(<BookGrid />);

    let container = screen.getByTestId("book-grid-container");

    // Test each arrow from -1 (fresh render for each to hit the true branch of focusedIndex === -1)
    fireEvent.keyDown(container, { key: "ArrowRight" });
    unmount();

    const { unmount: unmount2 } = render(<BookGrid />);
    container = screen.getByTestId("book-grid-container");
    fireEvent.keyDown(container, { key: "ArrowLeft" });
    unmount2();

    const { unmount: unmount3 } = render(<BookGrid />);
    container = screen.getByTestId("book-grid-container");
    fireEvent.keyDown(container, { key: "ArrowDown" });
    unmount3();

    render(<BookGrid />);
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

    const { container } = render(<BookGrid />);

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

    render(<BookGrid />);

    expect(screen.getByText("Series")).toBeInTheDocument();
  });

  it("keeps the focus in range after the list shrinks", () => {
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

    const onBookSelect = vi.fn();
    const { rerender } = render(<BookGrid onBookSelect={onBookSelect} />);

    const container = screen.getByTestId("book-grid-container");

    // Focus the last item (index 1).
    fireEvent.keyDown(container, { key: "ArrowRight" });
    fireEvent.keyDown(container, { key: "ArrowRight" });

    // Shrink the list via search so only "Apple" (index 0) remains; the focus
    // (index 1) moves to the last item left.
    currentState = {
      ...currentState,
      collection: {
        ...currentState.collection,
        searchText: "app",
      },
    };
    rerender(<BookGrid onBookSelect={onBookSelect} />);
    mockDispatch.mockClear();

    fireEvent.keyDown(container, { key: "Enter" });
    expect(onBookSelect).toHaveBeenCalledWith(book1);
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

    render(<BookGrid />);

    expect(useReadingBookIndex).toHaveBeenCalledWith(
      readingBook,
      expect.arrayContaining([expect.objectContaining({ data: readingBook })]),
    );
  });

  it("moves to the level that holds the reading book", () => {
    render(<BookGrid />);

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
    vi.mocked(useElementSize).mockReturnValue({ width: 1000, height: 800 });

    const { rerender } = render(<BookGrid isLayoutReady={false} />);

    expect(useElementSize).toHaveBeenLastCalledWith(expect.any(Object), 100, false);
    expect(screen.getByTestId("book-grid-container")).toBeInTheDocument();
    expect(screen.queryByText("Deferred Book")).not.toBeInTheDocument();

    rerender(<BookGrid isLayoutReady={true} />);

    expect(useElementSize).toHaveBeenLastCalledWith(expect.any(Object), 100, true);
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
    vi.mocked(useElementSize).mockReturnValue({ width: 0, height: 0 });

    const { rerender } = render(<BookGrid />);

    expect(screen.getByTestId("book-grid-container")).toBeInTheDocument();
    expect(screen.queryByText("Hidden Book")).not.toBeInTheDocument();

    vi.mocked(useElementSize).mockReturnValue({ width: 1000, height: 800 });
    rerender(<BookGrid />);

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
    vi.mocked(useElementSize).mockReturnValue({ width: 5, height: 800 });

    render(<BookGrid />);

    expect(screen.getByText("Narrow Book")).toBeInTheDocument();
  });

  it("does not render the grid until the height leaves room below the padding", () => {
    const book = createMockBookWithState({ id: 1, displayName: "Short Book" });
    vi.mocked(useAppSelector).mockImplementation(<T,>(selector: (state: RootState) => T): T => {
      return selector({
        ...defaultState,
        collection: { ...defaultState.collection, books: [book] },
      } as unknown as RootState);
    });
    vi.mocked(useElementSize).mockReturnValue({ width: 1000, height: 60 });

    const { rerender } = render(<BookGrid />);
    expect(screen.queryByText("Short Book")).not.toBeInTheDocument();

    vi.mocked(useElementSize).mockReturnValue({ width: 1000, height: 800 });
    rerender(<BookGrid />);
    expect(screen.getByText("Short Book")).toBeInTheDocument();
  });

  it("gives the grid its measured viewport from the first render", () => {
    const book = createMockBookWithState({ id: 1, displayName: "Sized Book" });
    vi.mocked(useAppSelector).mockImplementation(<T,>(selector: (state: RootState) => T): T => {
      return selector({
        ...defaultState,
        collection: { ...defaultState.collection, books: [book] },
      } as unknown as RootState);
    });
    vi.mocked(useElementSize).mockReturnValue({ width: 1000, height: 800 });

    render(<BookGrid />);

    const grid = screen.getByTestId("virtualized-grid");
    expect(grid).toHaveAttribute(
      "data-default-width",
      String(1000 - testTheme.customScrollbar.width),
    );
    // The bottom padding is outside react-window's content box.
    expect(grid).toHaveAttribute("data-default-height", "740");
  });

  it("still renders loading and empty states while layout or width is not ready", () => {
    vi.mocked(useElementSize).mockReturnValue({ width: 0, height: 0 });

    const { rerender } = render(<BookGrid isLayoutReady={false} />);
    expect(screen.getByText("bookshelf.no-books")).toBeInTheDocument();

    vi.mocked(useAppSelector).mockImplementation(<T,>(selector: (state: RootState) => T): T => {
      return selector({
        ...defaultState,
        collection: { ...defaultState.collection, status: "loading" },
      } as unknown as RootState);
    });
    rerender(<BookGrid isLayoutReady={false} />);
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
    vi.mocked(useElementSize).mockReturnValue({ width: 0, height: 0 });

    const mockedGridRef = vi.mocked(useGridCallbackRef);
    const previousImpl = mockedGridRef.getMockImplementation();
    mockedGridRef.mockReturnValue([null, vi.fn()]);
    try {
      render(<BookGrid onBookSelect={onBookSelect} />);

      const container = screen.getByTestId("book-grid-container");
      expect(() => {
        fireEvent.keyDown(container, { key: "ArrowRight" });
        fireEvent.keyDown(container, { key: "Enter" });
      }).not.toThrow();
      expect(onBookSelect).not.toHaveBeenCalled();
    } finally {
      if (previousImpl) {
        mockedGridRef.mockImplementation(previousImpl);
      }
    }
  });
});
