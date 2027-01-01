import { debug, error } from "@tauri-apps/plugin-log";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../../bindings/api";
import { useElementSize } from "../../../../hooks/useElementSize";
import { useAppSelector } from "../../../../store/store";
import { createMockBookWithState } from "../../../../test/factories";
import { mockScrollToRow } from "../../../../test/mocks/components";
import { createReaderActionSpies, TestReader } from "../../../../test/readerInput";
import { createBasePreloadedState, renderWithProviders } from "../../../../test/utils";
import { fetchRecentlyReadBooks } from "../../../History/slice";
import { setActiveView } from "../../../MainView/slice";
import { useHistoryIndex } from "../../hooks/useHistoryIndex";
import { ReaderInputProvider } from "../../input/ReaderInputContext";
import * as ReadReducer from "../../slice";
import HistoryViewer from "./HistoryViewer";

// Mock hooks
vi.mock("../../../History/hooks/useHistoryEntriesUpdater", () => ({
  useHistoryEntriesUpdater: vi.fn(),
}));
vi.mock("../../hooks/useHistoryIndex", () => ({
  useHistoryIndex: vi.fn(),
}));
const { useHistoryIndex: actualUseHistoryIndex } = await vi.importActual<
  typeof import("../../hooks/useHistoryIndex")
>("../../hooks/useHistoryIndex");

// jsdom has no layout.
vi.mock("../../../../hooks/useElementSize");

// Mock SidePanelHeader
vi.mock("../../../SidePane/components/SidePanelHeader", () => ({
  default: ({ title, actions }: { title: string; actions?: React.ReactNode }) => (
    <div data-testid="side-panel-header">
      {title}
      {actions}
    </div>
  ),
}));

// Mock actions
vi.mock("../../slice", async () => {
  const actual = await vi.importActual("../../slice");
  return {
    ...actual,
    openBook: vi.fn((payload: unknown) => ({ type: "reader/openBook", payload })),
  };
});

const books = (count: number) =>
  Array.from({ length: count }, (_, i) =>
    createMockBookWithState({
      id: i + 1,
      filePath: `/b/${i + 1}.zip`,
      displayName: `Book ${i + 1}`,
    }),
  );

