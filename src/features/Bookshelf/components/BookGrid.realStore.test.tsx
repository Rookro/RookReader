import { act, fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Profiler } from "react";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { useElementSize } from "../../../hooks/useElementSize";
import { readingProgressChanged } from "../../../store/actions";
import type { RootState } from "../../../store/store";
import { createMockBookWithState, createMockSeries, createMockTag } from "../../../test/factories";
import { mockScrollToCell } from "../../../test/mocks/components";
import { testTheme } from "../../../test/theme";
import { createBasePreloadedState, renderWithProviders } from "../../../test/utils";
import { loadBook } from "../../BookReader/slice";
import { setSettings } from "../../Settings/slice";
import {
  type BookshelfKeyboardApi,
  BookshelfKeyboardProvider,
  useBookshelfKeyboard,
} from "../BookshelfKeyboardContext";
import { setSelectedSeriesId } from "../seriesSlice";
import { fetchBooksInSelectedCollection, setSelectedCollection } from "../slice";
import { setSelectedTag } from "../tagSlice";
import type { BookCardProps } from "./BookCard";
import BookGrid from "./BookGrid";
import { focusRingShadow } from "./focusRing";

/** The element's box-shadow, with the separators emotion drops normalized away. */
const shadowOf = (element: HTMLElement) =>
  getComputedStyle(element).boxShadow.replace(/,\s*/g, ",");
const normalized = (shadow: string) => shadow.replace(/,\s*/g, ",");

// BookGrid against a real store, counting what each interaction renders.

const cardRenders = new Map<number, number>();
let toolbarRenders = 0;

vi.mock("./BookCard", async (importOriginal) => {
  const { default: RealBookCard } = await importOriginal<typeof import("./BookCard")>();
  return {
    default: (props: BookCardProps) => (
      <Profiler
        id={`card-${props.book.id}`}
        onRender={() => cardRenders.set(props.book.id, (cardRenders.get(props.book.id) ?? 0) + 1)}
      >
        <RealBookCard {...props} />
      </Profiler>
    ),
  };
});
vi.mock("./BookshelfToolbar", () => ({
  default: () => {
    toolbarRenders += 1;
    return null;
  },
}));
vi.mock("../../../hooks/useElementSize");
// Counts BookGrid's own renders: the hook runs once per render.
let gridRenders = 0;
vi.mock("../hooks/useGridKeyboardNavigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../hooks/useGridKeyboardNavigation")>();
  return {
    ...actual,
    useGridKeyboardNavigation: (
      options: Parameters<typeof actual.useGridKeyboardNavigation>[0],
    ) => {
      gridRenders += 1;
      return actual.useGridKeyboardNavigation(options);
    },
  };
});
// Shows which dialog is open and on which books.
vi.mock("./Dialog/BookshelfDialogs", () => ({
  default: ({
    dialogType,
    dialogBookIds,
  }: {
    dialogType: string | null;
    dialogBookIds: number[];
  }) =>
    dialogType ? (
      <div data-testid="dialog">{`${dialogType}:${dialogBookIds.join(",")}`}</div>
    ) : null,
}));

// Ids deliberately out of display order (names sort A..F).
const books = [6, 2, 9, 4, 1, 7].map((id, i) =>
  createMockBookWithState({
    id,
    displayName: String.fromCharCode(65 + i),
    filePath: `/books/${id}.zip`,
    seriesId: null,
    tagIds: [],
  }),
);

const renderGrid = (adjust: (state: RootState) => void = () => {}) => {
  const state = createBasePreloadedState();
  state.collection = { ...state.collection, books, status: "succeeded" };
  state.settings = {
    ...state.settings,
    bookshelf: { ...state.settings.bookshelf, sortOrder: "name_asc" },
  };
  state.view = { ...state.view, activeView: "bookshelf" };
  adjust(state);
  const onBookSelect = vi.fn();
  const utils = renderWithProviders(
    <BookshelfKeyboardProvider isActive>
      <BookGrid onBookSelect={onBookSelect} />
    </BookshelfKeyboardProvider>,
    { preloadedState: state },
  );
  return { ...utils, onBookSelect, grid: screen.getByTestId("book-grid-container") };
};

/** Forgets what rendered so far. */
const resetCounts = () => {
  cardRenders.clear();
  toolbarRenders = 0;
};

