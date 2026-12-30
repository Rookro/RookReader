import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../bindings/api";
import { useElementSize } from "../../../hooks/useElementSize";
import i18n from "../../../i18n/config";
import type { RootState } from "../../../store/store";
import {
  createMockBookWithState,
  createMockCollection,
  createMockSeries,
  createMockTag,
} from "../../../test/factories";
import { mockScrollToCell } from "../../../test/mocks/components";
import {
  createBasePreloadedState,
  mockSettingsCommands,
  renderWithProviders,
} from "../../../test/utils";
import { setSettings } from "../../Settings/slice";
import { BookshelfKeyboardProvider } from "../BookshelfKeyboardContext";
import { fetchSeries } from "../seriesSlice";
import { fetchBooksInSelectedCollection, setSelectedCollection } from "../slice";
import BookGrid from "./BookGrid";
import MenuList from "./MenuList";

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

const renderShelf = (
  adjust: (state: RootState) => void = () => {},
  { withLeftPane = false }: { withLeftPane?: boolean } = {},
) => {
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
      {withLeftPane && <MenuList onClickAddCollection={vi.fn()} onClickAddBookTag={vi.fn()} />}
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

    const removeLabel = i18n.t("bookshelf.remove-from-library");
    await user.click(screen.getByRole("button", { name: removeLabel }));
    await user.click(
      screen.getByRole("button", { name: i18n.t("bookshelf.book-deletion.cancel-button") }),
    );
    expect(selectedCount(store)).toBe(2);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: removeLabel }));
    await user.click(screen.getByRole("button", { name: i18n.t("bookshelf.remove-from-library") }));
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

