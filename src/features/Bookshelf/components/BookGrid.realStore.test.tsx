import { act, fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Profiler } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useElementSize } from "../../../hooks/useElementSize";
import { readingProgressChanged } from "../../../store/actions";
import type { RootState } from "../../../store/store";
import { createMockBookWithState } from "../../../test/factories";
import { createBasePreloadedState, renderWithProviders } from "../../../test/utils";
import { loadBook } from "../../BookReader/slice";
import type { BookCardProps } from "./BookCard";
import BookGrid from "./BookGrid";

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
  const utils = renderWithProviders(<BookGrid onBookSelect={onBookSelect} />, {
    preloadedState: state,
  });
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
    fireEvent.keyDown(grid, { key: "ArrowRight" }); // A (id 6)
    resetCounts();

    fireEvent.keyDown(grid, { key: "ArrowRight" }); // B (id 2)

    expect(toolbarRenders).toBe(0);
    expect(Object.fromEntries(cardRenders)).toEqual({ 6: 1, 2: 1 });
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
        readingProgressChanged({ bookId: 9, lastReadPageIndex: 5, cfi: null, lastOpenedAt: null }),
      );
    });

    expect(Object.fromEntries(cardRenders)).toEqual({ 9: 1 });
  });

  it("re-renders only the clicked card on a Ctrl+click", () => {
    renderGrid();
    resetCounts();

    fireEvent.click(screen.getByAltText("A"), { ctrlKey: true }); // id 6

    expect(toolbarRenders).toBe(0);
    expect(Object.fromEntries(cardRenders)).toEqual({ 6: 1 });
  });

  it("re-renders only the cards a plain click with a selection changes, and opens nothing", () => {
    const { onBookSelect } = renderGrid();
    fireEvent.click(screen.getByAltText("B"), { ctrlKey: true }); // id 2
    fireEvent.click(screen.getByAltText("D"), { ctrlKey: true }); // id 4
    resetCounts();

    fireEvent.click(screen.getByAltText("F")); // id 7

    expect(onBookSelect).not.toHaveBeenCalled();
    expect(toolbarRenders).toBe(0);
    expect(Object.fromEntries(cardRenders)).toEqual({ 2: 1, 4: 1, 7: 1 });
  });

  it("selects a Shift range in display order, not id order", () => {
    renderGrid();
    fireEvent.click(screen.getByAltText("A"), { ctrlKey: true });
    fireEvent.click(screen.getByAltText("D"), { shiftKey: true });

    // A, B, C and D are ids 6, 2, 9 and 4.
    expect(screen.getAllByTestId("CheckCircleIcon")).toHaveLength(4);
    const cardE = screen.getByAltText("E").closest(".MuiCard-root");
    if (!(cardE instanceof HTMLElement)) throw new Error("no card for E");
    expect(within(cardE).queryByTestId("CheckCircleIcon")).toBeNull();
  });

  it("opens the book on a plain click with nothing selected", () => {
    const { onBookSelect } = renderGrid();
    fireEvent.click(screen.getByAltText("C"));
    expect(onBookSelect).toHaveBeenCalledWith(books[2]);
  });

  it("toggles and extends the selection with Ctrl+Enter and Shift+Enter", () => {
    const { grid } = renderGrid();
    fireEvent.keyDown(grid, { key: "ArrowRight" }); // A
    fireEvent.keyDown(grid, { key: "Enter", ctrlKey: true });
    expect(screen.getAllByTestId("CheckCircleIcon")).toHaveLength(1);

    fireEvent.keyDown(grid, { key: "End" }); // F
    fireEvent.keyDown(grid, { key: "Enter", shiftKey: true });
    expect(screen.getAllByTestId("CheckCircleIcon")).toHaveLength(6);
  });

  it("opens the menu of a selected book on the whole selection, in display order", async () => {
    renderGrid();
    const user = userEvent.setup();
    fireEvent.click(screen.getByAltText("D"), { ctrlKey: true }); // id 4
    fireEvent.click(screen.getByAltText("B"), { ctrlKey: true }); // id 2

    fireEvent.contextMenu(screen.getByAltText("D"));
    await user.click(screen.getByRole("menuitem", { name: "Remove books" }));

    expect(screen.getByTestId("dialog")).toHaveTextContent("delete-books:2,4");
  });

  it("opens the menu of an unselected book on that book only", async () => {
    renderGrid();
    const user = userEvent.setup();
    fireEvent.click(screen.getByAltText("B"), { ctrlKey: true }); // id 2

    fireEvent.contextMenu(screen.getByAltText("F")); // id 7
    await user.click(screen.getByRole("menuitem", { name: "Remove book" }));

    expect(screen.getByTestId("dialog")).toHaveTextContent("delete-books:7");
  });
});
