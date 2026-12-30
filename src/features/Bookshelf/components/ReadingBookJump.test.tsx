import { act, fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useElementSize } from "../../../hooks/useElementSize";
import type { RootState } from "../../../store/store";
import {
  createMockBookWithState,
  createMockCollection,
  createMockSeries,
  createMockTag,
} from "../../../test/factories";
import { testTheme } from "../../../test/theme";
import {
  createBasePreloadedState,
  mockSettingsCommands,
  renderWithProviders,
} from "../../../test/utils";
import { BookshelfKeyboardProvider } from "../BookshelfKeyboardContext";
import { fetchBooksInSelectedCollection, setSearchText } from "../slice";
import BookGrid from "./BookGrid";
import { focusRingShadow } from "./focusRing";
import MenuList from "./MenuList";

// Going to the reading book with the real provider, left pane, top bar and grid.

vi.mock("../../../hooks/useElementSize");
vi.mock("../../../utils/WindowOpener", () => ({ openSettingsWindow: vi.fn() }));
vi.mock("../../../hooks/useDragDropEvent", () => ({ useDragDropEvent: () => {} }));

// Names sort A..F; C (id 9) and E (id 1) are in series 50 ("S"); A, B, D and F carry tag 2.
const books = [6, 2, 9, 4, 1, 7].map((id, i) =>
  createMockBookWithState({
    id,
    displayName: String.fromCharCode(65 + i),
    filePath: `/books/${id}.zip`,
    seriesId: id === 9 || id === 1 ? 50 : null,
    tagIds: id === 9 || id === 1 ? [] : [2],
  }),
);
const [bookA, , bookC] = books;

const renderShelf = (adjust: (state: RootState) => void = () => {}) => {
  mockSettingsCommands();
  const state = createBasePreloadedState();
  state.view = { ...state.view, activeView: "bookshelf" };
  state.collection = {
    ...state.collection,
    collections: [createMockCollection({ id: 3, name: "Comics" })],
    books,
    status: "succeeded",
    booksCollection: { id: null },
  };
  state.series = {
    ...state.series,
    series: [createMockSeries({ id: 50, name: "S" })],
    status: "succeeded",
  };
  state.tag = { ...state.tag, tags: [createMockTag({ id: 2, name: "Fav" })] };
  state.settings = {
    ...state.settings,
    bookshelf: { ...state.settings.bookshelf, sortOrder: "name_asc" },
  };
  adjust(state);
  const utils = renderWithProviders(
    <BookshelfKeyboardProvider isActive>
      <MenuList onClickAddCollection={vi.fn()} onClickAddBookTag={vi.fn()} />
      <BookGrid />
    </BookshelfKeyboardProvider>,
    { preloadedState: state },
  );
  return { ...utils, grid: () => screen.getByTestId("book-grid-container") };
};

const reading = (book: (typeof books)[number] | null) => (state: RootState) => {
  state.reader = { ...state.reader, book, history: ["/current"], historyIndex: 0 };
};

/** The name of the cell the grid reports as focused, or null. */
const focusedName = () => {
  const id = screen.getByTestId("book-grid-container").getAttribute("aria-activedescendant");
  return id ? document.getElementById(id)?.getAttribute("aria-label") : null;
};
const shadowOf = (element: HTMLElement) =>
  getComputedStyle(element).boxShadow.replace(/,\s*/g, ",");
const cardOf = (name: string) => screen.getByAltText(name).closest(".MuiCard-root") as HTMLElement;
const readingRing = focusRingShadow(
  testTheme,
  testTheme.palette.secondary.main,
  testTheme.shadows[8],
).replace(/,\s*/g, ",");

