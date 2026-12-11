import { ThemeProvider } from "@mui/material";
import { render as baseRender, type RenderOptions, screen, waitFor } from "@testing-library/react";
import { useEffect, useRef } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useElementSize } from "../../../hooks/useElementSize";
import { type RootState, useAppDispatch, useAppSelector } from "../../../store/store";
import { createMockBookWithState } from "../../../test/factories";
import { testTheme } from "../../../test/theme";
import { BookshelfKeyboardProvider } from "../BookshelfKeyboardContext";
import { useBookshelfDialogs } from "../hooks/useBookshelfDialogs";
import BookGrid from "./BookGrid";

// This suite focuses on the auto-scroll latch. Unlike BookGrid.test.tsx it uses the
// REAL useReadingBookIndex so the reading-book index actually resolves, and mocks
// react-window so grid.scrollToCell can be observed.

const mockScrollToCell = vi.fn();

vi.mock("../../../store/store");
vi.mock("../hooks/useBookshelfDialogs");
vi.mock("../../../hooks/useElementSize");
vi.mock("../slice", async (importOriginal) => await importOriginal<typeof import("../slice")>());
vi.mock("../seriesSlice", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../seriesSlice")>();
  return { ...actual, fetchSeries: vi.fn(() => ({ type: "fetchSeries" })) };
});
vi.mock("../tagSlice", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../tagSlice")>();
  return { ...actual, fetchTags: vi.fn(() => ({ type: "fetchTags" })) };
});
vi.mock("../../Settings/slice", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../Settings/slice")>();
  return {
    ...actual,
    updateSettings: vi.fn((payload) => ({ type: "settings/updateSettings", payload })),
  };
});
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  Trans: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

// Mock react-window so the grid imperative handle (scrollToCell) is observable.
vi.mock("react-window", () => ({
  useGridCallbackRef: (initial: unknown) => {
    const { useState } = require("react");
    return useState(initial);
  },
  Grid: ({
    gridRef,
    defaultScrollTop,
  }: {
    gridRef: (handle: unknown) => void;
    defaultScrollTop?: number;
  }) => {
    const element = useRef<HTMLDivElement>(null);
    useEffect(() => {
      gridRef({ scrollToCell: mockScrollToCell, element: element.current });
    }, [gridRef]);
    return <div ref={element} data-testid="mock-grid" data-default-scroll-top={defaultScrollTop} />;
  },
}));

// Child components that are irrelevant to this suite.
vi.mock("./BookshelfToolbar", () => ({ default: () => <div data-testid="bookshelf-toolbar" /> }));
vi.mock("./GridSizeControl", () => ({ default: () => <div data-testid="grid-size-control" /> }));
vi.mock("./FloatingActionBar", () => ({
  default: () => <div data-testid="floating-action-bar" />,
}));
vi.mock("./Dialog/SetCollectionsDialog", () => ({ default: () => null }));
vi.mock("./Dialog/SetBookTagsDialog", () => ({ default: () => null }));
vi.mock("./Dialog/SetSeriesDialog", () => ({ default: () => null }));
vi.mock("./Dialog/BookDeleteDialog", () => ({ default: () => null }));
vi.mock("./Dialog/EditSeriesOrderDialog", () => ({ default: () => null }));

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

// The reading book's scroll; the focus's own "smart" scrolls do not jump.
const toReadingBook = expect.objectContaining({ behavior: "instant" });