/** Calls `onEffect` from a passive effect whenever the open book changes. */
function HistoryEffectProbe({ onEffect }: { onEffect: () => void }) {
  const openPath = useAppSelector((state) => state.reader.history[state.reader.historyIndex]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once per open book.
  useEffect(() => {
    onEffect();
  }, [openPath, onEffect]);
  return null;
}

describe("HistoryViewer", () => {
  const user = userEvent.setup();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useHistoryIndex).mockReturnValue(-1);
    vi.mocked(useElementSize).mockReturnValue({ width: 300, height: 360 });
  });

  /** History of 50 books, with `openPath` open; selects it through the real `useHistoryIndex`. */
  const withOpenBook = (openPath: string | null, count = 50) => {
    vi.mocked(useHistoryIndex).mockImplementation(actualUseHistoryIndex);
    const preloadedState = createBasePreloadedState();
    preloadedState.history.recentlyReadBooks = books(count);
    if (openPath !== null) {
      preloadedState.reader.history = [openPath];
      preloadedState.reader.historyIndex = 0;
    }
    return preloadedState;
  };

  it("measures the list's box by its height only, even while there is no history", () => {
    renderWithProviders(<HistoryViewer />, { preloadedState: createBasePreloadedState() });

    const [ref, , , requires] = vi.mocked(useElementSize).mock.calls[0];
    expect(ref.current).toBeInstanceOf(HTMLElement);
    expect(requires).toBe("height");
  });

  it.each([
    ["centred when it is below the first screen", "/b/41.zip", "2493"],
    ["at the top when it is on the first screen", "/b/4.zip", "0"],
    ["at the top when no book is open", null, "0"],
  ])("starts the list at the open book, %s", (_label, openPath, offset) => {
    renderWithProviders(<HistoryViewer />, { preloadedState: withOpenBook(openPath) });

    const list = screen.getByRole("listbox");
    expect(list).toHaveAttribute("data-default-height", "360");
    expect(list).toHaveAttribute("data-default-scroll-offset", offset);
  });

  it("starts the list at the open book once the history arrives", () => {
    const { store } = renderWithProviders(<HistoryViewer />, {
      preloadedState: withOpenBook("/b/41.zip", 0),
    });

    act(() => {
      store.dispatch(fetchRecentlyReadBooks.fulfilled(books(50), "r1"));
    });

    expect(screen.getByRole("listbox")).toHaveAttribute("data-default-scroll-offset", "2493");
  });

  it("gives each row room for a cover", () => {
    renderWithProviders(<HistoryViewer />, { preloadedState: withOpenBook(null, 3) });
    expect(screen.getByRole("listbox")).toHaveAttribute("data-row-height", "66");
  });

  it("follows the day when it renders again", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date(2026, 11, 28, 23, 59));
      const preloadedState = withOpenBook(null, 0);
      const lastOpenedAt = new Date(2026, 11, 28, 21, 5).toISOString();
      preloadedState.history.recentlyReadBooks = [createMockBookWithState({ lastOpenedAt })];
      const { rerender } = renderWithProviders(<HistoryViewer />, { preloadedState });
      expect(screen.getByText(/^9:05\sPM$/)).toBeInTheDocument();

      vi.setSystemTime(new Date(2026, 11, 29, 0, 1));
      rerender(<HistoryViewer />);
      expect(screen.getByText("Yesterday")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("waits for the list's height before mounting the list", () => {
    vi.mocked(useElementSize).mockReturnValue({ width: 0, height: 0 });
    const { rerender } = renderWithProviders(<HistoryViewer />, {
      preloadedState: withOpenBook(null, 3),
    });
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();

    vi.mocked(useElementSize).mockReturnValue({ width: 300, height: 360 });
    rerender(<HistoryViewer />);

    expect(screen.getByRole("listbox")).toHaveAttribute("data-default-height", "360");
  });

  it("mounts the list in a pane whose width is 0", () => {
    vi.mocked(useElementSize).mockReturnValue({ width: 0, height: 360 });

    renderWithProviders(<HistoryViewer />, { preloadedState: withOpenBook(null, 3) });

    expect(screen.getByRole("listbox")).toHaveAttribute("data-default-height", "360");
  });

  it("scrolls to a newly opened book in the commit's layout phase", () => {
    // Rendered before the panel: its passive effect runs after every layout effect of the
    // commit, but before the panel's own passive effects.
    const callsAtPassive: number[] = [];
    const recordCalls = () => {
      callsAtPassive.push(mockScrollToRow.mock.calls.length);
    };
    const { store } = renderWithProviders(
      <>
        <HistoryEffectProbe onEffect={recordCalls} />
        <HistoryViewer />
      </>,
      { preloadedState: withOpenBook("/b/4.zip") },
    );
    mockScrollToRow.mockClear();
    callsAtPassive.length = 0;

    act(() => {
      store.dispatch(ReadReducer.bookPathOpened({ path: "/b/31.zip", origin: null }));
    });

    expect(callsAtPassive).toEqual([1]);
    expect(mockScrollToRow).toHaveBeenCalledWith({
      align: "smart",
      behavior: "instant",
      index: 30,
    });
    expect(debug).not.toHaveBeenCalled();
  });

  it("follows the open book through a search without a timer", () => {
    renderWithProviders(<HistoryViewer />, { preloadedState: withOpenBook("/b/41.zip") });
    const search = screen.getByRole("searchbox");
    mockScrollToRow.mockClear();

    fireEvent.change(search, { target: { value: "41" } });
    expect(mockScrollToRow).toHaveBeenLastCalledWith({
      align: "smart",
      behavior: "instant",
      index: 0,
    });

    fireEvent.change(search, { target: { value: "Book 1" } });
    mockScrollToRow.mockClear();
    fireEvent.change(search, { target: { value: "" } });
    expect(mockScrollToRow).toHaveBeenLastCalledWith({
      align: "smart",
      behavior: "instant",
      index: 40,
    });
  });

  it("measures the list's box afresh when the reader is shown again", () => {
    // Like the real hook: nothing is measured while disabled.
    vi.mocked(useElementSize).mockImplementation((_ref, _debounce, enabled) =>
      enabled ? { width: 300, height: 360 } : { width: 0, height: 0 },
    );
    const { store } = renderWithProviders(<HistoryViewer />, {
      preloadedState: withOpenBook("/b/4.zip"),
      view: "reader",
    });

    act(() => {
      store.dispatch(setActiveView("bookshelf"));
    });
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();

    act(() => {
      store.dispatch(ReadReducer.bookPathOpened({ path: "/b/41.zip", origin: null }));
      store.dispatch(setActiveView("reader"));
    });
    expect(screen.getByRole("listbox")).toHaveAttribute("data-default-scroll-offset", "2493");
  });

  it("should render SidePanelHeader and Search input", () => {
    renderWithProviders(<HistoryViewer />, { preloadedState: createBasePreloadedState() });
    expect(screen.getByTestId("side-panel-header")).toBeInTheDocument();
    expect(screen.getByRole("searchbox", { name: "Search history" })).toHaveAttribute(
      "placeholder",
      "Search by title…",
    );
  });

  it("should show 'no history' message when recentlyReadBooks is empty", () => {
    renderWithProviders(<HistoryViewer />, { preloadedState: createBasePreloadedState() });
    expect(screen.getByText("No history.")).toBeInTheDocument();
  });

  it("should render list items when history entries are present", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.history.recentlyReadBooks = [
      createMockBookWithState({ id: 1, filePath: "/path/1", displayName: "Book 1" }),
      createMockBookWithState({ id: 2, filePath: "/path/2", displayName: "Book 2" }),
    ];

    renderWithProviders(<HistoryViewer />, { preloadedState });
    expect(screen.getByText("Book 1")).toBeInTheDocument();
    expect(screen.getByText("Book 2")).toBeInTheDocument();
  });

  it("should dispatch openBook when an item is clicked", async () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.history.recentlyReadBooks = [
      createMockBookWithState({ id: 1, filePath: "/path/1", displayName: "Book 1" }),
    ];

    renderWithProviders(<HistoryViewer />, { preloadedState });

    const rowButton = screen.getByRole("option", { name: /Book 1/i });
    await user.click(rowButton);

    expect(ReadReducer.openBook).toHaveBeenCalledWith({
      path: "/path/1",
      origin: { kind: "history" },
      fromHistoryList: true,
    });
  });

  it("returns Space to the reader after a row's right-click menu is closed", async () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.history.recentlyReadBooks = [
      createMockBookWithState({ id: 1, filePath: "/path/1", displayName: "Book 1" }),
    ];
    const actions = createReaderActionSpies();
    renderWithProviders(
      <ReaderInputProvider>
        <TestReader actions={actions} />
        <HistoryViewer />
      </ReaderInputProvider>,
      { preloadedState },
    );

    await user.pointer({ keys: "[MouseRight]", target: screen.getByText("Book 1") });
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    await user.keyboard(" ");

    expect(actions.nextPage).toHaveBeenCalledTimes(1);
    expect(ReadReducer.openBook).not.toHaveBeenCalled();
  });

  it("should filter results based on search input", async () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.history.recentlyReadBooks = [
      createMockBookWithState({ id: 1, filePath: "/path/1", displayName: "Apple" }),
      createMockBookWithState({ id: 2, filePath: "/path/2", displayName: "Banana" }),
    ];

    renderWithProviders(<HistoryViewer />, { preloadedState });

    const searchInput = screen.getByRole("searchbox");
    await user.type(searchInput, "Apple");

    expect(screen.getByText("Apple")).toBeInTheDocument();
    expect(screen.queryByText("Banana")).not.toBeInTheDocument();
  });

  it("should show 'no search results' when search does not match any entry", async () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.history.recentlyReadBooks = [
      createMockBookWithState({ id: 1, filePath: "/path/1", displayName: "Apple" }),
    ];

    renderWithProviders(<HistoryViewer />, { preloadedState });

    const searchInput = screen.getByRole("searchbox");
    await user.type(searchInput, "Banana");

    expect(screen.getByText(/No results for "Banana"/i)).toBeInTheDocument();
  });

  it("should scroll to row when selectedIndex is set", async () => {
    vi.mocked(useHistoryIndex).mockReturnValue(1);

    const preloadedState = createBasePreloadedState();
    preloadedState.history.recentlyReadBooks = [
      createMockBookWithState({ filePath: "/path/1", displayName: "B1" }),
      createMockBookWithState({ filePath: "/path/2", displayName: "B2" }),
    ];
    preloadedState.reader.history = ["/path/2"];
    preloadedState.reader.historyIndex = 0;

    renderWithProviders(<HistoryViewer />, { preloadedState });

    expect(mockScrollToRow).toHaveBeenCalledWith({
      align: "smart",
      behavior: "instant",
      index: 1,
    });
  });

  it("should log error if scrollToRow fails", async () => {
    vi.mocked(useHistoryIndex).mockReturnValue(0);

    const preloadedState = createBasePreloadedState();
    preloadedState.history.recentlyReadBooks = [createMockBookWithState({ filePath: "/path/2" })];
    preloadedState.reader.history = ["/path/2"];
    preloadedState.reader.historyIndex = 0;

    mockScrollToRow.mockImplementationOnce(() => {
      throw new Error("Scroll error");
    });

    renderWithProviders(<HistoryViewer />, { preloadedState });

    expect(error).toHaveBeenCalledWith(expect.stringContaining("Failed to scroll to row 0"));
  });

  it("closes a row's context menu when a different book with the same name takes its place", async () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.history.recentlyReadBooks = [
      createMockBookWithState({ id: 1, filePath: "/a/Vol 1.cbz", displayName: "Vol 1.cbz" }),
    ];

    const { store } = renderWithProviders(<HistoryViewer />, { preloadedState });
    await user.pointer({ keys: "[MouseRight]", target: screen.getByText("Vol 1.cbz") });
    expect(screen.getByText("Remove history")).toBeInTheDocument();

    act(() => {
      store.dispatch(
        fetchRecentlyReadBooks.fulfilled(
          [createMockBookWithState({ id: 2, filePath: "/b/Vol 1.cbz", displayName: "Vol 1.cbz" })],
          "r1",
        ),
      );
    });

    expect(screen.queryByText("Remove history")).not.toBeInTheDocument();
  });

  describe("keyboard", () => {
    const threeBooks = () => [
      createMockBookWithState({ id: 1, filePath: "/path/1", displayName: "Book 1" }),
      createMockBookWithState({ id: 2, filePath: "/path/2", displayName: "Book 2" }),
      createMockBookWithState({ id: 3, filePath: "/path/3", displayName: "Book 3" }),
    ];

    const withBooks = (books = threeBooks()) => {
      const preloadedState = createBasePreloadedState();
      preloadedState.history.recentlyReadBooks = books;
      return preloadedState;
    };

    /** Renders the panel inside the side pane, next to a reader that records its page turns. */
    const renderInPane = (preloadedState = withBooks()) => {
      const actions = createReaderActionSpies();
      const view = renderWithProviders(
        <ReaderInputProvider>
          <TestReader actions={actions} testId="reader" />
          <div data-side-pane="">
            <HistoryViewer />
          </div>
        </ReaderInputProvider>,
        { preloadedState },
      );
      return { ...view, actions };
    };

    // `hidden`, because an open menu hides the rest of the page from the accessibility tree.
    const activeOption = () => {
      const id = screen
        .getByRole("listbox", { name: "History", hidden: true })
        .getAttribute("aria-activedescendant");
      return id === null ? null : document.getElementById(id);
    };

    /** Replaces the history, as the readingHistoryChanged refetch does. */
    const refetch = (
      store: ReturnType<typeof renderInPane>["store"],
      books: ReturnType<typeof threeBooks>,
    ) => {
      act(() => {
        store.dispatch(fetchRecentlyReadBooks.fulfilled(books, "refetch"));
      });
    };

    it("lands on the open book and opens the active entry with Enter", async () => {
      vi.mocked(useHistoryIndex).mockReturnValue(1);
      const { actions } = renderInPane();

      await user.keyboard("{F6}");
      expect(screen.getByRole("listbox")).toHaveFocus();
      expect(activeOption()).toBe(screen.getByRole("option", { name: /^Book 2,/ }));

      await user.keyboard("{ArrowDown}");
      expect(activeOption()).toBe(screen.getByRole("option", { name: /^Book 3,/ }));
      expect(actions.nextPage).not.toHaveBeenCalled();

      await user.keyboard("{Enter}");
      expect(ReadReducer.openBook).toHaveBeenCalledWith({
        path: "/path/3",
        origin: { kind: "history" },
        fromHistoryList: true,
      });
      expect(screen.getByRole("listbox")).not.toHaveFocus();

      await user.keyboard("{ArrowDown}");
      expect(actions.nextPage).toHaveBeenCalledTimes(1);
    });

    it("moves by the rows that fit with Page Down", async () => {
      renderInPane(withBooks(books(20)));
      await user.keyboard("{F6}");
      // jsdom measures nothing, which would hide a wrong row height.
      Object.defineProperty(screen.getByRole("listbox"), "clientHeight", { value: 330 });

      await user.keyboard("{PageDown}");
      expect(activeOption()).toBe(screen.getByRole("option", { name: /^Book 6,/ }));
    });

    it("clears the search on the first Escape and returns to the reader on the second", async () => {
      const { actions } = renderInPane();
      const searchbox = screen.getByRole("searchbox");

      await user.type(searchbox, "abc");
      await user.keyboard("{Escape}");
      expect(searchbox).toHaveValue("");
      expect(searchbox).toHaveFocus();

      await user.keyboard("{Escape}");
      expect(document.activeElement).toBe(document.body);

      await user.keyboard("{ArrowDown}");
      expect(actions.nextPage).toHaveBeenCalledTimes(1);
    });

    it("Ctrl+Escape is not taken by the box", async () => {
      renderInPane();
      const searchbox = screen.getByRole("searchbox");

      await user.type(searchbox, "abc");
      expect(fireEvent.keyDown(searchbox, { key: "Escape", ctrlKey: true })).toBe(true);

      expect(searchbox).toHaveValue("abc");
    });

    it("keeps the search when Escape ends an IME composition", async () => {
      renderInPane();
      const searchbox = screen.getByRole("searchbox");

      await user.type(searchbox, "abc");
      // WebKitGTK fires it after compositionend, with isComposing false.
      fireEvent.keyDown(searchbox, { key: "Escape", keyCode: 229 });

      expect(searchbox).toHaveValue("abc");
      expect(searchbox).toHaveFocus();
    });

    it("lands in the search field when the search hides every entry", async () => {
      renderInPane();

      await user.type(screen.getByRole("searchbox"), "zzz");
      await user.click(screen.getByTestId("reader"));
      await user.keyboard("{F6}");

      expect(screen.getByRole("searchbox")).toHaveFocus();
    });

    it("keeps focus in the search field when it is clicked while the list has focus", async () => {
      renderInPane();

      await user.keyboard("{F6}");
      await user.click(screen.getByRole("searchbox"));

      expect(screen.getByRole("searchbox")).toHaveFocus();
    });

    it("moves to the next entry when the active one is removed", async () => {
      const [first, , third] = threeBooks();
      const { store } = renderInPane();

      await user.keyboard("{F6}{ArrowDown}");
      expect(activeOption()).toBe(screen.getByRole("option", { name: /^Book 2,/ }));
      refetch(store, [first, third]);

      expect(screen.getByRole("listbox")).toHaveFocus();
      expect(activeOption()).toBe(screen.getByRole("option", { name: /^Book 3,/ }));
    });

    it("focuses the panel when the last entry is removed", async () => {
      const { store, actions } = renderInPane(withBooks(threeBooks().slice(0, 1)));

      await user.keyboard("{F6}");
      refetch(store, []);

      const panel = document.activeElement;
      expect(panel).toHaveAttribute("tabindex", "-1");
      expect(panel).toContainElement(screen.getByText("No history."));
      await user.keyboard("{ArrowDown}");
      expect(actions.nextPage).not.toHaveBeenCalled();
    });

    it("focuses the search field when the last matching entry is removed", async () => {
      const [first, , third] = threeBooks();
      const { store } = renderInPane();

      await user.type(screen.getByRole("searchbox"), "Book 2");
      await user.click(screen.getByTestId("reader"));
      await user.keyboard("{F6}");
      expect(screen.getByRole("listbox")).toHaveFocus();
      refetch(store, [first, third]);

      expect(screen.getByRole("searchbox")).toHaveFocus();
    });

    it("does not turn the page after Clear all confirmed with the keyboard", async () => {
      const { store, actions } = renderInPane();
      const clearAll = screen.getByRole("button", { name: "Clear all history" });

      for (let i = 0; i < 10 && document.activeElement !== clearAll; i++) {
        await user.tab();
      }
      expect(clearAll).toHaveFocus();
      await user.keyboard("{Enter}");
      const dialog = screen.getByRole("dialog", { name: "Clear all reading history?" });
      await user.tab();
      expect(within(dialog).getByRole("button", { name: "Clear all" })).toHaveFocus();
      await user.keyboard("{Enter}");
      await waitFor(() => expect(api.clearAllReadingHistory).toHaveBeenCalledTimes(1));
      refetch(store, []);
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      // A browser drops focus from a button that becomes disabled; jsdom keeps it there.
      const focused = document.activeElement;
      if (focused instanceof HTMLButtonElement && focused.disabled) {
        act(() => focused.blur());
      }

      await user.keyboard("{ArrowDown}");
      expect(actions.nextPage).not.toHaveBeenCalled();
    });

    it("leaves the keys to the reader after Clear all is cancelled with the mouse", async () => {
      const { actions } = renderInPane();

      await user.click(screen.getByRole("button", { name: "Clear all history" }));
      await user.click(screen.getByRole("button", { name: "Cancel" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      await user.keyboard("{ArrowDown}");

      expect(actions.nextPage).toHaveBeenCalledTimes(1);
    });

    it("makes a clicked entry the active row", async () => {
      renderInPane();

      await user.click(screen.getByRole("option", { name: /^Book 3,/ }));

      expect(activeOption()).toBe(screen.getByRole("option", { name: /^Book 3,/ }));
    });

    it("keeps the active entry, not the open book, in view while the list has focus", async () => {
      vi.mocked(useHistoryIndex).mockReturnValue(0);
      renderInPane();

      await user.keyboard("{F6}{ArrowDown}");

      expect(mockScrollToRow).toHaveBeenLastCalledWith({
        align: "smart",
        behavior: "instant",
        index: 1,
      });
    });

    it("scrolls to the open book when the pane is entered before the panel mounts", async () => {
      vi.mocked(useHistoryIndex).mockReturnValue(40);
      const preloadedState = withBooks(
        Array.from({ length: 50 }, (_, i) =>
          createMockBookWithState({ id: i + 1, filePath: `/path/${i + 1}` }),
        ),
      );
      const actions = createReaderActionSpies();
      const ui = (showPanel: boolean) => (
        <ReaderInputProvider>
          <TestReader actions={actions} />
          <div data-side-pane="">{showPanel && <HistoryViewer />}</div>
        </ReaderInputProvider>
      );
      // As with Ctrl+Tab, the request waits for the panel to mount.
      const { rerender } = renderWithProviders(ui(false), { preloadedState });
      await user.keyboard("{F6}");
      rerender(ui(true));

      expect(screen.getByRole("listbox")).toHaveFocus();
      expect(mockScrollToRow).toHaveBeenCalledWith({
        align: "smart",
        behavior: "instant",
        index: 40,
      });
    });

    it("focuses the list once it mounts when the pane is entered before its height is known", async () => {
      vi.mocked(useElementSize).mockReturnValue({ width: 0, height: 0 });
      const actions = createReaderActionSpies();
      const ui = () => (
        <ReaderInputProvider>
          <TestReader actions={actions} />
          <div data-side-pane="">
            <HistoryViewer />
          </div>
        </ReaderInputProvider>
      );
      const { rerender } = renderWithProviders(ui(), { preloadedState: withBooks() });
      await user.keyboard("{F6}");
      expect(screen.queryByRole("listbox")).not.toBeInTheDocument();

      vi.mocked(useElementSize).mockReturnValue({ width: 300, height: 360 });
      rerender(ui());

      expect(screen.getByRole("listbox")).toHaveFocus();
    });

    it("logs a failed keyboard scroll", async () => {
      renderInPane();
      mockScrollToRow.mockImplementationOnce(() => {
        throw new Error("Scroll failed");
      });

      await user.keyboard("{F6}");

      expect(error).toHaveBeenCalledWith(expect.stringContaining("Failed to scroll to row 0"));
    });

    it("opens the active entry's menu with the context-menu key and returns to the list on Escape", async () => {
      const { actions } = renderInPane();

      await user.keyboard("{F6}{ArrowDown}{ContextMenu}");
      expect(screen.getByRole("menu")).toBeInTheDocument();
      expect(activeOption()).toBe(screen.getByRole("option", { name: /^Book 2,/, hidden: true }));

      // WebView2 sends the menu key's contextmenu on key-up, to the newly focused menu.
      fireEvent.contextMenu(screen.getByRole("menu"), { button: 0 });
      expect(screen.getByRole("menu")).toBeInTheDocument();

      // The menu's focus trap holds focus only once focus has moved inside it.
      await user.keyboard("{ArrowDown}");
      await user.keyboard("{Escape}");
      await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
      expect(screen.getByRole("listbox")).toHaveFocus();
      expect(activeOption()).toBe(screen.getByRole("option", { name: /^Book 2,/ }));

      await user.keyboard("{ArrowDown}");
      expect(activeOption()).toBe(screen.getByRole("option", { name: /^Book 3,/ }));
      expect(actions.nextPage).not.toHaveBeenCalled();
    });

    it("returns to the list when the keyboard menu is closed with Tab", async () => {
      const { actions } = renderInPane();

      await user.keyboard("{F6}{ArrowDown}{ContextMenu}");
      // The menu's focus trap holds focus only once focus has moved inside it.
      await user.keyboard("{ArrowDown}");
      await user.keyboard("{Tab}");
      await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
      expect(screen.getByRole("listbox")).toHaveFocus();
      expect(activeOption()).toBe(screen.getByRole("option", { name: /^Book 2,/ }));

      await user.keyboard("{ArrowDown}");
      expect(activeOption()).toBe(screen.getByRole("option", { name: /^Book 3,/ }));
      expect(actions.nextPage).not.toHaveBeenCalled();
    });

    it("opens the menu with Shift+F10", async () => {
      renderInPane();

      await user.keyboard("{F6}{Shift>}{F10}{/Shift}");

      expect(screen.getByRole("menu")).toBeInTheDocument();
    });

    it("returns to the list after Remove chosen with the keyboard, then follows the removal", async () => {
      const [first, , third] = threeBooks();
      const { store, actions } = renderInPane();

      await user.keyboard("{F6}{ArrowDown}{ContextMenu}");
      await user.keyboard("{ArrowDown}");
      expect(screen.getByRole("menuitem", { name: "Remove history" })).toHaveFocus();
      await user.keyboard("{Enter}");
      await waitFor(() => expect(screen.getByRole("listbox")).toHaveFocus());

      refetch(store, [first, third]);
      expect(activeOption()).toBe(screen.getByRole("option", { name: /^Book 3,/ }));

      await user.keyboard("{ArrowDown}");
      expect(actions.nextPage).not.toHaveBeenCalled();
    });

    it("focuses the panel after the last entry is removed from the keyboard menu", async () => {
      const { store, actions } = renderInPane(withBooks(threeBooks().slice(0, 1)));

      await user.keyboard("{F6}{ContextMenu}");
      await user.keyboard("{ArrowDown}{Enter}");
      await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
      refetch(store, []);

      await waitFor(() => expect(document.activeElement).toHaveAttribute("tabindex", "-1"));
      expect(document.activeElement).toContainElement(screen.getByTestId("side-panel-header"));
      await user.keyboard("{ArrowDown}");
      expect(actions.nextPage).not.toHaveBeenCalled();
    });

    it("opens the book and returns to the reader after Open chosen with the keyboard", async () => {
      const { actions } = renderInPane();

      await user.keyboard("{F6}{ArrowDown}{ContextMenu}");
      expect(screen.getByRole("menuitem", { name: "Open" })).toHaveFocus();
      await user.keyboard("{Enter}");

      expect(ReadReducer.openBook).toHaveBeenCalledWith({
        path: "/path/2",
        origin: { kind: "history" },
        fromHistoryList: true,
      });
      await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
      expect(screen.getByRole("listbox")).not.toHaveFocus();

      await user.keyboard("{ArrowDown}");
      expect(actions.nextPage).toHaveBeenCalledTimes(1);
    });

    it("leaves focus out of the pane after Remove clicked in a keyboard-opened menu", async () => {
      const { actions } = renderInPane();

      await user.keyboard("{F6}{ArrowDown}{ContextMenu}");
      await user.click(screen.getByRole("menuitem", { name: "Remove history" }));
      await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
      expect(screen.getByRole("listbox")).not.toHaveFocus();

      await user.keyboard("{ArrowDown}");
      expect(actions.nextPage).toHaveBeenCalledTimes(1);
    });

    it("leaves focus out of the pane when a keyboard-opened menu is closed with a click outside", async () => {
      const { actions } = renderInPane();

      await user.keyboard("{F6}{ContextMenu}");
      await user.click(document.querySelector(".MuiBackdrop-root") as HTMLElement);
      await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
      expect(screen.getByRole("listbox")).not.toHaveFocus();

      await user.keyboard("{ArrowDown}");
      expect(actions.nextPage).toHaveBeenCalledTimes(1);
    });

    it("hides the active entry's tooltip while its menu is open", async () => {
      renderInPane();

      await user.keyboard("{F6}{ArrowDown}");
      // Book 1's tooltip fades out first.
      await waitFor(() => expect(screen.getByRole("tooltip")).toHaveTextContent("/path/2"));

      await user.keyboard("{ContextMenu}");
      // `hidden`, because the open menu hides the tooltip from the accessibility tree.
      await waitFor(() =>
        expect(screen.queryByRole("tooltip", { hidden: true })).not.toBeInTheDocument(),
      );
    });

    it("hides the tooltip after a mouse press", async () => {
      renderInPane();

      await user.keyboard("{F6}");
      expect(screen.getByRole("tooltip")).toBeInTheDocument();

      await user.pointer({ keys: "[MouseLeft]", target: screen.getByTestId("reader") });
      await waitFor(() => expect(screen.queryByRole("tooltip")).not.toBeInTheDocument());
    });

    it("keeps the page turning after a click on the panel's title", async () => {
      const { actions } = renderInPane();

      await user.click(screen.getByText("History"));
      await user.keyboard("{ArrowDown}");

      expect(actions.nextPage).toHaveBeenCalledTimes(1);
    });

    it("keeps the page turning after a click on the 'no history' message", async () => {
      const { actions } = renderInPane(createBasePreloadedState());

      await user.click(screen.getByText("No history."));
      await user.keyboard("{ArrowDown}");

      expect(actions.nextPage).toHaveBeenCalledTimes(1);
    });
  });

  describe("clearing all history", () => {
    const withHistory = () => {
      const preloadedState = createBasePreloadedState();
      preloadedState.history.recentlyReadBooks = [
        createMockBookWithState({ id: 1, filePath: "/path/1", displayName: "Book 1" }),
      ];
      return preloadedState;
    };

    it("is disabled while the history is empty", () => {
      renderWithProviders(<HistoryViewer />, { preloadedState: createBasePreloadedState() });

      const clearAll = screen.getByRole("button", { name: "Clear all history" });
      expect(clearAll).toBeDisabled();
      expect(clearAll.parentElement).not.toHaveAttribute("aria-label");
    });

    it("clears every entry after the confirmation", async () => {
      const { store } = renderWithProviders(<HistoryViewer />, { preloadedState: withHistory() });

      await user.click(screen.getByRole("button", { name: "Clear all history" }));
      expect(
        screen.getByRole("dialog", { name: "Clear all reading history?" }),
      ).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Clear all" }));

      await waitFor(() => expect(api.clearAllReadingHistory).toHaveBeenCalledTimes(1));
      expect(store.getState().history.recentlyReadBooks).toEqual([]);
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    });

    it("keeps the history when the confirmation is cancelled", async () => {
      const { store } = renderWithProviders(<HistoryViewer />, { preloadedState: withHistory() });

      await user.click(screen.getByRole("button", { name: "Clear all history" }));
      await user.click(screen.getByRole("button", { name: "Cancel" }));

      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(api.clearAllReadingHistory).not.toHaveBeenCalled();
      expect(store.getState().history.recentlyReadBooks).toHaveLength(1);
    });
  });
});
