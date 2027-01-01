import { act, createEvent, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../../bindings/api";
import type { Bookmark } from "../../../../domain/entities";
import { createMockBookmark, createMockBookWithState } from "../../../../test/factories";
import { createReaderActionSpies, TestReader } from "../../../../test/readerInput";
import {
  createBasePreloadedState,
  mockSettingsCommands,
  renderWithProviders,
} from "../../../../test/utils";
import { fetchBookmarks, removeBookmark } from "../../bookmarkSlice";
import { ReaderInputProvider } from "../../input/ReaderInputContext";
import BookmarkViewer from "./BookmarkViewer";

vi.mock("../PagePicture", () => ({ default: () => <div data-testid="picture" /> }));

describe("BookmarkViewer", () => {
  const user = userEvent.setup();

  let loadedBookmarks: Bookmark[] = [];

  beforeEach(() => {
    vi.clearAllMocks();
    mockSettingsCommands();
    loadedBookmarks = [];
  });

  /** Builds a state with a book open, optionally as a novel, and its loaded bookmarks. */
  const stateWithOpenBook = (isNovel = false) => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.book = createMockBookWithState({ id: 42 });
    preloadedState.reader.isNovel = isNovel;
    preloadedState.bookmark = {
      bookId: 42,
      bookmarks: loadedBookmarks,
      status: "succeeded",
      pendingAdds: [],
      changeCount: 0,
    };
    return preloadedState;
  };

  /** The list `useBookmarkSync` would have loaded for the open book. */
  const givenBookmarks = (bookmarks: Bookmark[]) => {
    loadedBookmarks = bookmarks;
  };

  // Loading the list is useBookmarkSync's job, so the panel shows whatever is loaded
  it("does not fetch bookmarks itself", () => {
    renderWithProviders(<BookmarkViewer />, { preloadedState: stateWithOpenBook() });

    expect(api.getBookmarksByBookId).not.toHaveBeenCalled();
  });

  it("should show the empty state when the book has no bookmarks", async () => {
    givenBookmarks([]);
    renderWithProviders(<BookmarkViewer />, { preloadedState: stateWithOpenBook() });

    expect(await screen.findByText("No bookmarks.")).toBeInTheDocument();
  });

  it.each([
    ["with pictures of the pages in a comic", false, 2],
    ["without pictures in a novel", true, 0],
  ])("lists the bookmarks %s", (_label, isNovel, pictures) => {
    givenBookmarks([
      createMockBookmark({ id: 1, name: "Opening", pageIndex: 0 }),
      createMockBookmark({ id: 2, name: "The duel", pageIndex: 11 }),
    ]);

    renderWithProviders(<BookmarkViewer />, { preloadedState: stateWithOpenBook(isNovel) });

    expect(screen.getAllByRole("option")).toHaveLength(2);
    expect(screen.queryAllByTestId("picture")).toHaveLength(pictures);
  });

  it.each([
    ["the book opens", { isLoading: true, book: null }, "idle" as const],
    ["the last book is looked up", { isRestoringLastBook: true, book: null }, "idle" as const],
    ["the bookmarks are read", {}, "loading" as const],
    ["the bookmarks are about to be read", {}, "idle" as const],
  ])("shows that it is loading while %s", (_label, reader, status) => {
    const preloadedState = stateWithOpenBook();
    Object.assign(preloadedState.reader, reader);
    preloadedState.bookmark.status = status;
    renderWithProviders(<BookmarkViewer />, { preloadedState });

    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    expect(screen.queryByText("No bookmarks.")).not.toBeInTheDocument();
  });

  it("says that there are no bookmarks while no book is open", () => {
    const preloadedState = stateWithOpenBook();
    preloadedState.reader.book = null;
    preloadedState.bookmark.status = "idle";
    renderWithProviders(<BookmarkViewer />, { preloadedState });

    expect(screen.getByText("No bookmarks.")).toBeInTheDocument();
  });

  it("should list the bookmarks with their page numbers", async () => {
    givenBookmarks([
      createMockBookmark({ id: 1, name: "Opening", pageIndex: 0 }),
      createMockBookmark({ id: 2, name: "The duel", pageIndex: 11 }),
    ]);

    renderWithProviders(<BookmarkViewer />, { preloadedState: stateWithOpenBook() });

    expect(await screen.findByText("Opening")).toBeInTheDocument();
    expect(screen.getByText("The duel")).toBeInTheDocument();
    expect(screen.getByText("Page 1")).toBeInTheDocument();
    expect(screen.getByText("Page 12")).toBeInTheDocument();
  });

  it("should jump to the page index when a comic bookmark is clicked", async () => {
    givenBookmarks([createMockBookmark({ id: 1, name: "The duel", pageIndex: 11, cfi: null })]);

    const { store } = renderWithProviders(<BookmarkViewer />, {
      preloadedState: stateWithOpenBook(),
    });
    await user.click(await screen.findByText("The duel"));

    expect(store.getState().reader.index).toBe(11);
    expect(store.getState().reader.cfi).toBeNull();
  });

  it("should jump to the CFI when a novel bookmark is clicked", async () => {
    givenBookmarks([
      createMockBookmark({
        id: 1,
        name: "Chapter 2",
        pageIndex: 3,
        cfi: "epubcfi(/6/8!/4/2/1:0)",
      }),
    ]);

    const { store } = renderWithProviders(<BookmarkViewer />, {
      preloadedState: stateWithOpenBook(true),
    });
    await user.click(await screen.findByText("Chapter 2"));

    const reader = store.getState().reader;
    expect(reader.index).toBe(3);
    expect(reader.cfi).toBe("epubcfi(/6/8!/4/2/1:0)");
  });

  it("should remove a bookmark from the context menu", async () => {
    givenBookmarks([createMockBookmark({ id: 7, name: "The duel", pageIndex: 11 })]);

    renderWithProviders(<BookmarkViewer />, { preloadedState: stateWithOpenBook() });
    await user.pointer({ keys: "[MouseRight]", target: await screen.findByText("The duel") });
    await user.click(screen.getByRole("menuitem", { name: "Remove bookmark" }));

    await waitFor(() => {
      expect(api.deleteBookmark).toHaveBeenCalledWith(7);
    });
  });

  it("returns Space to the reader after a bookmark's right-click menu is closed", async () => {
    givenBookmarks([createMockBookmark({ id: 1, name: "The duel", pageIndex: 11, cfi: null })]);
    const actions = createReaderActionSpies();
    const { store } = renderWithProviders(
      <ReaderInputProvider>
        <TestReader actions={actions} />
        <BookmarkViewer />
      </ReaderInputProvider>,
      { preloadedState: stateWithOpenBook() },
    );

    await user.pointer({ keys: "[MouseRight]", target: await screen.findByText("The duel") });
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    await user.keyboard(" ");

    expect(actions.nextPage).toHaveBeenCalledTimes(1);
    expect(store.getState().reader.index).toBe(0);
  });

  it("does not focus a bookmark row on a right-button mousedown", async () => {
    givenBookmarks([createMockBookmark({ id: 1, name: "The duel" })]);
    renderWithProviders(<BookmarkViewer />, { preloadedState: stateWithOpenBook() });
    const row = await screen.findByRole("option", { name: /The duel/ });

    const right = createEvent.mouseDown(row, { button: 2, cancelable: true });
    fireEvent(row, right);
    const left = createEvent.mouseDown(row, { button: 0, cancelable: true });
    fireEvent(row, left);

    expect(right.defaultPrevented).toBe(true);
    expect(left.defaultPrevented).toBe(false);
  });

  describe("keyboard", () => {
    const threeBookmarks = () => [
      createMockBookmark({ id: 1, name: "Opening", pageIndex: 0 }),
      createMockBookmark({ id: 2, name: "The duel", pageIndex: 11 }),
      createMockBookmark({ id: 3, name: "Ending", pageIndex: 20 }),
    ];

    beforeEach(() => {
      // jsdom has no scrollIntoView.
      Element.prototype.scrollIntoView = vi.fn();
    });

    /** Renders the panel inside the side pane, next to a reader that records its page turns. */
    const renderInPane = (
      bookmark: Partial<ReturnType<typeof stateWithOpenBook>["bookmark"]> = {},
    ) => {
      const preloadedState = stateWithOpenBook();
      Object.assign(preloadedState.bookmark, bookmark);
      const actions = createReaderActionSpies();
      const view = renderWithProviders(
        <ReaderInputProvider>
          <TestReader actions={actions} />
          <div data-side-pane="">
            <BookmarkViewer />
          </div>
        </ReaderInputProvider>,
        { preloadedState },
      );
      return { ...view, actions };
    };

    // `hidden`, because an open menu or dialog hides the rest of the page from the accessibility tree.
    const activeOption = () => {
      const id = screen
        .getByRole("listbox", { name: "Bookmarks", hidden: true })
        .getAttribute("aria-activedescendant");
      return id === null ? null : document.getElementById(id);
    };

    it("lands on the first bookmark and jumps with Enter", async () => {
      givenBookmarks(threeBookmarks());
      const { store } = renderInPane();

      await user.keyboard("{F6}");
      expect(screen.getByRole("listbox")).toHaveFocus();
      expect(activeOption()).toBe(screen.getByRole("option", { name: /Opening/ }));

      await user.keyboard("{ArrowDown}{Enter}");
      expect(store.getState().reader.index).toBe(11);
      expect(screen.getByRole("listbox")).not.toHaveFocus();
    });

    it("lands on the first bookmark when they arrive after the pane was entered", async () => {
      const { store } = renderInPane({ status: "loading", bookmarks: [] });
      await user.keyboard("{F6}");

      act(() => {
        store.dispatch({
          type: fetchBookmarks.fulfilled.type,
          payload: threeBookmarks(),
          meta: { arg: 42 },
        });
      });

      expect(screen.getByRole("listbox")).toHaveFocus();
      expect(activeOption()).toBe(screen.getByRole("option", { name: /Opening/ }));
    });

    it("goes on in the next book's bookmarks when it opens while the list is in use", async () => {
      givenBookmarks(threeBookmarks());
      const { store } = renderInPane();
      await user.keyboard("{F6}{ArrowDown}");

      act(() => {
        store.dispatch({ type: fetchBookmarks.pending.type, meta: { arg: 43 } });
      });
      expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
      act(() => {
        store.dispatch({
          type: fetchBookmarks.fulfilled.type,
          payload: [createMockBookmark({ id: 9, bookId: 43, name: "Next" })],
          meta: { arg: 43 },
        });
      });

      expect(screen.getByRole("listbox")).toHaveFocus();
    });

    it("moves by a page of rows with PageDown", async () => {
      givenBookmarks([
        ...threeBookmarks(),
        createMockBookmark({ id: 4, name: "Epilogue", pageIndex: 30 }),
      ]);
      renderInPane();
      const listbox = screen.getByRole("listbox");
      // A novel's rows have one or two lines, so the first row does not tell how many fit.
      Object.defineProperty(screen.getByRole("option", { name: /Opening/ }), "offsetHeight", {
        value: 36,
      });
      Object.defineProperty(listbox.parentElement, "clientHeight", { value: 120 });
      Object.defineProperty(listbox.parentElement, "scrollHeight", { value: 36 + 3 * 60 });

      await user.keyboard("{F6}{PageDown}");

      expect(activeOption()).toBe(screen.getByRole("option", { name: /Ending/ }));
    });

    it("makes a clicked bookmark the active row", async () => {
      givenBookmarks(threeBookmarks());
      renderInPane();

      await user.click(screen.getByRole("option", { name: /The duel/ }));

      expect(activeOption()).toBe(screen.getByRole("option", { name: /The duel/ }));
    });

    it("keeps the page turning after a click on the panel's title", async () => {
      givenBookmarks(threeBookmarks());
      const { actions } = renderInPane();

      await user.click(screen.getByText("Bookmarks"));
      await user.keyboard("{ArrowDown}");

      expect(actions.nextPage).toHaveBeenCalledTimes(1);
    });

    it("keeps the page turning after a click on the 'no bookmarks' message", async () => {
      const { actions } = renderInPane();

      await user.click(screen.getByText("No bookmarks."));
      await user.keyboard("{ArrowDown}");

      expect(actions.nextPage).toHaveBeenCalledTimes(1);
    });

    it("keeps the page turning after a click below the last bookmark", async () => {
      givenBookmarks(threeBookmarks());
      const { actions } = renderInPane();

      // The scroll box around the list fills the panel below the rows.
      const scrollBox = screen.getByRole("listbox").parentElement;
      if (!scrollBox) throw new Error("no scroll box");
      await user.click(scrollBox);
      await user.keyboard("{ArrowDown}");

      expect(actions.nextPage).toHaveBeenCalledTimes(1);
    });

    it("focuses the panel when the last bookmark is removed while the list has focus", async () => {
      givenBookmarks(threeBookmarks());
      const { store, actions } = renderInPane();

      await user.keyboard("{F6}");
      act(() => {
        for (const id of [1, 2, 3]) {
          store.dispatch(removeBookmark.fulfilled(id, "request", id));
        }
      });

      const panel = document.activeElement;
      expect(panel).toHaveAttribute("tabindex", "-1");
      expect(panel).toContainElement(screen.getByText("No bookmarks."));
      await user.keyboard("{ArrowDown}");
      expect(actions.nextPage).not.toHaveBeenCalled();
    });

    /** Opens the second bookmark's rename dialog from the keyboard menu. */
    const openRenameFromKeyboard = async () => {
      await user.keyboard("{F6}{ArrowDown}{ContextMenu}");
      await user.keyboard("{ArrowDown}");
      expect(screen.getByRole("menuitem", { name: "Rename" })).toHaveFocus();
      await user.keyboard("{Enter}");
      await waitFor(() => expect(screen.getByLabelText("Name")).toHaveFocus());
    };

    it("returns to the list on the same bookmark after a rename confirmed with the keyboard", async () => {
      givenBookmarks(threeBookmarks());
      renderInPane();

      await openRenameFromKeyboard();
      await user.clear(screen.getByLabelText("Name"));
      await user.type(screen.getByLabelText("Name"), "Duel");
      await user.keyboard("{Tab}{Tab}");
      expect(screen.getByRole("button", { name: "OK" })).toHaveFocus();
      await user.keyboard("{Enter}");

      expect(api.renameBookmark).toHaveBeenCalledExactlyOnceWith(2, "Duel");
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(screen.getByRole("listbox")).toHaveFocus();
      expect(activeOption()).toHaveTextContent(/Duel|The duel/);
    });

    it("confirms a rename with Enter in the name field", async () => {
      givenBookmarks(threeBookmarks());
      renderInPane();

      await openRenameFromKeyboard();
      await user.clear(screen.getByLabelText("Name"));
      await user.type(screen.getByLabelText("Name"), "Duel{Enter}");

      expect(api.renameBookmark).toHaveBeenCalledExactlyOnceWith(2, "Duel");
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(screen.getByRole("listbox")).toHaveFocus();
    });

    it("ignores Enter in the name field while it is blank", async () => {
      givenBookmarks(threeBookmarks());
      renderInPane();

      await openRenameFromKeyboard();
      await user.clear(screen.getByLabelText("Name"));
      await user.type(screen.getByLabelText("Name"), "  {Enter}");

      expect(api.renameBookmark).not.toHaveBeenCalled();
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    });

    it("ignores Enter in the name field while an IME is composing", async () => {
      givenBookmarks(threeBookmarks());
      renderInPane();

      await openRenameFromKeyboard();
      const input = screen.getByLabelText("Name");
      fireEvent.keyDown(input, { key: "Enter", isComposing: true });

      expect(api.renameBookmark).not.toHaveBeenCalled();
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    });

    it("keeps the rename dialog open when Escape ends an IME composition (isComposing)", async () => {
      givenBookmarks(threeBookmarks());
      renderInPane();

      await openRenameFromKeyboard();
      const input = screen.getByLabelText("Name");
      fireEvent.keyDown(input, { key: "Escape", isComposing: true });

      // Wait past MUI Dialog's exit transition so a closed dialog would have unmounted.
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 250));
      });
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    });

    it("keeps the rename dialog open when WebKit sends Escape with keyCode 229", async () => {
      givenBookmarks(threeBookmarks());
      renderInPane();

      await openRenameFromKeyboard();
      const input = screen.getByLabelText("Name");
      fireEvent.keyDown(input, { key: "Escape", keyCode: 229 });

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 250));
      });
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    });

    it("returns to the list after the rename dialog is cancelled with Escape", async () => {
      givenBookmarks(threeBookmarks());
      renderInPane();

      await openRenameFromKeyboard();
      await user.keyboard("{Escape}");

      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(screen.getByRole("listbox")).toHaveFocus();
      expect(activeOption()).toBe(screen.getByRole("option", { name: /The duel/ }));
    });

    it("leaves focus out of the pane when the rename dialog is cancelled with the mouse", async () => {
      givenBookmarks(threeBookmarks());
      const { actions } = renderInPane();

      await openRenameFromKeyboard();
      await user.click(screen.getByRole("button", { name: "Cancel" }));

      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(screen.getByRole("listbox")).not.toHaveFocus();
      await user.keyboard("{ArrowDown}");
      expect(actions.nextPage).toHaveBeenCalledTimes(1);
    });

    it("returns to the list after Remove chosen with the keyboard", async () => {
      givenBookmarks(threeBookmarks());
      const { store } = renderInPane();

      await user.keyboard("{F6}{ArrowDown}{ContextMenu}");
      await user.keyboard("{ArrowDown}{ArrowDown}");
      expect(screen.getByRole("menuitem", { name: "Remove bookmark" })).toHaveFocus();
      await user.keyboard("{Enter}");
      await waitFor(() => expect(screen.getByRole("listbox")).toHaveFocus());

      act(() => {
        store.dispatch(removeBookmark.fulfilled(2, "request", 2));
      });
      expect(activeOption()).toBe(screen.getByRole("option", { name: /Ending/ }));
    });

    it("jumps and returns to the reader after Jump chosen with the keyboard", async () => {
      givenBookmarks(threeBookmarks());
      const { store } = renderInPane();

      await user.keyboard("{F6}{ArrowDown}{ContextMenu}");
      expect(screen.getByRole("menuitem", { name: "Jump" })).toHaveFocus();
      await user.keyboard("{Enter}");

      expect(store.getState().reader.index).toBe(11);
      await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
      expect(screen.getByRole("listbox")).not.toHaveFocus();
    });

    it("focuses the panel after the last bookmark is removed from the keyboard menu", async () => {
      givenBookmarks(threeBookmarks().slice(0, 1));
      const { store, actions } = renderInPane();

      await user.keyboard("{F6}{ContextMenu}");
      await user.keyboard("{ArrowDown}{ArrowDown}{Enter}");
      await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
      act(() => {
        store.dispatch(removeBookmark.fulfilled(1, "request", 1));
      });

      await waitFor(() => expect(document.activeElement).toHaveAttribute("tabindex", "-1"));
      expect(document.activeElement).toContainElement(screen.getByText("No bookmarks."));
      await user.keyboard("{ArrowDown}");
      expect(actions.nextPage).not.toHaveBeenCalled();
    });

    it("leaves focus out of the pane after Remove clicked in a keyboard-opened menu", async () => {
      givenBookmarks(threeBookmarks());
      const { actions } = renderInPane();

      await user.keyboard("{F6}{ArrowDown}{ContextMenu}");
      await user.click(screen.getByRole("menuitem", { name: "Remove bookmark" }));
      await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
      expect(screen.getByRole("listbox")).not.toHaveFocus();

      await user.keyboard("{ArrowDown}");
      expect(actions.nextPage).toHaveBeenCalledTimes(1);
    });
  });

  it("should rename a bookmark from the context menu", async () => {
    givenBookmarks([createMockBookmark({ id: 7, name: "Opening", pageIndex: 11 })]);

    renderWithProviders(<BookmarkViewer />, { preloadedState: stateWithOpenBook() });
    await user.pointer({ keys: "[MouseRight]", target: await screen.findByText("Opening") });
    await user.click(screen.getByRole("menuitem", { name: "Rename" }));

    const input = screen.getByLabelText("Name");
    await user.clear(input);
    await user.type(input, "The duel");
    await user.click(screen.getByRole("button", { name: "OK" }));

    await waitFor(() => {
      expect(api.renameBookmark).toHaveBeenCalledWith(7, "The duel");
    });
  });

  it("should not rename when the dialog is cancelled", async () => {
    givenBookmarks([createMockBookmark({ id: 7, name: "Opening", pageIndex: 11 })]);

    renderWithProviders(<BookmarkViewer />, { preloadedState: stateWithOpenBook() });
    await user.pointer({ keys: "[MouseRight]", target: await screen.findByText("Opening") });
    await user.click(screen.getByRole("menuitem", { name: "Rename" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(api.renameBookmark).not.toHaveBeenCalled();
  });
});