describe("BookGrid auto-scroll latch", () => {
  const mockDispatch = vi.fn();
  const baseState = {
    settings: {
      bookshelf: { gridSize: 1, sortOrder: "name_asc", enableAutoScroll: true },
      general: { appFontFamily: "sans-serif" },
      shortcuts: { reader: {}, sidePane: {}, bookshelf: {}, global: {}, settingsWindow: {} },
    },
    collection: {
      searchText: "",
      books: [] as unknown[],
      collections: [],
      selectedId: 1,
      status: "idle",
    },
    tag: { selectedId: null, tags: [] },
    series: {
      series: [],
      selectedId: null,
    },
    reader: { book: null as unknown },
    view: { activeView: "bookshelf" },
    bookshelfSelection: { selectedIds: {}, selectedCount: 0, anchorBookId: null },
  };

  const makeState = (books: unknown[], readingBook: unknown) => ({
    ...baseState,
    collection: { ...baseState.collection, books },
    reader: { book: readingBook },
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useAppDispatch).mockReturnValue(mockDispatch);
    vi.mocked(useElementSize).mockReturnValue({ width: 1000, height: 800 });
    vi.mocked(useBookshelfDialogs).mockReturnValue({
      dialogType: null,
      selectedBookIds: [],
      selectedBooks: [],
      dialogOnSelection: false,
      dialogOrigin: { kind: "pointer" },
      openDialog: vi.fn(),
      closeDialog: vi.fn(),
    } as unknown as ReturnType<typeof useBookshelfDialogs>);
  });

  it("scrolls to the reading book once its index resolves after books finish loading", async () => {
    const otherBook = createMockBookWithState({ id: 1, displayName: "Other" });
    const readingBook = createMockBookWithState({ id: 5, displayName: "Reading" });

    // Initially the reading book is not yet in the loaded list (index -1) but a
    // reading book exists, so the latch must stay off.
    let state = makeState([otherBook], readingBook);
    vi.mocked(useAppSelector).mockImplementation(
      <T,>(selector: (s: RootState) => T): T => selector(state as unknown as RootState),
    );

    const { rerender } = render(<BookGrid />);

    // No scroll to the reading book yet: it has not resolved into the list.
    await waitFor(() => {
      expect(mockScrollToCell).not.toHaveBeenCalledWith(toReadingBook);
    });

    // Books finish loading; the reading book now appears in the list.
    state = makeState([otherBook, readingBook], readingBook);
    rerender(<BookGrid />);

    // The latch was not set on the first run, so a later run scrolls to the book.
    await waitFor(() => {
      expect(mockScrollToCell).toHaveBeenCalledWith(toReadingBook);
    });
  });

  it("starts the first grid at the reading book once the size is measured", async () => {
    // Twelve books, the reading book last.
    const shelf = Array.from({ length: 12 }, (_, i) =>
      createMockBookWithState({ id: i + 1, displayName: `Book ${String(i + 1).padStart(2, "0")}` }),
    );
    const state = makeState(shelf, shelf[11]);
    vi.mocked(useAppSelector).mockImplementation(
      <T,>(selector: (s: RootState) => T): T => selector(state as unknown as RootState),
    );

    // Not measured yet: no grid, no scroll, no latch.
    vi.mocked(useElementSize).mockReturnValue({ width: 0, height: 0 });
    const { rerender } = render(<BookGrid />);
    expect(screen.queryByTestId("mock-grid")).not.toBeInTheDocument();

    // 400 px wide less the 10 px scrollbar: 2 columns of 190, 6 rows of 300, a 740 px viewport.
    // Row 5 centred is 1280, past the last offset, 1800 - 740 = 1060.
    vi.mocked(useElementSize).mockReturnValue({ width: 400, height: 800 });
    rerender(<BookGrid />);

    expect(screen.getByTestId("mock-grid")).toHaveAttribute("data-default-scroll-top", "1060");
    await waitFor(() => {
      expect(mockScrollToCell).not.toHaveBeenCalled();
    });
  });

  it("does not scroll when there is genuinely no reading book", async () => {
    const book = createMockBookWithState({ id: 1, displayName: "Only" });
    const state = makeState([book], null);
    vi.mocked(useAppSelector).mockImplementation(
      <T,>(selector: (s: RootState) => T): T => selector(state as unknown as RootState),
    );

    render(<BookGrid />);

    await waitFor(() => {
      expect(mockScrollToCell).not.toHaveBeenCalledWith(toReadingBook);
    });
  });
});