describe("BookGrid with a real store", () => {
  beforeEach(() => {
    resetCounts();
    vi.mocked(useElementSize).mockReturnValue({ width: 1000, height: 800 });
  });

  it("re-renders only the two cards a focus move touches", () => {
    const { grid } = renderGrid();
    act(() => grid.focus());
    fireEvent.keyDown(grid, { key: "Home" }); // A (id 6)
    resetCounts();

    fireEvent.keyDown(grid, { key: "ArrowRight" }); // B (id 2)

    expect(toolbarRenders).toBe(0);
    // Their tooltips open and close inside them, so count which cards rendered, not how often.
    expect([...cardRenders.keys()].sort()).toEqual([2, 6]);
  });

  it("re-renders only the two cards a reading-book change touches", () => {
    const book2 = books[1];
    const book4 = books[3];
    const { store } = renderGrid((state) => {
      // The reducer ignores a result whose path is not the current history entry.
      state.reader = { ...state.reader, book: book2, history: ["/b4"], historyIndex: 0 };
    });
    resetCounts();

    act(() => {
      store.dispatch(
        loadBook.fulfilled(
          {
            entries: [],
            isDirectory: false,
            isNovel: false,
            hasPreviews: false,
            book: book4,
            readingDirection: null,
          },
          "req",
          "/b4",
        ),
      );
    });

    expect(Object.fromEntries(cardRenders)).toEqual({ 2: 1, 4: 1 });
  });

  it("re-renders only the card whose reading progress changed", () => {
    const { store } = renderGrid();
    resetCounts();

    act(() => {
      store.dispatch(
        readingProgressChanged({
          bookId: 9,
          lastReadPageIndex: 5,
          cfi: null,
          progress: null,
          lastOpenedAt: null,
        }),
      );
    });

    expect(Object.fromEntries(cardRenders)).toEqual({ 9: 1 });
  });

  it("re-renders only the clicked card on a Ctrl+click", () => {
    renderGrid();
    // The first selected book makes every card's mark appear.
    fireEvent.click(screen.getByAltText("F"), { ctrlKey: true });
    resetCounts();

    fireEvent.click(screen.getByAltText("A"), { ctrlKey: true }); // id 6

    expect(toolbarRenders).toBe(0);
    expect(Object.fromEntries(cardRenders)).toEqual({ 6: 1 });
  });

  it("a plain click with a selection adds or removes that book, and opens nothing", () => {
    const { onBookSelect, store } = renderGrid();
    fireEvent.click(screen.getByAltText("B"), { ctrlKey: true }); // id 2
    fireEvent.click(screen.getByAltText("D"), { ctrlKey: true }); // id 4
    resetCounts();

    fireEvent.click(screen.getByAltText("F")); // id 7

    expect(onBookSelect).not.toHaveBeenCalled();
    expect(toolbarRenders).toBe(0);
    expect(Object.fromEntries(cardRenders)).toEqual({ 7: 1 });
    expect(store.getState().bookshelfSelection.selectedIds).toEqual({ 2: true, 4: true, 7: true });

    fireEvent.click(screen.getByAltText("F"));
    expect(store.getState().bookshelfSelection.selectedIds).toEqual({ 2: true, 4: true });
    expect(onBookSelect).not.toHaveBeenCalled();
  });

  it("selects a Shift range in display order, not id order", () => {
    renderGrid();
    fireEvent.click(screen.getByAltText("A"), { ctrlKey: true });
    fireEvent.click(screen.getByAltText("D"), { shiftKey: true });

    // A, B, C and D are ids 6, 2, 9 and 4.
    expect(screen.getAllByTestId("CheckIcon")).toHaveLength(4);
    const cardE = screen.getByAltText("E").closest(".MuiCard-root");
    if (!(cardE instanceof HTMLElement)) throw new Error("no card for E");
    expect(within(cardE).queryByTestId("CheckIcon")).toBeNull();
  });

  it.each([
    ["small", 0, "+8"],
    ["medium", 1, "+6"],
    ["large", 2, "+4"],
  ])("the cards of the %s grid fit their dots to their size", (_, gridSize, rest) => {
    const tags = Array.from({ length: 14 }, (_, i) => createMockTag({ id: i + 1 }));
    renderGrid((state) => {
      state.settings = {
        ...state.settings,
        bookshelf: { ...state.settings.bookshelf, gridSize },
      };
      state.tag = { ...state.tag, tags };
      state.collection = {
        ...state.collection,
        books: [{ ...books[0], tagIds: tags.map((tag) => tag.id) }],
      };
    });
    expect(screen.getByText(rest)).toBeInTheDocument();
  });

  describe("the selection mark", () => {
    /** The mark of the book with this cover. */
    const mark = (name: string) => {
      const card = screen.getByAltText(name).closest(".MuiCard-root");
      if (!(card instanceof HTMLElement)) throw new Error(`no card for ${name}`);
      return within(card).getByTestId("selection-mark");
    };

    it("a click selects the book, another one takes it out, and nothing opens", () => {
      const { onBookSelect, store } = renderGrid();
      fireEvent.click(mark("C")); // id 9
      fireEvent.click(mark("A")); // id 6
      expect(store.getState().bookshelfSelection.selectedIds).toEqual({ 9: true, 6: true });
      fireEvent.click(mark("C"));
      expect(store.getState().bookshelfSelection.selectedIds).toEqual({ 6: true });
      expect(onBookSelect).not.toHaveBeenCalled();
    });

    it("Shift+click selects the range, and Ctrl wins over Shift as on the cover", () => {
      const { store } = renderGrid();
      fireEvent.click(mark("A"));
      fireEvent.click(mark("C"), { shiftKey: true });
      expect(store.getState().bookshelfSelection.selectedIds).toEqual({
        6: true,
        2: true,
        9: true,
      });
      fireEvent.click(mark("F"), { shiftKey: true, ctrlKey: true }); // id 7
      expect(store.getState().bookshelfSelection.selectedIds).toEqual({
        6: true,
        2: true,
        9: true,
        7: true,
      });
    });

    it("a double click, or a press let go on the cover, opens nothing", async () => {
      const user = userEvent.setup();
      const { onBookSelect } = renderGrid();
      await user.dblClick(mark("A"));
      await user.pointer([
        { keys: "[MouseLeft>]", target: mark("B") },
        { target: screen.getByAltText("B") },
        { keys: "[/MouseLeft]", target: screen.getByAltText("B") },
      ]);
      expect(onBookSelect).not.toHaveBeenCalled();
    });

    it("a press starts no ripple", () => {
      const { container } = renderGrid();
      fireEvent.mouseDown(mark("A"));
      expect(container.querySelector(".MuiTouchRipple-ripple")).toBeNull();
    });
  });

  it("Shift+click with nothing selected selects the book and opens nothing", () => {
    const { onBookSelect, store } = renderGrid();
    fireEvent.click(screen.getByAltText("C"), { shiftKey: true }); // id 9
    expect(store.getState().bookshelfSelection.selectedIds).toEqual({ 9: true });
    expect(onBookSelect).not.toHaveBeenCalled();
  });

  it("Shift+click after the last book was taken out starts from the clicked book", () => {
    const { store } = renderGrid();
    fireEvent.click(screen.getByAltText("A"), { ctrlKey: true });
    fireEvent.click(screen.getByAltText("A"), { ctrlKey: true });
    fireEvent.click(screen.getByAltText("D"), { shiftKey: true }); // id 4
    expect(store.getState().bookshelfSelection.selectedIds).toEqual({ 4: true });
  });

  it("a click opens books again after the last one was taken out", () => {
    const { onBookSelect } = renderGrid();
    fireEvent.click(screen.getByAltText("A"), { ctrlKey: true });
    fireEvent.click(screen.getByAltText("A"));
    expect(onBookSelect).not.toHaveBeenCalled();
    fireEvent.click(screen.getByAltText("C"));
    expect(onBookSelect).toHaveBeenCalledExactlyOnceWith(books[2]);
  });

  it("opens the book on a plain click with nothing selected", () => {
    const { onBookSelect } = renderGrid();
    fireEvent.click(screen.getByAltText("C"));
    expect(onBookSelect).toHaveBeenCalledWith(books[2]);
  });

  it("toggles and extends the selection with Ctrl+Enter and Shift+Enter", () => {
    const { grid } = renderGrid();
    fireEvent.keyDown(grid, { key: "Home" }); // A
    fireEvent.keyDown(grid, { key: "Enter", ctrlKey: true });
    expect(screen.getAllByTestId("CheckIcon")).toHaveLength(1);

    fireEvent.keyDown(grid, { key: "End" }); // F
    fireEvent.keyDown(grid, { key: "Enter", shiftKey: true });
    expect(screen.getAllByTestId("CheckIcon")).toHaveLength(6);
  });

  it("opens the menu of a selected book on the whole selection, in display order", async () => {
    renderGrid();
    const user = userEvent.setup();
    fireEvent.click(screen.getByAltText("D"), { ctrlKey: true }); // id 4
    fireEvent.click(screen.getByAltText("B"), { ctrlKey: true }); // id 2

    fireEvent.contextMenu(screen.getByAltText("D"));
    await user.click(screen.getByRole("menuitem", { name: "Remove 2 books from library" }));

    expect(screen.getByTestId("dialog")).toHaveTextContent("delete-books:2,4");
  });

  it("opens the menu of an unselected book on that book only", async () => {
    renderGrid();
    const user = userEvent.setup();
    fireEvent.click(screen.getByAltText("B"), { ctrlKey: true }); // id 2

    fireEvent.contextMenu(screen.getByAltText("F")); // id 7
    await user.click(screen.getByRole("menuitem", { name: "Remove from library" }));

    expect(screen.getByTestId("dialog")).toHaveTextContent("delete-books:7");
  });
});

