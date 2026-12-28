import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { useLayoutEffect, useRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { api } from "../../../bindings/api";
import i18n from "../../../i18n/config";
import {
  createMockBookshelfActions,
  createMockCollection,
  createMockTag,
} from "../../../test/factories";
import {
  createBasePreloadedState,
  mockSettingsCommands,
  renderWithProviders,
} from "../../../test/utils";
import { BookshelfKeyboardProvider, useBookshelfKeyboard } from "../BookshelfKeyboardContext";
import { fetchCollections } from "../slice";
import { fetchTags } from "../tagSlice";
import { BookshelfActionsContext } from "./BookshelfActionsContext";
import BookshelfToolbar from "./BookshelfToolbar";
import { CollectionDialog } from "./Dialog/CollectionDialog";
import MenuList from "./MenuList";

// What the left pane and the top bar register for F6 and Ctrl+F, with the real provider.

const leftPaneState = (selectedCollectionId: number | null) => {
  const state = createBasePreloadedState();
  state.view.activeView = "bookshelf";
  state.collection = {
    ...state.collection,
    collections: [createMockCollection({ id: 1, name: "Comics" })],
    selectedId: selectedCollectionId,
  };
  state.tag = { ...state.tag, tags: [createMockTag({ id: 2, name: "Favourite" })], selectedId: 2 };
  return state;
};

const renderLeftPane = (selectedCollectionId: number | null) =>
  renderWithProviders(
    <BookshelfKeyboardProvider isActive>
      <MenuList onClickAddCollection={vi.fn()} onClickAddBookTag={vi.fn()} />
    </BookshelfKeyboardProvider>,
    { preloadedState: leftPaneState(selectedCollectionId) },
  );

const collectionsList = () => screen.getByRole("listbox", { name: "Collections" });
const tagsList = () => screen.queryByRole("listbox", { name: "Tags" });
/** The row a listbox points at with aria-activedescendant. */
const activeRowOf = (list: HTMLElement) => {
  const id = list.getAttribute("aria-activedescendant");
  return id ? document.getElementById(id) : null;
};

describe("bookshelf areas", () => {
  it("F6 goes to the selected collection, not the selected tag", () => {
    renderLeftPane(1);
    fireEvent.keyDown(document.body, { key: "F6" });
    expect(document.activeElement).toBe(collectionsList());
    expect(activeRowOf(collectionsList())).toHaveTextContent("Comics");
  });

  it("F6 goes to All Books when the selected collection is not listed", () => {
    renderLeftPane(99);
    fireEvent.keyDown(document.body, { key: "F6" });
    expect(document.activeElement).toBe(collectionsList());
    expect(activeRowOf(collectionsList())).toHaveTextContent("All Books");
  });

  it("Ctrl+F focuses the search box and selects its text", () => {
    mockSettingsCommands();
    const state = createBasePreloadedState();
    state.view.activeView = "bookshelf";
    state.collection.searchText = "abc";
    renderWithProviders(
      <BookshelfKeyboardProvider isActive>
        <BookshelfActionsContext.Provider value={createMockBookshelfActions()}>
          <BookshelfToolbar isAddBooksOpen={false} onAddBooksOpenChange={() => {}} />
        </BookshelfActionsContext.Provider>
      </BookshelfKeyboardProvider>,
      { preloadedState: state },
    );

    fireEvent.keyDown(document.body, { key: "f", ctrlKey: true });

    const search = screen.getByRole("searchbox", { name: "Search books" }) as HTMLInputElement;
    expect(document.activeElement).toBe(search);
    expect([search.selectionStart, search.selectionEnd]).toEqual([0, 3]);
  });
});

/** A fake grid area, so Esc has somewhere to go. */
function FakeGrid() {
  const { registerArea } = useBookshelfKeyboard();
  const ref = useRef<HTMLButtonElement>(null);
  useLayoutEffect(
    () => registerArea("grid", { root: () => ref.current, focus: () => ref.current?.focus() }),
    [registerArea],
  );
  return (
    <button ref={ref} type="button">
      grid
    </button>
  );
}

/** The left pane with a working New collection dialog, a fake grid, and two collections. */
function Shelf() {
  const [creating, setCreating] = useState(false);
  return (
    <>
      <MenuList onClickAddCollection={() => setCreating(true)} onClickAddBookTag={() => {}} />
      <CollectionDialog
        open={creating}
        onSave={async () => true}
        onClose={() => setCreating(false)}
      />
      <FakeGrid />
    </>
  );
}

const renderShelf = (adjust: (state: ReturnType<typeof leftPaneState>) => void = () => {}) => {
  const state = leftPaneState(1);
  state.view.enteredByKeyboard = true;
  state.collection.collections = [
    createMockCollection({ id: 1, name: "Comics" }),
    createMockCollection({ id: 3, name: "Manga" }),
  ];
  state.tag = { ...state.tag, selectedId: null };
  adjust(state);
  const utils = renderWithProviders(
    <BookshelfKeyboardProvider isActive>
      <Shelf />
    </BookshelfKeyboardProvider>,
    { preloadedState: state },
  );
  return { ...utils, user: userEvent.setup() };
};
const pressF6 = () => fireEvent.keyDown(document.activeElement ?? document.body, { key: "F6" });
/** F6 from outside lands on the grid; the next one on the selected collection. */
const enterLeftPane = () => {
  pressF6();
  pressF6();
  expect(document.activeElement).toBe(collectionsList());
};
const editItem = () => screen.getByRole("menuitem", { name: "Edit" });
const deleteItem = () => screen.getByRole("menuitem", { name: "Delete" });

describe("the left pane from the keyboard", () => {
  it("ArrowDown + Enter chooses the next collection; the focus stays in the list", () => {
    const { store } = renderShelf();
    enterLeftPane();
    fireEvent.keyDown(collectionsList(), { key: "ArrowDown" });
    fireEvent.keyDown(collectionsList(), { key: "Enter" });
    expect(store.getState().collection.selectedId).toBe(3);
    expect(document.activeElement).toBe(collectionsList());
    expect(activeRowOf(collectionsList())).toHaveTextContent("Manga");
  });

  it("Space on a tag toggles its filter", async () => {
    const { store, user } = renderShelf();
    act(() => tagsList()?.focus());
    await user.keyboard(" ");
    expect(store.getState().tag.selectedId).toBe(2);
    await user.keyboard(" ");
    expect(store.getState().tag.selectedId).toBeNull();
  });

  it("the menu key on a collection opens Delete at the row; none on All Books", () => {
    renderShelf();
    enterLeftPane(); // Comics
    fireEvent.keyDown(collectionsList(), { key: "ContextMenu" });
    expect(deleteItem()).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
  });

  it("no menu opens on All Books", () => {
    renderShelf();
    enterLeftPane();
    fireEvent.keyDown(collectionsList(), { key: "Home" });
    fireEvent.keyDown(collectionsList(), { key: "ContextMenu" });
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("Esc in that menu returns to the row; Cancel in the confirmation returns to the row", async () => {
    const { user } = renderShelf();
    enterLeftPane();
    const list = collectionsList();
    fireEvent.keyDown(list, { key: "ContextMenu" });
    await waitFor(() => expect(document.activeElement).not.toBe(list));
    await user.keyboard("{Escape}");
    await waitFor(() => expect(document.activeElement).toBe(list));
    expect(activeRowOf(list)).toHaveTextContent("Comics");

    fireEvent.keyDown(list, { key: "ContextMenu" });
    await user.click(deleteItem());
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(list));
    expect(activeRowOf(collectionsList())).toHaveTextContent("Comics");
  });

  it("a keyboard menu closed by a click outside it returns to the row", async () => {
    const { user } = renderShelf();
    enterLeftPane();
    const list = collectionsList();
    fireEvent.keyDown(list, { key: "ContextMenu" });
    await user.click(document.querySelector(".MuiBackdrop-root") as HTMLElement);
    await waitFor(() => expect(document.activeElement).toBe(list));
  });

  it("a tag's deletion dialog keeps its text while it closes", async () => {
    const { user } = renderShelf();
    act(() => tagsList()?.focus());
    fireEvent.keyDown(tagsList() as HTMLElement, { key: "ContextMenu" });
    await user.click(deleteItem());
    const title = i18n.t("bookshelf.tag.deletion.title");
    expect(screen.getByText(title)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByText(i18n.t("bookshelf.collection.deletion.title"))).toBeNull();
  });

  it("after a confirmed delete the focus is on the row now at its index", async () => {
    const { store, user } = renderShelf();
    enterLeftPane(); // Comics, index 1
    fireEvent.keyDown(collectionsList(), { key: "ContextMenu" });
    await user.click(deleteItem());
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));
    act(() => {
      store.dispatch(
        fetchCollections.fulfilled([createMockCollection({ id: 3, name: "Manga" })], "r1"),
      );
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(collectionsList()));
    expect(activeRowOf(collectionsList())).toHaveTextContent("Manga");
  });

  it("deleting the last tag focuses New tag, and the empty tags list is not a Tab stop", async () => {
    const { store, user } = renderShelf();
    act(() => tagsList()?.focus());
    fireEvent.keyDown(tagsList() as HTMLElement, { key: "ContextMenu" });
    await user.click(deleteItem());
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));
    act(() => {
      store.dispatch(fetchTags.fulfilled([], "r1"));
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(tagsList()).toBeNull();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "New tag" })),
    );
  });

  it("Tab order: return to reader, New collection, collections, New tag, tags", async () => {
    const { user } = renderShelf();
    act(() => screen.getByRole("button", { name: "Return to reader" }).focus());
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "New collection" }));
    await user.tab();
    expect(document.activeElement).toBe(collectionsList());
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "New tag" }));
    await user.tab();
    expect(document.activeElement).toBe(tagsList());
  });

  it("Esc in the left pane returns to the grid", () => {
    renderShelf();
    enterLeftPane();
    fireEvent.keyDown(collectionsList(), { key: "Escape" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "grid" }));
  });

  it.each([
    ["Esc", async (user: UserEvent) => user.keyboard("{Escape}")],
    [
      "Cancel",
      async (user: UserEvent) => user.click(screen.getByRole("button", { name: "Cancel" })),
    ],
    ["a save", async (user: UserEvent) => user.type(screen.getByRole("textbox"), "2{Enter}")],
  ])("Edit from the menu key focuses the name; %s returns to the row", async (_how, close) => {
    vi.mocked(api.updateCollection).mockResolvedValue(
      createMockCollection({ id: 3, name: "Manga2" }),
    );
    const { user } = renderShelf();
    enterLeftPane();
    fireEvent.keyDown(collectionsList(), { key: "ArrowDown" });
    fireEvent.keyDown(collectionsList(), { key: "ContextMenu" });
    await user.click(editItem());
    const field = screen.getByRole("textbox", { name: "Collection name" });
    await waitFor(() => expect(document.activeElement).toBe(field));

    await close(user);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(collectionsList()));
    expect(activeRowOf(collectionsList())).toHaveTextContent("Manga");
  });

  it("Edit on a tag from the menu key returns to the tag", async () => {
    const { user } = renderShelf();
    act(() => tagsList()?.focus());
    fireEvent.keyDown(tagsList() as HTMLElement, { key: "ContextMenu" });
    await user.click(editItem());
    expect(screen.getByRole("textbox", { name: "Tag name" })).toHaveValue("Favourite");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(tagsList()));
  });

  // The menu entry acts when Enter goes down, so a held key goes on in the name field.
  it("Enter held on Edit leaves the dialog open", async () => {
    const { user } = renderShelf();
    enterLeftPane();
    fireEvent.keyDown(collectionsList(), { key: "ContextMenu" });
    fireEvent.keyDown(editItem(), { key: "Enter" });
    const field = screen.getByRole("textbox", { name: "Collection name" });
    await waitFor(() => expect(document.activeElement).toBe(field));
    fireEvent.keyDown(field, { key: "Enter", repeat: true });
    await act(async () => {});
    // Closing would give the focus back to the list.
    expect(document.activeElement).toBe(field);

    await user.keyboard("{Enter}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  // The typed text must reach the field, not the list or the grid behind the dialog.
  it("a right-click Edit focuses the name and does not move the focus into the left pane", async () => {
    const { user } = renderShelf();
    act(() => screen.getByRole("button", { name: "grid" }).focus());
    fireEvent.contextMenu(screen.getByText("Manga"));
    await user.click(editItem());
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Collection name" }));
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(collectionsList().contains(document.activeElement)).toBe(false);
  });

  it("a right-click Delete does not move the focus into the left pane", async () => {
    const { user } = renderShelf();
    const grid = screen.getByRole("button", { name: "grid" });
    act(() => grid.focus());
    fireEvent.contextMenu(screen.getByText("Comics"));
    await user.click(deleteItem());
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(collectionsList().contains(document.activeElement)).toBe(false);
  });

  it("after the New collection dialog closes, its + button has the focus", async () => {
    const { user } = renderShelf();
    const add = screen.getByRole("button", { name: "New collection" });
    act(() => add.focus());
    await user.keyboard("{Enter}");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(add));
  });
});