describe("BookGrid organize: removing from a collection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useElementSize).mockReturnValue({ width: 1000, height: 800 });
  });

  const inCollection = (state: RootState) => {
    state.collection.collections = [createMockCollection({ id: 3, name: "Favourites" })];
    state.collection.selectedId = 3;
    state.collection.booksCollection = { id: 3 };
  };

  it("only takes the book of an open series out of the collection", async () => {
    const { user } = renderShelf((state) => {
      inCollection(state);
      state.series.selectedId = 50;
    });
    fireEvent.contextMenu(screen.getByAltText("C"));
    await user.click(screen.getByRole("menuitem", { name: "Remove from collection" }));

    const dialog = screen.getByRole("dialog", { name: "Remove this book from the collection?" });
    expect(within(dialog).getByText('"Favourites"')).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Remove from collection" }));

    await waitFor(() => expect(api.removeBooksFromCollection).toHaveBeenCalledWith(3, [9]));
    expect(api.deleteBooks).not.toHaveBeenCalled();
  });

  it.each([
    [inCollection, "Remove from collection"],
    [undefined, "Remove from library"],
  ])("names the action bar's button after what it does (%#)", (adjust, name) => {
    renderShelf(adjust);
    fireEvent.click(screen.getByAltText("A"), { ctrlKey: true });

    expect(screen.getByRole("button", { name })).toBeInTheDocument();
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
  const deletionTitle = (count: number) =>
    count === 1
      ? i18n.t("bookshelf.book-deletion.library.title")
      : i18n.t("bookshelf.book-deletion.library.title-multiple", { count });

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
    await user.click(screen.getByRole("button", { name: i18n.t("bookshelf.remove-from-library") }));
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
    await user.click(screen.getByRole("button", { name: i18n.t("bookshelf.remove-from-library") }));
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
    await user.click(screen.getByRole("button", { name: i18n.t("bookshelf.remove-from-library") }));
    await user.click(screen.getByRole("button", { name: i18n.t("bookshelf.remove-from-library") }));
    await waitFor(() => expect(selectedCount(store)).toBe(0));
    await dialogGone();
    await waitFor(() => expect(document.activeElement).toBe(grid()));
  });

  it("clearing the selection with the mouse does not scroll the grid", async () => {
    const { grid, user } = renderShelf();
    const card = screen.getByAltText("F");
    fireEvent.pointerDown(card);
    fireEvent.click(card, { ctrlKey: true });
    mockScrollToCell.mockClear();
    await user.click(screen.getByRole("button", { name: i18n.t("bookshelf.selection.clear") }));
    await waitFor(() => expect(document.activeElement).toBe(grid()));
    expect(mockScrollToCell).not.toHaveBeenCalled();
  });

  it("the action bar's Clear selection focuses the grid", async () => {
    const { grid, store, user } = renderShelf();
    fireEvent.click(screen.getByAltText("A"), { ctrlKey: true });
    await user.click(screen.getByRole("button", { name: i18n.t("bookshelf.selection.clear") }));
    expect(selectedCount(store)).toBe(0);
    await waitFor(() => expect(document.activeElement).toBe(grid()));
  });

  describe("the open series' buttons in the top bar", () => {
    const inSeries = (state: RootState) => {
      state.series.selectedId = 50;
    };
    const RENAME = i18n.t("bookshelf.series.rename-title");
    const ORDER = i18n.t("bookshelf.series.edit-order.button");
    const ORDER_DIALOG = i18n.t("bookshelf.series.edit-order.title");
    const button = (name: string) => screen.getByRole("button", { name });
    type User = ReturnType<typeof userEvent.setup>;
    const byMouse = (user: User, name: string) => user.click(button(name));
    const byKey = async (user: User, name: string) => {
      act(() => button(name).focus());
      await user.keyboard("{Enter}");
    };

    it.each([
      [RENAME, "by mouse", byMouse, RENAME],
      [RENAME, "by key", byKey, RENAME],
      [ORDER, "by mouse", byMouse, ORDER_DIALOG],
      [ORDER, "by key", byKey, ORDER_DIALOG],
    ])("%s, pressed %s, has the focus after its dialog is cancelled", async (...row) => {
      const [name, , press, dialog] = row;
      const { user, store } = renderShelf(inSeries);
      await press(user, name);
      expect(await screen.findByRole("dialog", { name: dialog })).toBeInTheDocument();
      await user.keyboard("{Escape}");
      await dialogGone();
      await waitFor(() => expect(document.activeElement).toBe(button(name)));
      expect(store.getState().series.selectedId).toBe(50);
    });

    it("Rename Series has the focus after a rename, and the new name is shown", async () => {
      vi.mocked(api.renameSeries).mockResolvedValue(createMockSeries({ id: 50, name: "T" }));
      const { user } = renderShelf(inSeries);
      await byKey(user, RENAME);
      const input = await screen.findByRole("textbox");
      await waitFor(() => expect(input).toHaveFocus());
      await user.clear(input);
      await user.type(input, "T{Enter}");
      await dialogGone();
      expect(api.renameSeries).toHaveBeenCalledWith(50, "T");
      await waitFor(() => expect(document.activeElement).toBe(button(RENAME)));
      expect(
        within(screen.getByRole("navigation", { name: "Location" })).getByText("T"),
      ).toBeInTheDocument();
    });

    it("Edit order has the focus after a new order is saved", async () => {
      vi.mocked(api.getBooksBySeries).mockResolvedValue(books.filter((b) => b.seriesId === 50));
      const { user } = renderShelf(inSeries);
      await byKey(user, ORDER);
      const save = await screen.findByRole("button", {
        name: i18n.t("bookshelf.collection.ok-button"),
      });
      await waitFor(() => expect(save).toBeEnabled());
      await user.click(save);
      await dialogGone();
      expect(api.setSeriesOrder).toHaveBeenCalledOnce();
      await waitFor(() => expect(document.activeElement).toBe(button(ORDER)));
    });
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

describe("BookGrid organize: menus from the keyboard", () => {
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
  const removeItem = (count: number) =>
    screen.getByRole("menuitem", {
      name:
        count === 1
          ? i18n.t("bookshelf.remove-from-library")
          : i18n.t("bookshelf.remove-from-library-multiple", { count }),
    });
  const menuGone = () => waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
  /** The books with B (id 2) and the series' books regrouped as given. */
  const refetch = (store: { dispatch: (action: unknown) => unknown }, next: typeof books) =>
    act(() => {
      store.dispatch(fetchBooksInSelectedCollection.pending("r1", null));
      store.dispatch(fetchBooksInSelectedCollection.fulfilled(next, "r1", null));
    });

  it("the menu key opens the focused book's menu, for the selection when there is one", async () => {
    const { grid, user } = renderFocused(1); // B
    fireEvent.keyDown(grid(), { key: "ContextMenu" });
    expect(removeItem(1)).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await menuGone();

    fireEvent.click(screen.getByAltText("D"), { ctrlKey: true });
    fireEvent.click(screen.getByAltText("F"), { ctrlKey: true });
    act(() => grid().focus());
    fireEvent.keyDown(grid(), { key: "Home" }); // A, not selected
    fireEvent.keyDown(grid(), { key: "ContextMenu" });
    expect(removeItem(2)).toBeInTheDocument();
  });

  it("the menu opens where the card is after the scroll", () => {
    const { grid } = renderFocused(1); // B
    const cell = document.getElementById(
      grid().getAttribute("aria-activedescendant") ?? "",
    ) as HTMLElement;
    let bottom = 700;
    vi.spyOn(cell, "getBoundingClientRect").mockImplementation(
      () => ({ left: 100, bottom }) as DOMRect,
    );
    mockScrollToCell.mockImplementationOnce(() => {
      bottom = 320;
    });

    fireEvent.keyDown(grid(), { key: "ContextMenu" });

    const paper = screen.getByRole("menu").closest(".MuiPaper-root") as HTMLElement;
    expect(paper.style.top).toBe("320px");
  });

  it("Shift+F10 on a series card opens the series menu", () => {
    const { grid } = renderFocused(4); // S
    fireEvent.keyDown(grid(), { key: "F10", shiftKey: true });
    expect(
      screen.getByRole("menuitem", { name: i18n.t("bookshelf.series.ungroup-series") }),
    ).toBeInTheDocument();
  });

  it("Esc in a keyboard menu returns the focus to the grid on the same card", async () => {
    const { grid, user } = renderFocused(1);
    fireEvent.keyDown(grid(), { key: "ContextMenu" });
    await waitFor(() => expect(document.activeElement).not.toBe(grid()));
    await user.keyboard("{Escape}");
    await menuGone();
    await waitFor(() => expect(document.activeElement).toBe(grid()));
    expect(focusedName()).toBe("B");
  });

  it("Open in a series' keyboard menu leads to its first volume, with the focus", async () => {
    const { grid, store, user } = renderFocused(4); // S
    fireEvent.keyDown(grid(), { key: "ContextMenu" });
    await waitFor(() => expect(document.activeElement).not.toBe(grid()));
    await user.keyboard("{Enter}");
    await menuGone();

    expect(store.getState().series.selectedId).toBe(50);
    await waitFor(() => expect(document.activeElement).toBe(grid()));
    expect(focusedName()).toBe("C");
  });

  it("Open file location in a keyboard menu gives the focus back to the card", async () => {
    const { grid, user } = renderFocused(1); // B
    fireEvent.keyDown(grid(), { key: "ContextMenu" });
    await waitFor(() => expect(document.activeElement).not.toBe(grid()));
    await user.keyboard("{ArrowDown}{Enter}");
    await menuGone();

    expect(revealItemInDir).toHaveBeenCalledOnce();
    await waitFor(() => expect(document.activeElement).toBe(grid()));
    expect(focusedName()).toBe("B");
  });

  it("a dialog opened from a keyboard menu returns the focus to the card when it closes", async () => {
    const { grid, user } = renderFocused(1);
    fireEvent.keyDown(grid(), { key: "ContextMenu" });
    await user.click(screen.getByRole("menuitem", { name: i18n.t("bookshelf.tag.set-tags") }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await dialogGone();
    await waitFor(() => expect(document.activeElement).toBe(grid()));
    expect(focusedName()).toBe("B");
  });

  describe("renaming a series", () => {
    /** Opens the rename dialog of S from the menu key and types another name for it. */
    const renameFromKeyboard = async (
      name: string,
      { grid, user }: ReturnType<typeof renderFocused>,
    ) => {
      vi.mocked(api.renameSeries).mockResolvedValue(createMockSeries({ id: 50, name }));
      fireEvent.keyDown(grid(), { key: "ContextMenu" });
      await user.click(screen.getByRole("menuitem", { name: "Rename Series" }));
      const field = screen.getByRole("textbox", { name: "Series name" });
      await user.clear(field);
      await user.type(field, `${name}{Enter}`);
      expect(api.renameSeries).toHaveBeenCalledWith(50, name);
      await dialogGone();
      await waitFor(() => expect(document.activeElement).toBe(grid()));
    };

    it("focuses the card at its new place in the sort order", async () => {
      const shelf = renderFocused(4); // S, the last one
      await renameFromKeyboard("AA", shelf); // A AA B D F
      expect(focusedName()).toMatch(/^Series: AA/);
    });

    it("focuses the card now at its index when the search hides it", async () => {
      const shelf = renderFocused(0, (state) => {
        state.collection.searchText = "s";
        state.collection.books = [
          ...books,
          createMockBookWithState({ id: 20, displayName: "G", seriesId: 51 }),
        ];
        state.series.series = [
          createMockSeries({ id: 50, name: "S" }),
          createMockSeries({ id: 51, name: "SA" }),
        ];
      });
      expect(focusedName()).toMatch(/^Series: S,/);
      await renameFromKeyboard("X", shelf);
      expect(focusedName()).toMatch(/^Series: SA/);
    });

    it("returns to the card on Esc", async () => {
      const { grid, user } = renderFocused(4);
      fireEvent.keyDown(grid(), { key: "ContextMenu" });
      await user.click(screen.getByRole("menuitem", { name: "Rename Series" }));
      await user.keyboard("{Escape}");
      await dialogGone();
      await waitFor(() => expect(document.activeElement).toBe(grid()));
      expect(focusedName()).toMatch(/^Series: S/);
    });

    it("returns to the grid when the series went away while its menu was open", async () => {
      const { grid, store, user } = renderFocused(4);
      fireEvent.keyDown(grid(), { key: "ContextMenu" });
      act(() => {
        store.dispatch(fetchSeries.fulfilled([], "r1"));
      });
      await user.click(screen.getByRole("menuitem", { name: "Rename Series" }));
      await menuGone();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      await waitFor(() => expect(document.activeElement).toBe(grid()));
    });

    it("focuses the name after a right-click too", async () => {
      const { user } = renderFocused(0);
      fireEvent.contextMenu(screen.getByRole("gridcell", { name: /^Series: S/ }));
      await user.click(screen.getByRole("menuitem", { name: "Rename Series" }));
      await menuGone();
      expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Series name" }));
    });
  });

  it("ungroup confirmed from a keyboard menu focuses the item now at the series' index", async () => {
    const { grid, store, user } = renderFocused(4); // S
    fireEvent.keyDown(grid(), { key: "ContextMenu" });
    await user.click(
      screen.getByRole("menuitem", { name: i18n.t("bookshelf.series.ungroup-series") }),
    );
    await user.click(
      screen.getByRole("button", { name: i18n.t("bookshelf.series.ungroup-series") }),
    );
    refetch(
      store,
      books.map((book) => ({ ...book, seriesId: null })),
    ); // A B C D E F
    await dialogGone();
    await waitFor(() => expect(document.activeElement).toBe(grid()));
    expect(focusedName()).toBe("E");
  });

  it("Delete on a series card asks to ungroup it, also with books selected; Cancel returns to the card", async () => {
    const { grid, store, user } = renderShelf();
    fireEvent.click(screen.getByAltText("A"), { ctrlKey: true });
    act(() => grid().focus());
    fireEvent.keyDown(grid(), { key: "End" }); // S
    fireEvent.keyDown(grid(), { key: "Delete" });
    expect(
      screen.getByRole("dialog", { name: i18n.t("bookshelf.series.ungroup-confirm.title") }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: i18n.t("common.cancel") }));
    await dialogGone();
    await waitFor(() => expect(document.activeElement).toBe(grid()));
    expect(focusedName()).toMatch(/^Series: S/);
    expect(selectedCount(store)).toBe(1);
  });

  it("a held Delete on a series card opens one confirmation", () => {
    const { grid } = renderFocused(4);
    fireEvent.keyDown(grid(), { key: "Delete", repeat: true });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.keyDown(grid(), { key: "Delete" });
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  it("a right-click menu does not move the focus to the grid when it closes", async () => {
    const { user } = renderShelf();
    const search = screen.getByLabelText(i18n.t("bookshelf.search-label"));
    act(() => search.focus());
    fireEvent.contextMenu(screen.getByAltText("B"));
    expect(screen.getByRole("menu")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await menuGone();
    await waitFor(() => expect(document.activeElement).toBe(search));
  });

  it("Set series from a keyboard menu puts the focus on the series card that now holds the book", async () => {
    const { grid, store, user } = renderFocused(1); // B, index 1
    fireEvent.keyDown(grid(), { key: "ContextMenu" });
    await user.click(screen.getByRole("menuitem", { name: i18n.t("bookshelf.series.set-series") }));
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByText("S"));
    await user.click(within(dialog).getByRole("button", { name: /ok/i }));
    await dialogGone();
    await waitFor(() => expect(document.activeElement).toBe(grid()));
    refetch(
      store,
      books.map((book) => (book.id === 2 ? { ...book, seriesId: 50 } : book)),
    ); // A D F S
    expect(focusedName()).toMatch(/^Series: S/);
  });

  it("a refetch that lands after the focus came back keeps it on the book it came from", async () => {
    const { grid, store, user } = renderShelf();
    fireEvent.click(screen.getByAltText("A"), { ctrlKey: true });
    fireEvent.click(screen.getByAltText("B"), { ctrlKey: true });
    act(() => grid().focus());
    fireEvent.keyDown(grid(), { key: "Home" });
    fireEvent.keyDown(grid(), { key: "ArrowRight" });
    fireEvent.keyDown(grid(), { key: "ArrowRight" }); // D, index 2
    fireEvent.keyDown(grid(), { key: "Delete" });
    await user.click(screen.getByRole("button", { name: i18n.t("bookshelf.remove-from-library") }));
    await dialogGone();
    await waitFor(() => expect(document.activeElement).toBe(grid()));
    await waitFor(() => expect(focusedName()).toBe("D"));

    refetch(
      store,
      books.filter((book) => book.id !== 6 && book.id !== 2),
    ); // D F S
    expect(focusedName()).toBe("D");
  });

  it("a key pressed after the focus came back stops a later refetch from moving it", async () => {
    const { grid, store, user } = renderFocused(2); // D
    fireEvent.keyDown(grid(), { key: "Delete" });
    await user.keyboard("{Escape}");
    await dialogGone();
    await waitFor(() => expect(document.activeElement).toBe(grid()));
    fireEvent.keyDown(grid(), { key: "ArrowRight" }); // F, index 3
    refetch(
      store,
      books.filter((book) => book.id !== 6),
    ); // B D F S
    expect(focusedName()).toMatch(/^Series: S/); // index 3: the focus stays at its position
  });
});

describe("BookGrid organize: the action bar in the F6 cycle", () => {
  beforeEach(() => {
    vi.mocked(useElementSize).mockReturnValue({ width: 1000, height: 800 });
  });

  const pressF6 = (shiftKey = false) =>
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "F6", shiftKey });
  const bar = () =>
    screen.getByText(i18n.t("bookshelf.selection.count", { count: 1 })).parentElement;
  const firstBarButton = () => within(bar() as HTMLElement).getAllByRole("button")[0];

  it("F6 from the grid goes to the action bar while books are selected, then to the left pane", () => {
    const { grid } = renderShelf(undefined, { withLeftPane: true });
    fireEvent.click(screen.getByAltText("A"), { ctrlKey: true });
    act(() => grid().focus());

    pressF6();
    expect(document.activeElement).toBe(firstBarButton());
    pressF6();
    expect(grid().contains(document.activeElement)).toBe(false);
    expect(bar()?.contains(document.activeElement)).toBe(false);
    expect(document.activeElement).not.toBe(document.body);
  });

  it("F6 skips the action bar when nothing is selected", () => {
    const { grid } = renderShelf(undefined, { withLeftPane: true });
    act(() => grid().focus());
    pressF6();
    expect(grid().contains(document.activeElement)).toBe(false);
    expect(document.activeElement).not.toBe(document.body);
    expect(screen.queryByText(i18n.t("bookshelf.selection.count", { count: 1 }))).toBeNull();
  });

  it("Shift+F6 from the left pane goes to the action bar's first button", () => {
    const { grid } = renderShelf(undefined, { withLeftPane: true });
    fireEvent.click(screen.getByAltText("A"), { ctrlKey: true });
    act(() => grid().focus());
    pressF6(); // the bar
    pressF6(); // the left pane
    pressF6(true);
    expect(document.activeElement).toBe(firstBarButton());
  });

  it("Esc on an action bar button returns to the grid without clearing the selection", () => {
    const { grid, store } = renderShelf();
    fireEvent.click(screen.getByAltText("A"), { ctrlKey: true });
    act(() => firstBarButton().focus());
    fireEvent.keyDown(firstBarButton(), { key: "Escape" });
    expect(document.activeElement).toBe(grid());
    expect(selectedCount(store)).toBe(1);
  });

  it("Clear selection from the keyboard moves the focus to the grid", async () => {
    const { grid, store, user } = renderShelf();
    fireEvent.click(screen.getByAltText("A"), { ctrlKey: true });
    act(() => screen.getByRole("button", { name: i18n.t("bookshelf.selection.clear") }).focus());
    await user.keyboard("{Enter}");
    expect(selectedCount(store)).toBe(0);
    await waitFor(() => expect(document.activeElement).toBe(grid()));
  });
});

describe("BookGrid organize: stale books and late dialog results", () => {
  beforeEach(() => {
    vi.mocked(useElementSize).mockReturnValue({ width: 1000, height: 800 });
  });

  it("the grid's keys do nothing while another collection's books are loading", () => {
    const { grid, store } = renderShelf();
    act(() => grid().focus());
    fireEvent.keyDown(grid(), { key: "Home" });
    act(() => {
      store.dispatch(setSelectedCollection(3));
      store.dispatch(fetchBooksInSelectedCollection.pending("r1", 3));
    });
    fireEvent.keyDown(grid(), { key: "Delete" });
    fireEvent.keyDown(grid(), { key: "a", ctrlKey: true });
    fireEvent.keyDown(grid(), { key: "ContextMenu" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("menu")).toBeNull();
    expect(selectedCount(store)).toBe(0);
  });

  it("a save that finishes after the dialog was cancelled keeps the selection", async () => {
    let finish: (value: null) => void = () => {};
    vi.mocked(api.setTagsForBooks).mockImplementationOnce(
      () =>
        new Promise<null>((resolve) => {
          finish = resolve;
        }),
    );
    const { store, user } = renderShelf();
    fireEvent.click(screen.getByAltText("A"), { ctrlKey: true });
    fireEvent.click(screen.getByAltText("B"), { ctrlKey: true });
    await user.click(screen.getByRole("button", { name: i18n.t("bookshelf.tag.set-tags") }));
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("checkbox"));
    await user.click(within(dialog).getByRole("button", { name: /ok/i }));
    await user.keyboard("{Escape}");
    await dialogGone();
    expect(selectedCount(store)).toBe(2);

    await act(async () => {
      finish(null);
    });
    expect(selectedCount(store)).toBe(2);
  });
});