describe("going to the reading book", () => {
  beforeEach(() => {
    vi.mocked(useElementSize).mockReturnValue({ width: 1000, height: 800 });
  });

  it("R focuses the reading book with the ring, opening its series", () => {
    const { store, grid } = renderShelf(reading(bookC));
    fireEvent.keyDown(grid(), { key: "Backspace" }); // out of S
    fireEvent.keyDown(grid(), { key: "Home" });
    expect(store.getState().series.selectedId).toBeNull();

    fireEvent.keyDown(grid(), { key: "r" });

    expect(store.getState().series.selectedId).toBe(50);
    expect(document.activeElement).toBe(grid());
    expect(focusedName()).toBe("C");
    expect(shadowOf(cardOf("C"))).toBe(readingRing);
  });

  it("R from the left pane or the top bar moves the focus to the grid", () => {
    const { grid } = renderShelf(reading(bookA));
    fireEvent.keyDown(grid(), { key: "End" });

    fireEvent.keyDown(document.body, { key: "F6" }); // the left pane
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "r" });
    expect(document.activeElement).toBe(grid());
    expect(focusedName()).toBe("A");

    fireEvent.keyDown(grid(), { key: "End" });
    const settings = screen.getByRole("button", { name: "Settings" });
    act(() => settings.focus());
    fireEvent.keyDown(settings, { key: "r" });
    expect(document.activeElement).toBe(grid());
    expect(focusedName()).toBe("A");
  });

  it("R with the book hidden by a tag and a search switches to All Books with neither, and focuses it", () => {
    const { store, grid } = renderShelf((state) => {
      reading(bookC)(state);
      state.tag.selectedId = 2;
      state.collection.searchText = "A";
    });
    fireEvent.keyDown(grid(), { key: "r" });

    expect(store.getState().tag.selectedId).toBeNull();
    expect(store.getState().collection.searchText).toBe("");
    expect(store.getState().series.selectedId).toBe(50);
    expect(focusedName()).toBe("C");
  });

  it("R from inside the book's series in another collection, with the book hidden there, ends in that series under All Books", () => {
    const { store, grid } = renderShelf((state) => {
      reading(bookC)(state);
      state.collection.selectedId = 3;
      state.collection.booksCollection = { id: 3 };
      state.series.selectedId = 50;
    });
    act(() => {
      store.dispatch(setSearchText("E")); // hides C, keeps E
    });
    fireEvent.keyDown(grid(), { key: "r" });
    // The series is open at once, not only after All Books has loaded.
    expect(store.getState().series.selectedId).toBe(50);
    act(() => {
      store.dispatch(fetchBooksInSelectedCollection.pending("r1", null));
    });
    act(() => {
      store.dispatch(fetchBooksInSelectedCollection.fulfilled(books, "r1", null));
    });

    expect(store.getState().collection.selectedId).toBeNull();
    expect(store.getState().series.selectedId).toBe(50);
    expect(focusedName()).toBe("C");
  });

  it("R keeps the selection when the book is already shown", () => {
    const { store, grid } = renderShelf(reading(bookA));
    fireEvent.keyDown(grid(), { key: "End" }); // the S card (top level: A B D F S)
    fireEvent.keyDown(grid(), { key: "ArrowLeft" }); // F
    fireEvent.keyDown(grid(), { key: " " });
    expect(store.getState().bookshelfSelection.selectedCount).toBe(1);

    fireEvent.keyDown(grid(), { key: "r" });

    expect(focusedName()).toBe("A");
    expect(store.getState().bookshelfSelection.selectedCount).toBe(1);
  });

  it("R with no reading book does nothing", () => {
    const { store, grid } = renderShelf(reading(null));
    fireEvent.keyDown(grid(), { key: "End" });
    fireEvent.keyDown(grid(), { key: "r" });
    expect(focusedName()).toBe("Series: S, 2 books");
    expect(store.getState().series.selectedId).toBeNull();
  });

  it("the button goes to the reading book: a click shows no ring, Enter does", async () => {
    const user = userEvent.setup();
    const { grid } = renderShelf(reading(bookA));
    fireEvent.keyDown(grid(), { key: "End" });
    const button = screen.getByRole("button", { name: "Go to reading book" });

    await user.click(button);
    expect(document.activeElement).toBe(grid());
    expect(focusedName()).toBe("A");
    expect(shadowOf(cardOf("A"))).not.toBe(readingRing);

    // Back in pointer mode, on another card, so only the Enter brings the ring back.
    await user.click(screen.getByAltText("F"));
    expect(shadowOf(cardOf("A"))).not.toBe(readingRing);
    act(() => button.focus());
    await user.keyboard("{Enter}");
    expect(document.activeElement).toBe(grid());
    expect(focusedName()).toBe("A");
    expect(shadowOf(cardOf("A"))).toBe(readingRing);
  });

  it("Tab order in the top bar: search, Go to reading book, Add books, settings, Sort by, size", async () => {
    const user = userEvent.setup();
    renderShelf(reading(bookA));
    const search = screen.getByRole("searchbox", { name: "Search books" });
    act(() => search.focus());
    const stops: Element[] = [];
    for (let i = 0; i < 5; i++) {
      await user.tab();
      stops.push(document.activeElement as Element);
    }
    expect(stops.slice(0, 4)).toEqual([
      screen.getByRole("button", { name: "Go to reading book" }),
      screen.getByRole("button", { name: "Add books" }),
      screen.getByRole("button", { name: "Settings" }),
      screen.getByRole("combobox"),
    ]);

    // The size buttons are one stop.
    const sizes = screen.getByRole("group", { name: "Change grid size" });
    expect(sizes).toContainElement(stops[4] as HTMLElement);
    await user.tab();
    expect(sizes).not.toContainElement(document.activeElement as HTMLElement);
  });

  /** Collection 3 shows A and B only; the reading book C is not in it. */
  const inComics = (state: RootState) => {
    reading(bookC)(state);
    state.collection.collections = [
      createMockCollection({ id: 3, name: "Comics" }),
      createMockCollection({ id: 5, name: "Novels" }),
    ];
    state.collection.selectedId = 3;
    state.collection.booksCollection = { id: 3 };
    state.collection.books = books.slice(0, 2);
  };
  const loadAllBooks = (store: { dispatch: (action: unknown) => unknown }, id = "r1") => {
    act(() => {
      store.dispatch(fetchBooksInSelectedCollection.pending(id, null));
    });
    act(() => {
      store.dispatch(fetchBooksInSelectedCollection.fulfilled(books, id, null));
    });
  };

  it("a key pressed while All Books loads cancels the request, so the focus stays where the user moved it", () => {
    const { store, grid } = renderShelf(inComics);
    fireEvent.keyDown(grid(), { key: "r" });
    fireEvent.keyDown(document.body, { key: "F6" }); // the left pane
    const leftPane = document.activeElement;
    loadAllBooks(store);
    expect(document.activeElement).toBe(leftPane);
  });

  it("choosing another collection while All Books loads cancels the request", () => {
    const { store, grid } = renderShelf(inComics);
    fireEvent.keyDown(grid(), { key: "r" });
    const novels = screen.getByText("Novels");
    fireEvent.pointerDown(novels);
    fireEvent.click(novels);
    act(() => {
      store.dispatch(fetchBooksInSelectedCollection.pending("r2", 5));
    });
    act(() => {
      store.dispatch(fetchBooksInSelectedCollection.fulfilled(books, "r2", 5));
    });
    expect(store.getState().series.selectedId).toBeNull();
  });

  it("R from a collection whose load failed waits for All Books", () => {
    const { store, grid } = renderShelf((state) => {
      reading(bookC)(state);
      state.collection.selectedId = 3;
      state.collection.status = "failed";
      state.collection.booksCollection = null;
      state.collection.books = [];
    });
    fireEvent.keyDown(grid(), { key: "r" });
    loadAllBooks(store);
    expect(store.getState().series.selectedId).toBe(50);
    expect(focusedName()).toBe("C");
  });

  it("R with the reading book gone from the library lands on All Books' first item, not in its old series", () => {
    const gone = createMockBookWithState({ id: 99, displayName: "Z", seriesId: 50 });
    const { store, grid } = renderShelf((state) => {
      reading(gone)(state);
      state.tag.selectedId = 2;
    });
    fireEvent.keyDown(grid(), { key: "r" });
    expect(store.getState().series.selectedId).toBeNull();
    expect(focusedName()).toBe("A");
  });

  it("R keeps the selection inside the reading book's open series", () => {
    const { store, grid } = renderShelf((state) => {
      reading(bookC)(state);
      state.series.selectedId = 50;
    });
    fireEvent.keyDown(grid(), { key: "End" }); // E
    fireEvent.keyDown(grid(), { key: " " });
    fireEvent.keyDown(grid(), { key: "r" });
    expect(focusedName()).toBe("C");
    expect(store.getState().bookshelfSelection.selectedCount).toBe(1);
  });
});
