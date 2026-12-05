import { ThemeProvider } from "@mui/material";
import { render as baseRender, type RenderOptions, screen, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useElementSize } from "../../../hooks/useElementSize";
import { type RootState, useAppDispatch, useAppSelector } from "../../../store/store";
import { createMockBookWithState } from "../../../test/factories";
import { testTheme } from "../../../test/theme";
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
  Grid: ({ gridRef }: { gridRef: (handle: unknown) => void }) => {
    useEffect(() => {
      gridRef({ scrollToCell: mockScrollToCell });
    }, [gridRef]);
    return <div data-testid="mock-grid" />;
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
    wrapper: ({ children }) => <ThemeProvider theme={testTheme}>{children}</ThemeProvider>,
    ...options,
  });

describe("BookGrid auto-scroll latch", () => {
  const mockDispatch = vi.fn();
  const baseState = {
    settings: {
      bookshelf: { gridSize: 1, sortOrder: "name_asc", enableAutoScroll: true },
      general: { appFontFamily: "sans-serif" },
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

    // No scroll yet: the reading book has not resolved into the list.
    await waitFor(() => {
      expect(mockScrollToCell).not.toHaveBeenCalled();
    });

    // Books finish loading; the reading book now appears in the list.
    state = makeState([otherBook, readingBook], readingBook);
    rerender(<BookGrid />);

    // The latch was not set on the first run, so a later run scrolls to the book.
    await waitFor(() => {
      expect(mockScrollToCell).toHaveBeenCalled();
    });
  });

  it("does not scroll (or latch) until the grid width is measured", async () => {
    const otherBook = createMockBookWithState({ id: 1, displayName: "Other" });
    const readingBook = createMockBookWithState({ id: 5, displayName: "Reading" });

    const state = makeState([otherBook, readingBook], readingBook);
    vi.mocked(useAppSelector).mockImplementation(
      <T,>(selector: (s: RootState) => T): T => selector(state as unknown as RootState),
    );

    // Container width not measured yet (0): the effect must bail without scrolling
    // and without latching.
    vi.mocked(useElementSize).mockReturnValue({ width: 0, height: 0 });

    const { rerender } = render(<BookGrid />);

    await waitFor(() => {
      expect(screen.queryByTestId("mock-grid")).not.toBeInTheDocument();
      expect(mockScrollToCell).not.toHaveBeenCalled();
    });

    // Width arrives; because the latch was not set, the scroll now runs.
    vi.mocked(useElementSize).mockReturnValue({ width: 1000, height: 800 });
    rerender(<BookGrid />);

    await waitFor(() => {
      expect(screen.getByTestId("mock-grid")).toBeInTheDocument();
      expect(mockScrollToCell).toHaveBeenCalled();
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
      expect(mockScrollToCell).not.toHaveBeenCalled();
    });
  });
});
