import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useElementSize } from "../../../hooks/useElementSize";
import i18n from "../../../i18n/config";
import type { RootState } from "../../../store/store";
import { createMockBookWithState, createMockSeries, createMockTag } from "../../../test/factories";
import {
  createBasePreloadedState,
  mockSettingsCommands,
  renderWithProviders,
} from "../../../test/utils";
import { setSettings } from "../../Settings/slice";
import { BookshelfKeyboardProvider } from "../BookshelfKeyboardContext";
import { fetchBooksInSelectedCollection } from "../slice";
import BookGrid from "./BookGrid";

// Organizing books with the real provider, top bar, dialogs, menus and store.

vi.mock("../../../hooks/useElementSize");
vi.mock("../../../utils/WindowOpener", () => ({ openSettingsWindow: vi.fn() }));
vi.mock("../../../hooks/useDragDropEvent", () => ({ useDragDropEvent: () => {} }));

// Names sort A..F; C (id 9) and E (id 1) are in series 50 ("S").
const books = [6, 2, 9, 4, 1, 7].map((id, i) =>
  createMockBookWithState({
    id,
    displayName: String.fromCharCode(65 + i),
    filePath: `/books/${id}.zip`,
    seriesId: id === 9 || id === 1 ? 50 : null,
    tagIds: [],
  }),
);

const renderShelf = (adjust: (state: RootState) => void = () => {}) => {
  mockSettingsCommands();
  const state = createBasePreloadedState();
  state.view = { ...state.view, activeView: "bookshelf" };
  state.collection = {
    ...state.collection,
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
      <BookGrid />
    </BookshelfKeyboardProvider>,
    { preloadedState: state },
  );
  return {
    ...utils,
    user: userEvent.setup(),
    grid: () => screen.getByTestId("book-grid-container"),
  };
};

const selectedCount = (store: { getState: () => RootState }) =>
  store.getState().bookshelfSelection.selectedCount;

/** The name of the cell the grid reports as focused, or null. */
const focusedName = () => {
  const id = screen.getByTestId("book-grid-container").getAttribute("aria-activedescendant");
  return id ? document.getElementById(id)?.getAttribute("aria-label") : null;
};
const dialogGone = () =>
  waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

describe("BookGrid organize: dialog outcomes", () => {
  beforeEach(() => {
    vi.mocked(useElementSize).mockReturnValue({ width: 1000, height: 800 });
  });

  it("Cancel keeps the selection; a confirmed action on the selection clears it", async () => {
    const { store, user } = renderShelf();
    fireEvent.click(screen.getByAltText("A"), { ctrlKey: true });
    fireEvent.click(screen.getByAltText("B"), { ctrlKey: true });
    expect(selectedCount(store)).toBe(2);

    const removeLabel = i18n.t("bookshelf.remove-book", { count: 2 });
    await user.click(screen.getByRole("button", { name: removeLabel }));
    await user.click(
      screen.getByRole("button", { name: i18n.t("bookshelf.book-deletion.cancel-button") }),
    );
    expect(selectedCount(store)).toBe(2);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: removeLabel }));
    await user.click(
      screen.getByRole("button", { name: i18n.t("bookshelf.book-deletion.delete-button") }),
    );
    await waitFor(() => expect(selectedCount(store)).toBe(0));
  });

  it("an action on one book outside the selection keeps the selection", async () => {
    const { store, user } = renderShelf();
    fireEvent.click(screen.getByAltText("A"), { ctrlKey: true });
    fireEvent.contextMenu(screen.getByAltText("B"));
    await user.click(screen.getByRole("menuitem", { name: i18n.t("bookshelf.tag.set-tags") }));
    await user.click(screen.getByRole("button", { name: /ok/i }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(store.getState().bookshelfSelection.selectedIds).toEqual({ 6: true });
  });

  it("a confirmed action from a right-click on the only selected book clears it", async () => {
    const { store, user } = renderShelf();
    fireEvent.click(screen.getByAltText("A"), { ctrlKey: true });
    fireEvent.contextMenu(screen.getByAltText("A"));
    await user.click(screen.getByRole("menuitem", { name: i18n.t("bookshelf.tag.set-tags") }));
    await user.click(screen.getByRole("button", { name: /ok/i }));

    await waitFor(() => expect(selectedCount(store)).toBe(0));
  });
});