describe("BookGrid keys", () => {
  beforeEach(() => {
    vi.mocked(useElementSize).mockReturnValue({ width: 1000, height: 800 });
    mockScrollToCell.mockClear();
  });

  /** Books A..F, with C and E in series 50 ("S"), so the top level is A B D F and the S card. */
  const withSeries = (state: RootState) => {
    state.collection.books = books.map((book) =>
      book.id === 9 || book.id === 1 ? { ...book, seriesId: 50 } : book,
    );
    state.series = { ...state.series, series: [createMockSeries({ id: 50, name: "S" })] };
  };

  it("Enter opens the focused book while another book is selected", () => {
    const { grid, onBookSelect } = renderGrid();
    fireEvent.click(screen.getByAltText("B"), { ctrlKey: true });
    fireEvent.keyDown(grid, { key: "Home" }); // A
    fireEvent.keyDown(grid, { key: "Enter" });
    expect(onBookSelect).toHaveBeenCalledWith(books[0]);
  });

  it("Open in the menu opens the one selected book, which a click would deselect", async () => {
    const { store, onBookSelect } = renderGrid();
    fireEvent.click(screen.getByAltText("B"), { ctrlKey: true });
    fireEvent.contextMenu(screen.getByAltText("B"));
    await userEvent.click(screen.getByRole("menuitem", { name: "Open" }));
    expect(onBookSelect).toHaveBeenCalledExactlyOnceWith(books[1]);
    expect(store.getState().bookshelfSelection.selectedIds).toEqual({ 2: true });
  });

  it("Space selects without opening", () => {
    const { grid, onBookSelect } = renderGrid();
    fireEvent.keyDown(grid, { key: "Home" });
    fireEvent.keyDown(grid, { key: " " });
    expect(screen.getAllByTestId("CheckIcon")).toHaveLength(1);
    expect(onBookSelect).not.toHaveBeenCalled();
  });

  it("Shift+Space with no selection selects the focused book", () => {
    const { grid, store } = renderGrid();
    fireEvent.keyDown(grid, { key: "Home" });
    fireEvent.keyDown(grid, { key: "ArrowRight" }); // B, id 2
    fireEvent.keyDown(grid, { key: " ", shiftKey: true });
    expect(store.getState().bookshelfSelection.selectedIds).toEqual({ 2: true });
  });

  it("Esc clears the selection first, then leaves the series and focuses its card", () => {
    const { grid, store } = renderGrid((state) => {
      withSeries(state);
      state.series.selectedId = 50;
    });
    fireEvent.keyDown(grid, { key: "Home" });
    fireEvent.keyDown(grid, { key: " " });
    expect(store.getState().bookshelfSelection.selectedCount).toBe(1);

    fireEvent.keyDown(grid, { key: "Escape" });
    expect(store.getState().bookshelfSelection.selectedCount).toBe(0);
    expect(store.getState().series.selectedId).toBe(50);

    fireEvent.keyDown(grid, { key: "Escape" });
    expect(store.getState().series.selectedId).toBeNull();

    // The focus is on the series card: Enter goes back in.
    fireEvent.keyDown(grid, { key: "Enter" });
    expect(store.getState().series.selectedId).toBe(50);
  });

  it("entering a series with Enter focuses its first volume, and leaving it scrolls its card into view", () => {
    const { grid, store, onBookSelect } = renderGrid(withSeries);
    // Top level, name order: A, B, D, F, S.
    fireEvent.keyDown(grid, { key: "End" });
    fireEvent.keyDown(grid, { key: "Enter" });
    expect(store.getState().series.selectedId).toBe(50);

    fireEvent.keyDown(grid, { key: "Enter" });
    expect(onBookSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 9 }));

    mockScrollToCell.mockClear();
    fireEvent.keyDown(grid, { key: "Backspace" });
    expect(store.getState().series.selectedId).toBeNull();
    // 6 columns at 1000px, so the S card (index 4) is in row 0, column 4.
    expect(mockScrollToCell).toHaveBeenLastCalledWith(
      expect.objectContaining({ rowIndex: 0, columnIndex: 4 }),
    );
  });

  it("Page Down moves by the visible rows", () => {
    const many = Array.from({ length: 40 }, (_, i) =>
      createMockBookWithState({
        id: 100 + i,
        displayName: `N${String(i).padStart(2, "0")}`,
        seriesId: null,
        tagIds: [],
      }),
    );
    const { grid, onBookSelect } = renderGrid((state) => {
      state.collection.books = many;
    });
    // 1000px wide at grid size 1 (190 x 300): 5 columns; 740px high: 2 full rows.
    fireEvent.keyDown(grid, { key: "Home" }); // N00
    fireEvent.keyDown(grid, { key: "PageDown" }); // 2 rows down: N10
    fireEvent.keyDown(grid, { key: "Enter" });
    expect(onBookSelect).toHaveBeenCalledWith(many[10]);
  });

  it("removing the focused book keeps the focus at the same position", () => {
    const { grid, store, onBookSelect } = renderGrid();
    fireEvent.keyDown(grid, { key: "End" }); // F
    act(() => {
      store.dispatch(fetchBooksInSelectedCollection.pending("r1", null));
      store.dispatch(
        fetchBooksInSelectedCollection.fulfilled(
          books.filter((book) => book.id !== 7),
          "r1",
          null,
        ),
      );
    });
    fireEvent.keyDown(grid, { key: "Enter" });
    expect(onBookSelect).toHaveBeenCalledWith(books[4]); // E, now last
  });
});

describe("BookGrid Shift ranges and Ctrl+A", () => {
  beforeEach(() => {
    vi.mocked(useElementSize).mockReturnValue({ width: 1000, height: 800 });
  });

  /** Books A..F, with C and E in series 50, so the top level is A B D F and the S card. */
  const withSeries = (state: RootState) => {
    state.collection.books = books.map((book) =>
      book.id === 9 || book.id === 1 ? { ...book, seriesId: 50 } : book,
    );
    state.series = { ...state.series, series: [createMockSeries({ id: 50, name: "S" })] };
  };
  const selectedIds = (store: { getState: () => RootState }) =>
    Object.keys(store.getState().bookshelfSelection.selectedIds)
      .map(Number)
      .sort((a, b) => a - b);

  it("Shift+ArrowRight selects from the focused book and Shift+ArrowLeft shrinks it", () => {
    const { grid, store } = renderGrid();
    fireEvent.keyDown(grid, { key: "Home" }); // A (6)
    fireEvent.keyDown(grid, { key: "ArrowRight", shiftKey: true }); // B (2)
    fireEvent.keyDown(grid, { key: "ArrowRight", shiftKey: true }); // C (9)
    expect(selectedIds(store)).toEqual([2, 6, 9]);
    fireEvent.keyDown(grid, { key: "ArrowLeft", shiftKey: true });
    expect(selectedIds(store)).toEqual([2, 6]);
  });

  it("a run started on a series card anchors at the first book it reaches", () => {
    const { grid, store } = renderGrid(withSeries);
    fireEvent.keyDown(grid, { key: "End" }); // the S card
    fireEvent.keyDown(grid, { key: "ArrowLeft", shiftKey: true }); // F (7)
    expect(selectedIds(store)).toEqual([7]);
    fireEvent.keyDown(grid, { key: "ArrowLeft", shiftKey: true }); // D (4)
    expect(selectedIds(store)).toEqual([4, 7]);
    fireEvent.keyDown(grid, { key: "ArrowRight", shiftKey: true }); // F
    fireEvent.keyDown(grid, { key: "ArrowRight", shiftKey: true }); // S: the range stays at F
    expect(selectedIds(store)).toEqual([7]);
  });

  it("Ctrl+A selects every shown book and no series", () => {
    const { grid, store } = renderGrid(withSeries);
    fireEvent.keyDown(grid, { key: "Home" });
    fireEvent.keyDown(grid, { key: "a", ctrlKey: true });
    expect(selectedIds(store)).toEqual([2, 4, 6, 7]);
  });

  it("Ctrl+A works with no focused item", () => {
    const { grid, store } = renderGrid();
    fireEvent.keyDown(grid, { key: "a", ctrlKey: true });
    expect(selectedIds(store)).toEqual([1, 2, 4, 6, 7, 9]);
  });

  it("a plain arrow between Shift moves starts a new run that keeps the earlier range", () => {
    const { grid, store } = renderGrid();
    fireEvent.keyDown(grid, { key: "Home" }); // A
    fireEvent.keyDown(grid, { key: "ArrowRight", shiftKey: true }); // B
    fireEvent.keyDown(grid, { key: "ArrowRight" }); // C
    fireEvent.keyDown(grid, { key: "ArrowRight", shiftKey: true }); // D: A..D
    expect(selectedIds(store)).toEqual([2, 4, 6, 9]);
    fireEvent.keyDown(grid, { key: "ArrowLeft", shiftKey: true }); // C
    fireEvent.keyDown(grid, { key: "ArrowLeft", shiftKey: true }); // B
    expect(selectedIds(store)).toEqual([2, 6]); // the first run's range stays
  });

  it("a pointer press on the grid ends the run", () => {
    const { grid, store } = renderGrid();
    fireEvent.keyDown(grid, { key: "Home" });
    fireEvent.keyDown(grid, { key: "ArrowRight", shiftKey: true });
    expect(store.getState().bookshelfSelection.shiftRun).not.toBeNull();
    fireEvent.pointerDown(screen.getByAltText("D"));
    expect(store.getState().bookshelfSelection.shiftRun).toBeNull();
  });

  it("a press of a bindable mouse button on the grid leaves the run alone", () => {
    const { grid, store } = renderGrid();
    fireEvent.keyDown(grid, { key: "Home" });
    fireEvent.keyDown(grid, { key: "ArrowRight", shiftKey: true });
    fireEvent.pointerDown(screen.getByAltText("D"), { button: 3 });
    expect(store.getState().bookshelfSelection.shiftRun).not.toBeNull();
  });

  it("leaving the grid ends the run", () => {
    const { grid, store } = renderGrid();
    act(() => grid.focus());
    fireEvent.keyDown(grid, { key: "Home" });
    fireEvent.keyDown(grid, { key: "ArrowRight", shiftKey: true });
    expect(store.getState().bookshelfSelection.shiftRun).not.toBeNull();
    act(() => grid.blur());
    expect(store.getState().bookshelfSelection.shiftRun).toBeNull();
  });
});

describe("BookGrid focus ring", () => {
  beforeEach(() => {
    vi.mocked(useElementSize).mockReturnValue({ width: 1000, height: 800 });
  });

  const ring = normalized(focusRingShadow(testTheme, null, null));
  const cardOf = (name: string) =>
    screen.getByAltText(name).closest(".MuiCard-root") as HTMLElement;

  it("clicking a card keeps DOM focus on the grid and moves the focus there, without the ring", () => {
    const { grid, onBookSelect } = renderGrid();
    fireEvent.pointerDown(screen.getByAltText("C"));

    expect(document.activeElement).toBe(grid);
    expect(shadowOf(cardOf("C"))).not.toBe(ring);

    fireEvent.keyDown(grid, { key: "Enter" });
    expect(onBookSelect).toHaveBeenCalledWith(books[2]);
  });

  it("pressing a bindable mouse button on a card neither focuses the grid nor moves its focus", () => {
    const { grid, onBookSelect } = renderGrid();
    act(() => grid.focus());
    fireEvent.keyDown(grid, { key: "Home" }); // A
    const outside = document.createElement("button");
    document.body.appendChild(outside);
    onTestFinished(() => outside.remove());
    act(() => outside.focus());

    fireEvent.pointerDown(screen.getByAltText("C"), { button: 3 });
    expect(document.activeElement).toBe(outside);

    act(() => grid.focus());
    fireEvent.keyDown(grid, { key: "Enter" });
    expect(onBookSelect).toHaveBeenCalledWith(books[0]);
  });

  it("entering by keyboard shows the ring without another key", () => {
    renderGrid((state) => {
      state.view = { ...state.view, enteredByKeyboard: true };
    });
    expect(shadowOf(cardOf("A"))).toBe(ring);
  });

  it("the ring appears after a key and disappears when focus leaves the grid", () => {
    const { grid } = renderGrid();
    act(() => grid.focus());
    fireEvent.keyDown(grid, { key: "Home" }); // A
    expect(shadowOf(cardOf("A"))).toBe(ring);

    act(() => grid.blur());
    expect(shadowOf(cardOf("A"))).not.toBe(ring);

    act(() => grid.focus());
    expect(shadowOf(cardOf("A"))).toBe(ring);
  });
});