describe("BookGrid organize: Delete and the focus after a dialog", () => {
  beforeEach(() => {
    vi.mocked(useElementSize).mockReturnValue({ width: 1000, height: 800 });
  });

  /** Renders the shelf with the grid focused on the item at `index` (top level: A B D F S). */
  const renderFocused = (index: number, adjust?: (state: RootState) => void) => {
    const utils = renderShelf(adjust);
    act(() => utils.grid().focus());
    fireEvent.keyDown(utils.grid(), { key: "Home" });
    for (let i = 0; i < index; i++) {
      fireEvent.keyDown(utils.grid(), { key: "ArrowRight" });
    }
    return utils;
  };
  const deletionTitle = (count: number) => i18n.t("bookshelf.book-deletion.title", { count });

  it("Delete asks to remove the focused book, or the selection when there is one", async () => {
    const { grid, user } = renderFocused(1); // B
    fireEvent.keyDown(grid(), { key: "Delete" });
    const dialog = screen.getByRole("dialog", { name: deletionTitle(1) });
    expect(within(dialog).getByText('"B"')).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await dialogGone();

    fireEvent.click(screen.getByAltText("D"), { ctrlKey: true });
    fireEvent.click(screen.getByAltText("F"), { ctrlKey: true });
    act(() => grid().focus());
    fireEvent.keyDown(grid(), { key: "Home" }); // A, not selected
    fireEvent.keyDown(grid(), { key: "Delete" });
    expect(screen.getByRole("dialog", { name: deletionTitle(2) })).toBeInTheDocument();
  });

  it("a held Delete opens one dialog", () => {
    const { grid } = renderFocused(0);
    fireEvent.keyDown(grid(), { key: "Delete", repeat: true });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.keyDown(grid(), { key: "Delete" });
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  it("after a dialog opened with Delete closes, the grid has focus on the same book", async () => {
    const { grid, user } = renderFocused(1);
    fireEvent.keyDown(grid(), { key: "Delete" });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await dialogGone();
    await waitFor(() => expect(document.activeElement).toBe(grid()));
    expect(focusedName()).toBe("B");
  });

  it("after the focused book is removed, the focus is on the book now at its index", async () => {
    const { grid, store, user } = renderFocused(1);
    fireEvent.keyDown(grid(), { key: "Delete" });
    await user.click(
      screen.getByRole("button", { name: i18n.t("bookshelf.book-deletion.delete-button") }),
    );
    act(() => {
      store.dispatch(fetchBooksInSelectedCollection.pending("r1", null));
      store.dispatch(
        fetchBooksInSelectedCollection.fulfilled(
          books.filter((book) => book.id !== 2),
          "r1",
          null,
        ),
      );
    });
    await dialogGone();
    await waitFor(() => expect(document.activeElement).toBe(grid()));
    expect(focusedName()).toBe("D");
  });

  it("after the last book is removed, the grid container keeps the focus", async () => {
    const only = books.filter((book) => book.id === 6);
    const { grid, store, user } = renderFocused(0, (state) => {
      state.collection.books = only;
    });
    fireEvent.keyDown(grid(), { key: "Delete" });
    await user.click(
      screen.getByRole("button", { name: i18n.t("bookshelf.book-deletion.delete-button") }),
    );
    act(() => {
      store.dispatch(fetchBooksInSelectedCollection.pending("r1", null));
      store.dispatch(fetchBooksInSelectedCollection.fulfilled([], "r1", null));
    });
    await dialogGone();
    await waitFor(() => expect(document.activeElement).toBe(grid()));
  });

  it("focus follows the book by key when it moved while the dialog was open", async () => {
    const { grid, store, user } = renderFocused(1); // B, index 1
    fireEvent.keyDown(grid(), { key: "Delete" });
    act(() => {
      const settings = store.getState().settings;
      store.dispatch(
        setSettings({ ...settings, bookshelf: { ...settings.bookshelf, sortOrder: "name_desc" } }),
      );
    });
    await user.keyboard("{Escape}");
    await dialogGone();
    await waitFor(() => expect(document.activeElement).toBe(grid()));
    expect(focusedName()).toBe("B");
  });

  it("a confirm from the action bar that empties the selection focuses the grid", async () => {
    const { grid, store, user } = renderShelf();
    fireEvent.click(screen.getByAltText("A"), { ctrlKey: true });
    await user.click(
      screen.getByRole("button", { name: i18n.t("bookshelf.remove-book", { count: 1 }) }),
    );
    await user.click(
      screen.getByRole("button", { name: i18n.t("bookshelf.book-deletion.delete-button") }),
    );
    await waitFor(() => expect(selectedCount(store)).toBe(0));
    await dialogGone();
    await waitFor(() => expect(document.activeElement).toBe(grid()));
  });

  it("the action bar's Clear selection focuses the grid", async () => {
    const { grid, store, user } = renderShelf();
    fireEvent.click(screen.getByAltText("A"), { ctrlKey: true });
    await user.click(screen.getByRole("button", { name: "clear-selection" }));
    expect(selectedCount(store)).toBe(0);
    await waitFor(() => expect(document.activeElement).toBe(grid()));
  });

  it("after the top bar's Edit Series Order dialog closes, its button has the focus", async () => {
    const { user } = renderShelf((state) => {
      state.series.selectedId = 50;
    });
    const editOrder = screen.getByRole("button", {
      name: i18n.t("bookshelf.series.edit-order.title"),
    });
    act(() => editOrder.focus());
    await user.keyboard("{Enter}");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await dialogGone();
    await waitFor(() => expect(document.activeElement).toBe(editOrder));
  });

  it("after the top bar's Add books dialog closes, its button has the focus", async () => {
    const { user } = renderShelf();
    const add = screen.getByRole("button", { name: i18n.t("bookshelf.add-books") });
    act(() => add.focus());
    await user.keyboard("{Enter}");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await dialogGone();
    await waitFor(() => expect(document.activeElement).toBe(add));
  });
});