describe("BookGrid for screen readers", () => {
  beforeEach(() => {
    vi.mocked(useElementSize).mockReturnValue({ width: 1000, height: 800 });
  });

  const withSeries = (state: RootState) => {
    state.collection.books = books.map((book) =>
      book.id === 9 || book.id === 1
        ? { ...book, seriesId: 50 }
        : book.id === 7
          ? { ...book, seriesId: 60 }
          : book,
    );
    state.series = {
      ...state.series,
      series: [createMockSeries({ id: 50, name: "S" }), createMockSeries({ id: 60, name: "T" })],
    };
  };

  it("the grid is exposed as a multi-selectable grid with rows and cells", () => {
    renderGrid();
    const grid = screen.getByRole("grid", { name: "Books" });
    expect(grid).toBe(screen.getByTestId("book-grid-container"));
    expect(grid).toHaveAttribute("aria-multiselectable", "true");
    expect(grid).toHaveAttribute("aria-rowcount", "2");
    expect(grid).toHaveAttribute("aria-colcount", "5");
    expect(screen.getAllByRole("grid")).toHaveLength(1);
    expect(screen.getAllByRole("row")).toHaveLength(2);
    expect(screen.getAllByRole("gridcell")).toHaveLength(6);
  });

  it("a selected book cell is aria-selected; a series cell has no aria-selected and is named with its count", () => {
    renderGrid(withSeries);
    fireEvent.click(screen.getByAltText("A"), { ctrlKey: true });

    expect(screen.getByRole("gridcell", { name: "A" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("gridcell", { name: "B" })).toHaveAttribute("aria-selected", "false");
    const series = screen.getByRole("gridcell", { name: "Series: S, 2 books" });
    expect(series).not.toHaveAttribute("aria-selected");
    expect(screen.getByRole("gridcell", { name: "Series: T, 1 book" })).toBeInTheDocument();
  });

  it("the inner scroller is not a Tab stop and hands any focus back to the grid", () => {
    const { grid } = renderGrid();
    const scroller = grid.querySelector<HTMLElement>('[role="presentation"]');
    expect(scroller).toHaveAttribute("tabindex", "-1");

    act(() => scroller?.focus());
    expect(document.activeElement).toBe(grid);
  });

  it("aria-activedescendant follows the focus", () => {
    const { grid } = renderGrid();

    fireEvent.keyDown(grid, { key: "Home" });
    fireEvent.keyDown(grid, { key: "ArrowRight" }); // B
    const id = grid.getAttribute("aria-activedescendant");
    expect(id).toBeTruthy();
    expect(document.getElementById(id ?? "")).toBe(screen.getByRole("gridcell", { name: "B" }));
  });

  it("the empty or loading container is a named group, not a grid", () => {
    const { store } = renderGrid();
    act(() => {
      store.dispatch(fetchBooksInSelectedCollection.pending("r3", null));
    });
    expect(screen.getByRole("group", { name: "Books" })).toBe(
      screen.getByTestId("book-grid-container"),
    );
    expect(screen.queryByRole("grid")).toBeNull();
  });

  it("aria-activedescendant is removed while the grid is loading", () => {
    const { grid, store } = renderGrid();
    fireEvent.keyDown(grid, { key: "ArrowRight" });
    expect(grid).toHaveAttribute("aria-activedescendant");

    act(() => {
      store.dispatch(fetchBooksInSelectedCollection.pending("r2", null));
    });
    expect(grid).not.toHaveAttribute("aria-activedescendant");
  });

  it("the first key after entering renders BookGrid once", () => {
    const { grid } = renderGrid();
    gridRenders = 0;
    fireEvent.keyDown(grid, { key: "ArrowRight" });
    expect(gridRenders).toBe(1);
  });

  it("moving the focus does not re-render BookGrid", () => {
    const { grid } = renderGrid();
    act(() => grid.focus());
    fireEvent.keyDown(grid, { key: "ArrowRight" });
    gridRenders = 0;

    fireEvent.keyDown(grid, { key: "ArrowRight" });
    fireEvent.keyDown(grid, { key: "ArrowDown" });

    expect(gridRenders).toBe(0);
  });
});

describe("BookGrid on return to the bookshelf", () => {
  beforeEach(() => {
    vi.mocked(useElementSize).mockReturnValue({ width: 1000, height: 800 });
    mockScrollToCell.mockClear();
  });

  /** C (id 9) and E (id 1) in series 50 ("S"): the top level is A B D F S. */
  const withSeries = (state: RootState) => {
    state.collection.books = books.map((book) =>
      book.id === 9 || book.id === 1 ? { ...book, seriesId: 50 } : book,
    );
    state.series = {
      ...state.series,
      series: [createMockSeries({ id: 50, name: "S" })],
      status: "succeeded",
    };
  };

  /** The grid inside one keyboard provider, so its visit memory lasts across the grid's mounts. */
  const renderVisits = (adjust: (state: RootState) => void = () => {}) => {
    const state = createBasePreloadedState();
    state.collection = { ...state.collection, books, status: "succeeded" };
    state.series = { ...state.series, status: "succeeded" };
    state.settings = {
      ...state.settings,
      bookshelf: { ...state.settings.bookshelf, sortOrder: "name_asc" },
    };
    state.view = { ...state.view, activeView: "bookshelf" };
    adjust(state);
    const ui = (shown: boolean) => (
      <BookshelfKeyboardProvider isActive>{shown && <BookGrid />}</BookshelfKeyboardProvider>
    );
    const utils = renderWithProviders(ui(true), { preloadedState: state });
    return {
      ...utils,
      grid: () => screen.getByTestId("book-grid-container"),
      leave: () => utils.rerender(ui(false)),
      enter: () => utils.rerender(ui(true)),
    };
  };

  /** The name of the cell the grid reports as focused, or null. */
  const focusedName = () => {
    const id = screen.getByTestId("book-grid-container").getAttribute("aria-activedescendant");
    return id ? document.getElementById(id)?.getAttribute("aria-label") : null;
  };

  /** Loads `book` into the reader, as opening it from anywhere would. */
  const read = (store: { dispatch: (action: unknown) => unknown }, book: (typeof books)[number]) =>
    act(() => {
      store.dispatch(
        loadBook.fulfilled(
          {
            entries: [],
            isDirectory: false,
            isNovel: false,
            hasPreviews: false,
            book,
            readingDirection: null,
          },
          "req",
          "/current",
        ),
      );
    });
  const reading = (book: (typeof books)[number] | null) => (state: RootState) => {
    state.reader = { ...state.reader, book, history: ["/current"], historyIndex: 0 };
  };

  it("returning without a new reading book focuses the item left, and does not jump into the reading book's series", () => {
    const { grid, store, leave, enter } = renderVisits((state) => {
      withSeries(state);
      reading(books[2])(state); // C, in S
    });
    expect(store.getState().series.selectedId).toBe(50);
    expect(focusedName()).toBe("C");

    fireEvent.keyDown(grid(), { key: "Backspace" }); // S card
    fireEvent.keyDown(grid(), { key: "ArrowLeft" }); // F
    expect(focusedName()).toBe("F");
    leave();
    enter();

    expect(store.getState().series.selectedId).toBeNull();
    expect(focusedName()).toBe("F");
  });

  it("entering the reading book's series focuses that book, not the first volume", () => {
    renderVisits((state) => {
      withSeries(state);
      reading(books[4])(state); // E, the second volume of S
    });
    expect(focusedName()).toBe("E");
  });

  it("returning after the reading book changed focuses the new reading book", () => {
    const { grid, store, leave, enter } = renderVisits(reading(books[0]));
    fireEvent.keyDown(grid(), { key: "End" });
    leave();
    read(store, books[3]); // D
    enter();

    expect(focusedName()).toBe("D");
  });

  it("the restored item is found again after a re-sort", () => {
    const { grid, store, leave, enter } = renderVisits(reading(null));
    fireEvent.keyDown(grid(), { key: "Home" });
    fireEvent.keyDown(grid(), { key: "ArrowRight" }); // B
    leave();
    act(() => {
      const settings = store.getState().settings;
      store.dispatch(
        setSettings({ ...settings, bookshelf: { ...settings.bookshelf, sortOrder: "name_desc" } }),
      );
    });
    enter();

    expect(focusedName()).toBe("B");
  });

  it("a changed reading book outside the current filter falls back to the item left", () => {
    const { grid, store, leave, enter } = renderVisits((state) => {
      reading(null)(state);
      state.collection.searchText = "A";
    });
    fireEvent.keyDown(grid(), { key: "Home" }); // A
    leave();
    read(store, books[3]); // D, not listed under "A"
    enter();

    expect(focusedName()).toBe("A");
  });

  it("a restored item outside the saved scroll is scrolled into view", () => {
    const { grid, leave, enter } = renderVisits(reading(null));
    fireEvent.keyDown(grid(), { key: "End" }); // F, row 1, column 0 of 5
    leave();
    mockScrollToCell.mockClear();
    enter();

    expect(mockScrollToCell).toHaveBeenCalledWith(
      expect.objectContaining({ rowIndex: 1, columnIndex: 0 }),
    );
  });

  it("leaving the series with the breadcrumb right after entering focuses the series card", () => {
    const { store } = renderVisits((state) => {
      withSeries(state);
      reading(books[2])(state);
    });
    expect(focusedName()).toBe("C");

    // The breadcrumb, pressed from the keyboard.
    fireEvent.keyDown(document.body, { key: "Enter" });
    act(() => {
      store.dispatch(setSelectedSeriesId(null));
    });

    expect(focusedName()).toBe("Series: S, 2 books");
  });

  it("returning while the book is loading does not move the focus to the first item", () => {
    const { store } = renderVisits((state) => {
      state.reader = {
        ...state.reader,
        book: null,
        isLoading: true,
        history: ["/current"],
        historyIndex: 0,
      };
    });
    expect(focusedName()).toBeNull();
    expect(document.activeElement).toBe(screen.getByTestId("book-grid-container"));

    read(store, books[3]); // D
    expect(focusedName()).toBe("D");
  });

  it("the focused key is not overwritten with nothing when the grid unmounts before the target applied", () => {
    const { grid, store, leave, enter } = renderVisits(reading(null));
    fireEvent.keyDown(grid(), { key: "Home" });
    fireEvent.keyDown(grid(), { key: "ArrowRight" }); // B
    leave();

    act(() => {
      store.dispatch(loadBook.pending("req", "/current"));
    });
    enter();
    leave();
    act(() => {
      store.dispatch(loadBook.rejected(new Error("x"), "req", "/current"));
    });
    enter();

    expect(focusedName()).toBe("B");
  });

  it("a changed reading book not on the bookshelf scrolls the item left into view", () => {
    const { grid, store, leave, enter } = renderVisits(reading(null));
    fireEvent.keyDown(grid(), { key: "End" }); // F, row 1, column 0 of 5
    leave();
    read(store, createMockBookWithState({ id: 999, displayName: "Elsewhere", seriesId: null }));
    mockScrollToCell.mockClear();
    enter();

    expect(focusedName()).toBe("F");
    expect(mockScrollToCell).toHaveBeenCalledWith(
      expect.objectContaining({ rowIndex: 1, columnIndex: 0 }),
    );
  });

  it("keeps the search on opening a series found by a volume, and back", () => {
    const { grid, store } = renderVisits((state) => {
      withSeries(state);
      reading(null)(state);
      state.collection.searchText = "C";
    });
    expect(screen.getAllByRole("gridcell")).toHaveLength(1);

    fireEvent.click(screen.getByText("S"));
    expect(store.getState().series.selectedId).toBe(50);
    expect(store.getState().collection.searchText).toBe("C");
    expect(screen.getAllByRole("gridcell").map((cell) => cell.ariaLabel)).toEqual(["C"]);

    fireEvent.keyDown(grid(), { key: "Backspace" });
    expect(store.getState().series.selectedId).toBeNull();
    expect(focusedName()).toBe("Series: S, 2 books");
  });

  it("leaving a series that shows nothing focuses the first item once the grid is back", () => {
    const { grid, store } = renderVisits((state) => {
      withSeries(state);
      reading(null)(state);
      // Typed while the series was open: no volume matches, and at the top level its card does not.
      state.series.selectedId = 50;
      state.collection.searchText = "A";
    });
    fireEvent.keyDown(document.body, { key: "Tab" }); // the user acts, so following ends
    mockScrollToCell.mockClear();

    fireEvent.keyDown(grid(), { key: "Backspace" });

    expect(store.getState().series.selectedId).toBeNull();
    expect(focusedName()).toBe("A");
    expect(mockScrollToCell).toHaveBeenCalledWith(
      expect.objectContaining({ rowIndex: 0, columnIndex: 0 }),
    );
  });

  it("scrolling with the wheel ends following, so a later resize keeps the scroll", () => {
    const { grid, leave, enter } = renderVisits(reading(null));
    fireEvent.keyDown(grid(), { key: "End" }); // F
    leave();
    enter();
    mockScrollToCell.mockClear();

    fireEvent.wheel(grid());
    vi.mocked(useElementSize).mockReturnValue({ width: 800, height: 800 });
    enter();

    expect(mockScrollToCell).not.toHaveBeenCalled();
  });

  it("a key pressed while the book is loading keeps the series and scroll from moving after the load", () => {
    const { grid, store } = renderVisits((state) => {
      withSeries(state);
      state.reader = {
        ...state.reader,
        book: null,
        isLoading: true,
        history: ["/current"],
        historyIndex: 0,
      };
    });
    fireEvent.keyDown(grid(), { key: "ArrowRight" });
    expect(focusedName()).toBe("A");
    mockScrollToCell.mockClear();

    read(store, books[2]); // C, in S

    expect(store.getState().series.selectedId).toBeNull();
    expect(mockScrollToCell).not.toHaveBeenCalled();
    expect(focusedName()).toBe("A");
  });

  it("enters with DOM focus on the grid", () => {
    renderVisits(reading(null));
    expect(document.activeElement).toBe(screen.getByTestId("book-grid-container"));
  });
});

/** Exposes the bookshelf's keyboard API to the tests below. */
let keyboard: BookshelfKeyboardApi | null = null;
const Probe = () => {
  keyboard = useBookshelfKeyboard();
  return null;
};
const request = (key: string) => keyboard?.requestGridFocusOnItem(key);

describe("BookGrid focus requests by item key", () => {
  beforeEach(() => {
    vi.mocked(useElementSize).mockReturnValue({ width: 1000, height: 800 });
    mockScrollToCell.mockClear();
  });

  /** C (id 9) and E (id 1) in series 50 ("S"): the top level is A B D F S. */
  const withSeries = (state: RootState) => {
    state.collection.books = books.map((book) =>
      book.id === 9 || book.id === 1 ? { ...book, seriesId: 50 } : book,
    );
    state.series = {
      ...state.series,
      series: [createMockSeries({ id: 50, name: "S" })],
      status: "succeeded",
    };
  };

  const renderRequests = (adjust: (state: RootState) => void = () => {}) => {
    const state = createBasePreloadedState();
    state.collection = {
      ...state.collection,
      books,
      status: "succeeded",
      booksCollection: { id: null },
    };
    state.series = { ...state.series, status: "succeeded" };
    state.settings = {
      ...state.settings,
      bookshelf: { ...state.settings.bookshelf, sortOrder: "name_asc" },
    };
    state.view = { ...state.view, activeView: "bookshelf" };
    adjust(state);
    const utils = renderWithProviders(
      <BookshelfKeyboardProvider isActive>
        <Probe />
        <BookGrid />
      </BookshelfKeyboardProvider>,
      { preloadedState: state },
    );
    return { ...utils, grid: screen.getByTestId("book-grid-container") };
  };

  /** The name of the cell the grid reports as focused, or null. */
  const focusedName = () => {
    const id = screen.getByTestId("book-grid-container").getAttribute("aria-activedescendant");
    return id ? document.getElementById(id)?.getAttribute("aria-label") : null;
  };
  const blur = () => act(() => (document.activeElement as HTMLElement | null)?.blur());

  it("focuses a listed item and scrolls to it", () => {
    const { grid } = renderRequests();
    blur();
    act(() => request("book:7")); // F, index 5: 5 columns at 1000px, so row 1, column 0
    expect(document.activeElement).toBe(grid);
    expect(focusedName()).toBe("F");
    expect(mockScrollToCell).toHaveBeenLastCalledWith(
      expect.objectContaining({ rowIndex: 1, columnIndex: 0 }),
    );
  });

  it("a requested key opened together with its series wins over the series' first volume", () => {
    const { store } = renderRequests(withSeries);
    act(() => {
      store.dispatch(setSelectedSeriesId(50));
      request("book:1"); // E, the second volume
    });
    expect(focusedName()).toBe("E");
  });

  it("leaving another series for a standalone book does not land on that series' card", () => {
    const { store } = renderRequests((state) => {
      withSeries(state);
      state.series.selectedId = 50;
    });
    act(() => {
      store.dispatch(setSelectedSeriesId(null));
      request("book:7");
    });
    expect(focusedName()).toBe("F");
  });

  it("waits for the selected collection's books before deciding", () => {
    const { store } = renderRequests((state) => {
      state.collection.selectedId = 3;
      state.collection.booksCollection = { id: 3 };
      state.collection.books = books.filter((book) => book.id !== 7);
    });
    act(() => {
      store.dispatch(setSelectedCollection(null));
      request("book:7");
    });
    expect(focusedName()).toBe("A");

    act(() => {
      store.dispatch(fetchBooksInSelectedCollection.pending("r1", null));
    });
    act(() => {
      store.dispatch(fetchBooksInSelectedCollection.fulfilled(books, "r1", null));
    });
    expect(focusedName()).toBe("F");
  });

  it("falls back to the first item when the loaded books do not list the key", () => {
    const { grid } = renderRequests();
    fireEvent.keyDown(grid, { key: "End" });
    act(() => request("book:999"));
    expect(focusedName()).toBe("A");
  });

  it("with no items, the container takes the focus", () => {
    const { grid } = renderRequests((state) => {
      state.collection.books = [];
    });
    blur();
    act(() => request("book:7"));
    expect(document.activeElement).toBe(grid);
  });

  it("a failed load focuses the container and drops the request", () => {
    const { store, grid } = renderRequests((state) => {
      state.collection.selectedId = 3;
      state.collection.booksCollection = { id: 3 };
    });
    blur();
    act(() => {
      store.dispatch(setSelectedCollection(null));
      request("book:7");
    });
    act(() => {
      store.dispatch(fetchBooksInSelectedCollection.pending("r1", null));
    });
    act(() => {
      store.dispatch(fetchBooksInSelectedCollection.rejected(new Error("x"), "r1", null));
    });
    expect(document.activeElement).toBe(grid);

    act(() => {
      store.dispatch(fetchBooksInSelectedCollection.pending("r2", null));
    });
    act(() => {
      store.dispatch(fetchBooksInSelectedCollection.fulfilled(books, "r2", null));
    });
    expect(focusedName()).not.toBe("F");
  });

  it("a stale series id is corrected from the loaded books", () => {
    const { store } = renderRequests(withSeries);
    // The top level does not list E (id 1): it is a volume of S.
    act(() => request("book:1"));
    expect(store.getState().series.selectedId).toBe(50);
    expect(focusedName()).toBe("E");
  });

  it("a request stops the entry follow, so a late reveal does not move the focus", () => {
    const { store } = renderRequests((state) => {
      withSeries(state);
      state.reader = {
        ...state.reader,
        book: null,
        isLoading: true,
        history: ["/current"],
        historyIndex: 0,
      };
    });
    act(() => request("book:7"));
    expect(focusedName()).toBe("F");

    act(() => {
      store.dispatch(
        loadBook.fulfilled(
          {
            entries: [],
            isDirectory: false,
            isNovel: false,
            hasPreviews: false,
            book: { ...books[2], seriesId: 50 }, // C, in S
            readingDirection: null,
          },
          "req",
          "/current",
        ),
      );
    });
    expect(store.getState().series.selectedId).toBeNull();
    expect(focusedName()).toBe("F");
  });

  it("a request drops the target left by a closed series", () => {
    const { store } = renderRequests((state) => {
      withSeries(state);
      state.series.selectedId = 50;
      state.tag = { ...state.tag, selectedId: 7 }; // hides every book
    });
    fireEvent.keyDown(document.body, { key: "Tab" }); // the user acts, so following ends
    act(() => {
      store.dispatch(setSelectedSeriesId(null)); // its card waits for the focus
    });
    act(() => {
      store.dispatch(setSelectedTag(null));
      request("book:7");
    });
    expect(focusedName()).toBe("F");

    const { books: listed } = store.getState().collection;
    act(() => {
      store.dispatch(fetchBooksInSelectedCollection.pending("r1", null));
      store.dispatch(fetchBooksInSelectedCollection.fulfilled([...listed], "r1", null));
    });
    expect(focusedName()).toBe("F");
  });

  it("choosing another collection while an open series shows nothing starts at its top", () => {
    const { store } = renderRequests((state) => {
      withSeries(state);
      state.series.selectedId = 50;
      state.tag = { ...state.tag, selectedId: 7 }; // hides every book
    });
    fireEvent.keyDown(document.body, { key: "Tab" }); // the user acts, so following ends
    act(() => {
      store.dispatch(setSelectedCollection(3));
    });
    act(() => {
      store.dispatch(fetchBooksInSelectedCollection.pending("r1", 3));
    });
    mockScrollToCell.mockClear();
    act(() => {
      const listed = store.getState().collection.books.map((b) => ({ ...b, tagIds: [7] }));
      store.dispatch(fetchBooksInSelectedCollection.fulfilled(listed, "r1", 3));
    });

    expect(screen.getByRole("gridcell", { name: "Series: S, 2 books" })).toBeInTheDocument();
    expect(mockScrollToCell).not.toHaveBeenCalled();
    expect(focusedName()).toBeNull();
  });

  it("the user's next input drops the target left by a closed series", () => {
    const { store } = renderRequests((state) => {
      withSeries(state);
      state.series.selectedId = 50;
      state.tag = { ...state.tag, selectedId: 7 }; // hides every book
    });
    fireEvent.keyDown(document.body, { key: "Tab" }); // the user acts, so following ends
    act(() => {
      store.dispatch(setSelectedSeriesId(null)); // its card waits for the focus
    });
    fireEvent.keyDown(document.body, { key: "Tab" });
    act(() => {
      store.dispatch(setSelectedTag(null));
    });

    expect(screen.getByRole("gridcell", { name: "Series: S, 2 books" })).toBeInTheDocument();
    expect(focusedName()).toBeNull();
  });

  it("a new collection drops the target left by a closed series", () => {
    const { store } = renderRequests((state) => {
      withSeries(state);
      state.series.selectedId = 50;
      state.tag = { ...state.tag, selectedId: 7 }; // hides every book
    });
    fireEvent.keyDown(document.body, { key: "Tab" }); // the user acts, so following ends
    act(() => {
      store.dispatch(setSelectedSeriesId(null)); // its card waits for the focus
    });
    act(() => {
      store.dispatch(setSelectedCollection(3));
      store.dispatch(setSelectedTag(null));
    });

    expect(screen.getByRole("gridcell", { name: "Series: S, 2 books" })).toBeInTheDocument();
    expect(focusedName()).toBeNull();
  });

  it("opening and closing a series from elsewhere leaves the DOM focus there", () => {
    const { store } = renderRequests(withSeries);
    fireEvent.keyDown(document.body, { key: "Tab" }); // the user acts, so following ends
    const outside = document.createElement("button");
    document.body.appendChild(outside);
    onTestFinished(() => outside.remove());
    act(() => outside.focus());

    act(() => {
      store.dispatch(setSelectedSeriesId(50));
    });
    expect(focusedName()).toBe("C");
    expect(document.activeElement).toBe(outside);

    act(() => {
      store.dispatch(setSelectedSeriesId(null));
    });
    expect(focusedName()).toBe("Series: S, 2 books");
    expect(document.activeElement).toBe(outside);
  });

  it("focusing the grid with nothing focused starts at the first card", () => {
    const { store } = renderRequests((state) => {
      state.collection = { ...state.collection, books: [], status: "loading" };
    });
    fireEvent.keyDown(document.body, { key: "Tab" }); // the user acts, so following ends
    act(() => {
      store.dispatch(fetchBooksInSelectedCollection.pending("r1", null));
      store.dispatch(fetchBooksInSelectedCollection.fulfilled(books, "r1", null));
    });
    expect(focusedName()).toBeNull();

    act(() => keyboard?.requestGridFocus());
    expect(focusedName()).toBe("A");
  });

  it("requesting the already focused key again re-focuses the grid", () => {
    const { grid } = renderRequests();
    act(() => request("book:7"));
    blur();
    act(() => request("book:7"));
    expect(document.activeElement).toBe(grid);
  });
});
