import { debug, error, warn } from "@tauri-apps/plugin-log";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Profiler, useEffect, useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { getEntriesInDir } from "../../../../bindings/binaryApi";
import type { DirEntry } from "../../../../domain/entities";
import { useElementSize } from "../../../../hooks/useElementSize";
import { TooltipShownContext } from "../../../../hooks/useViewShown";
import { type RootState, useAppSelector } from "../../../../store/store";
import { listingBytes } from "../../../../test/factories";
import { mockScrollToRow } from "../../../../test/mocks/components";
import { createReaderActionSpies, TestReader } from "../../../../test/readerInput";
import { createBasePreloadedState, deferred, renderWithProviders } from "../../../../test/utils";
import { CommandError, ErrorCode } from "../../../../types/Error";
import { setActiveView } from "../../../MainView/slice";
import { setSettings } from "../../../Settings/slice";
import { useRegisterSidePanel } from "../../../SidePane/SidePaneFocusContext";
import * as FileNavigatorSlice from "../../fileNavigatorSlice";
import { ReaderInputProvider } from "../../input/ReaderInputContext";
import * as ReadReducer from "../../slice";
import FileNavigator from "./FileNavigator";

// jsdom has no layout.
vi.mock("../../../../hooks/useElementSize");

// Mock SidePanelHeader
vi.mock("../../../SidePane/components/SidePanelHeader", () => ({
  default: ({ title }: { title: string }) => <div data-testid="side-panel-header">{title}</div>,
}));

// What the path box's blur submit would send, recorded by the NavBar mock.
const submitSpy = vi.hoisted(() => vi.fn<(path: string) => void>());

// Mock NavBar, keeping the search field and the path box the panel focuses
vi.mock("./NavBar", () => {
  const NavBar = ({
    searchInputRef,
    pathInputRef,
  }: {
    searchInputRef?: React.Ref<HTMLInputElement>;
    pathInputRef?: React.Ref<HTMLInputElement>;
  }) => {
    const path = useAppSelector(
      (state) => state.fileNavigator.history[state.fileNavigator.historyIndex],
    );
    return (
      <div data-testid="nav-bar">
        <form>
          <input
            key={path}
            name="path"
            ref={pathInputRef}
            defaultValue={path}
            aria-label="path"
            onBlur={(e) => submitSpy(e.currentTarget.value)}
          />
        </form>
        <input type="search" ref={searchInputRef} />
      </div>
    );
  };
  NavBar.displayName = "NavBar";
  return { default: NavBar };
});

// Mock actions
vi.mock("../../slice", async () => {
  const actual = await vi.importActual("../../slice");
  return {
    ...actual,
    openBook: vi.fn((payload: unknown) => ({ type: "reader/openBook", payload })),
  };
});
vi.mock("../../fileNavigatorSlice", async () => {
  const actual = await vi.importActual("../../fileNavigatorSlice");
  return {
    ...actual,
    loadDirectory: vi.fn(() => ({ type: "fileNavigator/loadDirectory" })),
    setSearchText: vi.fn((payload: string) => ({ type: "fileNavigator/setSearchText", payload })),
  };
});

type Store = ReturnType<typeof renderWithProviders>["store"];

/** The listing arriving; `requestId` matches the store's. */
const finishLoad = (store: Store, path: string, entries: DirEntry[]) => {
  act(() => {
    store.dispatch({
      type: "fileNavigator/loadDirectory/fulfilled",
      payload: { path, entries, hasPages: false },
      meta: { requestId: null, arg: { dirPath: path } },
    });
  });
};

const fileRow = (name: string): DirEntry => ({ name, isDirectory: false, lastModified: 0 });

/** `f01.zip` … `f50.zip`. */
const fiftyFiles = () =>
  Array.from({ length: 50 }, (_, i) => fileRow(`f${String(i + 1).padStart(2, "0")}.zip`));

/** Lists `/dir` (loaded) with `openPath` as the open book. */
const dirWithOpenBook = (entries: DirEntry[], openPath: string) => {
  const preloadedState = createBasePreloadedState();
  preloadedState.fileNavigator.history = ["/dir"];
  preloadedState.fileNavigator.historyIndex = 0;
  preloadedState.fileNavigator.loadedPath = "/dir";
  preloadedState.fileNavigator.entries = entries;
  preloadedState.reader.history = [openPath];
  preloadedState.reader.historyIndex = 0;
  return preloadedState;
};

/** Calls `onEffect` from a passive effect when the search, the sort or the open book changes. */
function ListingEffectProbe({ onEffect }: { onEffect: () => void }) {
  const searchText = useAppSelector((state) => state.fileNavigator.searchText);
  const sortOrder = useAppSelector((state) => state.settings.fileNavigator.sortOrder);
  const openPath = useAppSelector((state) => state.reader.history[state.reader.historyIndex]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once per change of any of them.
  useEffect(() => {
    onEffect();
  }, [searchText, sortOrder, openPath, onEffect]);
  return null;
}

/** A side panel without File Navigator commands. */
function OtherPanel() {
  const ref = useRef<HTMLButtonElement>(null);
  useRegisterSidePanel(() => ref.current?.focus(), true);
  return (
    <button ref={ref} type="button">
      other panel
    </button>
  );
}

describe("FileNavigator", () => {
  const user = userEvent.setup();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useElementSize).mockReturnValue({ width: 300, height: 360 });
  });

  it("selects the open book and starts the list at it on the first commit", () => {
    const selectedAtMount: boolean[] = [];
    renderWithProviders(
      <Profiler
        id="files"
        onRender={(_id, phase) => {
          if (phase === "mount") {
            selectedAtMount.push(
              screen.getByRole("option", { name: "f41.zip" }).classList.contains("Mui-selected"),
            );
          }
        }}
      >
        <FileNavigator />
      </Profiler>,
      { preloadedState: dirWithOpenBook(fiftyFiles(), "/dir/f41.zip") },
    );

    expect(selectedAtMount).toEqual([true]);
    expect(screen.getByRole("listbox")).toHaveAttribute("data-default-scroll-offset", "1278");
  });

  it("does not select a file of the open book's name in another folder", () => {
    renderWithProviders(<FileNavigator />, {
      preloadedState: dirWithOpenBook(fiftyFiles(), "/other/f41.zip"),
    });

    expect(screen.getByRole("listbox")).toHaveAttribute("data-default-scroll-offset", "0");
    expect(mockScrollToRow).not.toHaveBeenCalled();
    for (const option of screen.getAllByRole("option")) {
      expect(option).not.toHaveClass("Mui-selected");
    }
  });

  it("selects the open book again when its folder is shown again", () => {
    const { store } = renderWithProviders(<FileNavigator />, {
      preloadedState: dirWithOpenBook(fiftyFiles(), "/other/f41.zip"),
    });

    expect(screen.getByRole("option", { name: "f41.zip" })).not.toHaveClass("Mui-selected");

    act(() => {
      store.dispatch(FileNavigatorSlice.directoryPathOpened("/other"));
    });
    finishLoad(store, "/other", fiftyFiles());

    expect(screen.getByRole("option", { name: "f41.zip" })).toHaveClass("Mui-selected");
    expect(screen.getByRole("listbox")).toHaveAttribute("data-default-scroll-offset", "1278");
  });

  it("measures the list's box by its height only, even while loading", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.fileNavigator.isLoading = true;
    renderWithProviders(<FileNavigator />, { preloadedState });

    const [ref, , , requires] = vi.mocked(useElementSize).mock.calls[0];
    expect(requires).toBe("height");
    expect(ref.current).toContainElement(screen.getByRole("progressbar"));
  });

  it("starts the list at the open book once its folder finishes loading", () => {
    const preloadedState = dirWithOpenBook([], "/dir/f41.zip");
    preloadedState.fileNavigator.loadedPath = null;
    preloadedState.fileNavigator.pendingPath = "/dir";
    preloadedState.fileNavigator.isLoading = true;
    const { store } = renderWithProviders(<FileNavigator />, { preloadedState });

    finishLoad(store, "/dir", fiftyFiles());

    expect(screen.getByRole("listbox")).toHaveAttribute("data-default-scroll-offset", "1278");
  });

  it("waits for the list's height before mounting the list", () => {
    vi.mocked(useElementSize).mockReturnValue({ width: 0, height: 0 });
    const { rerender } = renderWithProviders(<FileNavigator />, {
      preloadedState: dirWithOpenBook(fiftyFiles(), "/dir/f41.zip"),
    });
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();

    vi.mocked(useElementSize).mockReturnValue({ width: 300, height: 360 });
    rerender(<FileNavigator />);

    expect(screen.getByRole("listbox")).toHaveAttribute("data-default-height", "360");
  });

  it("mounts the list in a pane whose width is 0", () => {
    vi.mocked(useElementSize).mockReturnValue({ width: 0, height: 360 });

    renderWithProviders(<FileNavigator />, {
      preloadedState: dirWithOpenBook(fiftyFiles(), "/dir/f41.zip"),
    });

    expect(screen.getByRole("listbox")).toHaveAttribute("data-default-height", "360");
  });

  it("scrolls in the commit's layout phase when the search, the sort or the open book moves its row", () => {
    // Rendered before the panel: its passive effect runs after every layout effect of the
    // commit, but before the panel's own passive effects.
    const callsAtPassive: number[] = [];
    const recordCalls = () => {
      callsAtPassive.push(mockScrollToRow.mock.calls.length);
    };
    const { store } = renderWithProviders(
      <>
        <ListingEffectProbe onEffect={recordCalls} />
        <FileNavigator />
      </>,
      { preloadedState: dirWithOpenBook(fiftyFiles(), "/dir/f41.zip") },
    );
    mockScrollToRow.mockClear();
    callsAtPassive.length = 0;
    const search = (payload: string) =>
      act(() => {
        store.dispatch({ type: "fileNavigator/setSearchText", payload });
      });

    search("f41");
    search("f0"); // Hides the open book.
    search("");
    act(() => {
      const settings = store.getState().settings;
      store.dispatch(
        setSettings({
          ...settings,
          fileNavigator: { ...settings.fileNavigator, sortOrder: "name_desc" },
        }),
      );
    });
    act(() => {
      store.dispatch(ReadReducer.bookPathOpened({ path: "/dir/f10.zip", origin: null }));
    });

    expect(callsAtPassive).toEqual([1, 1, 2, 3, 4]);
    expect(mockScrollToRow.mock.calls.map(([{ index }]) => index)).toEqual([0, 40, 9, 40]);
    expect(debug).not.toHaveBeenCalled();
  });

  it("measures the list's box afresh when the reader is shown again", () => {
    // Like the real hook: nothing is measured while disabled.
    vi.mocked(useElementSize).mockImplementation((_ref, _debounce, enabled) =>
      enabled ? { width: 300, height: 360 } : { width: 0, height: 0 },
    );
    const { store } = renderWithProviders(<FileNavigator />, {
      preloadedState: dirWithOpenBook(fiftyFiles(), "/dir/f04.zip"),
      view: "reader",
    });

    act(() => {
      store.dispatch(setActiveView("bookshelf"));
    });
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();

    act(() => {
      store.dispatch(ReadReducer.bookPathOpened({ path: "/dir/f41.zip", origin: null }));
      store.dispatch(setActiveView("reader"));
    });
    expect(screen.getByRole("listbox")).toHaveAttribute("data-default-scroll-offset", "1278");
  });

  it("should render SidePanelHeader and NavBar", () => {
    renderWithProviders(<FileNavigator />, { preloadedState: createBasePreloadedState() });
    expect(screen.getByTestId("side-panel-header")).toBeInTheDocument();
    expect(screen.getByTestId("nav-bar")).toBeInTheDocument();
  });

  it("should show CircularProgress when loading", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.fileNavigator.isLoading = true;

    renderWithProviders(<FileNavigator />, { preloadedState });
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
  });

  it("should show 'no files' message when entries is empty", () => {
    renderWithProviders(<FileNavigator />, { preloadedState: createBasePreloadedState() });
    expect(screen.getByText(/No supported files/i)).toBeInTheDocument();
  });

  it("should show 'no search results' when search does not match any entry", async () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.fileNavigator.searchText = "Banana";
    preloadedState.fileNavigator.entries = [{ name: "Apple", isDirectory: false, lastModified: 0 }];

    renderWithProviders(<FileNavigator />, { preloadedState });
    expect(screen.getByText(/No results for "Banana"/i)).toBeInTheDocument();
  });

  it("should dispatch openBook when a file is clicked", async () => {
    const entries: DirEntry[] = [{ name: "book.zip", isDirectory: false, lastModified: 0 }];
    const preloadedState = createBasePreloadedState();
    preloadedState.fileNavigator.entries = entries;

    renderWithProviders(<FileNavigator />, { preloadedState });

    const rowButton = await screen.findByRole("option", { name: /book.zip/i });
    await user.click(rowButton);

    await waitFor(() => {
      expect(ReadReducer.openBook).toHaveBeenCalledWith({
        path: "/book.zip",
        origin: { kind: "fileNavigator" },
        entersWhenEmpty: true,
      });
    });
  });

  it("returns the keys to the reader after a file is opened by a click", async () => {
    const entries: DirEntry[] = [{ name: "book.zip", isDirectory: false, lastModified: 0 }];
    const preloadedState = createBasePreloadedState();
    preloadedState.fileNavigator.entries = entries;
    const actions = createReaderActionSpies();
    renderWithProviders(
      <ReaderInputProvider>
        <TestReader actions={actions} />
        <FileNavigator />
      </ReaderInputProvider>,
      { preloadedState },
    );

    await user.click(await screen.findByRole("option", { name: /book.zip/i }));
    await waitFor(() => expect(ReadReducer.openBook).toHaveBeenCalled());
    await user.keyboard("{ArrowRight}");
    await user.keyboard(" ");
    expect(actions.nextPage.mock.calls.length + actions.previousPage.mock.calls.length).toBe(2);
    expect(ReadReducer.openBook).toHaveBeenCalledTimes(1);
  });

  // Moving to a folder already starts its listing; the history effect must not list it again
  it("does not list a folder whose listing is already in flight", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.fileNavigator.history = ["/a"];
    preloadedState.fileNavigator.historyIndex = 0;
    preloadedState.fileNavigator.pendingPath = "/a";

    renderWithProviders(<FileNavigator />, { preloadedState });

    expect(FileNavigatorSlice.loadDirectory).not.toHaveBeenCalled();
  });

  // Switching to another tab unmounts the panel, but the store still holds the folder's listing
  it("does not reload a folder whose listing is already loaded across unmount and remount", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.fileNavigator.history = ["/a"];
    preloadedState.fileNavigator.historyIndex = 0;
    preloadedState.fileNavigator.loadedPath = "/a";
    preloadedState.fileNavigator.entries = [
      { name: "book.zip", isDirectory: false, lastModified: 0 },
    ];

    const { store, unmount } = renderWithProviders(<FileNavigator />, { preloadedState });
    expect(FileNavigatorSlice.loadDirectory).not.toHaveBeenCalled();
    expect(screen.getByRole("option", { name: "book.zip" })).toBeInTheDocument();

    unmount();
    renderWithProviders(<FileNavigator />, { store });

    expect(FileNavigatorSlice.loadDirectory).not.toHaveBeenCalled();
    expect(screen.getByRole("option", { name: "book.zip" })).toBeInTheDocument();
  });

  // Another folder's load (foreground or background) is still pending: supersede it for /a
  it.each([
    { label: "foreground", isLoading: true },
    { label: "background", isLoading: false },
  ])(
    "reloads the current folder when another folder's $label load is in flight",
    ({ isLoading }) => {
      const preloadedState = createBasePreloadedState();
      preloadedState.fileNavigator.history = ["/a", "/b"];
      preloadedState.fileNavigator.historyIndex = 0;
      preloadedState.fileNavigator.loadedPath = "/a";
      preloadedState.fileNavigator.pendingPath = "/b";
      preloadedState.fileNavigator.isLoading = isLoading;

      renderWithProviders(<FileNavigator />, { preloadedState });

      expect(FileNavigatorSlice.loadDirectory).toHaveBeenCalledWith({
        dirPath: "/a",
        forceUpdate: true,
      });
    },
  );

  // Back and Forward only move the history, so the effect is what lists the folder
  it("lists the current folder when nothing is loading it", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.fileNavigator.history = ["/a"];
    preloadedState.fileNavigator.historyIndex = 0;

    renderWithProviders(<FileNavigator />, { preloadedState });

    expect(FileNavigatorSlice.loadDirectory).toHaveBeenCalledWith({
      dirPath: "/a",
      forceUpdate: true,
    });
  });

  it("should scroll to the open book's row", async () => {
    const entries: DirEntry[] = [{ name: "book.zip", isDirectory: false, lastModified: 0 }];

    const preloadedState = createBasePreloadedState();
    preloadedState.fileNavigator.history = ["/"];
    preloadedState.fileNavigator.historyIndex = 0;
    preloadedState.fileNavigator.loadedPath = "/";
    preloadedState.fileNavigator.entries = entries;
    preloadedState.reader.history = ["/book.zip"];
    preloadedState.reader.historyIndex = 0;

    renderWithProviders(<FileNavigator />, { preloadedState });

    expect(mockScrollToRow).toHaveBeenCalledWith({
      align: "smart",
      behavior: "instant",
      index: 0,
    });
  });

  it("should log error if scrollToRow fails", async () => {
    const entries: DirEntry[] = [{ name: "book.zip", isDirectory: false, lastModified: 0 }];

    const preloadedState = createBasePreloadedState();
    preloadedState.fileNavigator.history = ["/"];
    preloadedState.fileNavigator.historyIndex = 0;
    preloadedState.fileNavigator.loadedPath = "/";
    preloadedState.fileNavigator.entries = entries;
    preloadedState.reader.history = ["/book.zip"];
    preloadedState.reader.historyIndex = 0;

    mockScrollToRow.mockImplementationOnce(() => {
      throw new Error("Scroll failed");
    });

    renderWithProviders(<FileNavigator />, { preloadedState });

    expect(error).toHaveBeenCalledWith(expect.stringContaining("Failed to scroll to row 0"));
  });

  describe("scrolling to the open book", () => {
    const row = (name: string): DirEntry => ({ name, isDirectory: false, lastModified: 0 });

    // Lists /dir with the open book book.zip selected, and waits for the first scroll.
    const renderWithOpenBook = async (entries: DirEntry[]) => {
      const preloadedState = createBasePreloadedState();
      preloadedState.fileNavigator.history = ["/dir"];
      preloadedState.fileNavigator.historyIndex = 0;
      preloadedState.fileNavigator.loadedPath = "/dir";
      preloadedState.fileNavigator.entries = entries;
      preloadedState.reader.history = ["/dir/book.zip"];
      preloadedState.reader.historyIndex = 0;

      const rendered = renderWithProviders(<FileNavigator />, { preloadedState });
      await waitFor(() => expect(mockScrollToRow).toHaveBeenCalledTimes(1));
      mockScrollToRow.mockClear();
      return rendered;
    };

    // What a finished background re-read of /dir puts into the store. `loadDirectory` is
    // mocked in this file, so the action is written out; `requestId` matches the store's.
    const reread = (entries: DirEntry[]) => ({
      type: "fileNavigator/loadDirectory/fulfilled",
      payload: { path: "/dir", entries, hasPages: false },
      meta: { requestId: null, arg: { dirPath: "/dir", background: true } },
    });

    it("keeps the scroll position when a re-read moves the open book's row", async () => {
      const { store } = await renderWithOpenBook([row("a.zip"), row("book.zip")]);

      act(() => {
        store.dispatch(reread([row("0.zip"), row("a.zip"), row("book.zip")]));
      });

      expect(mockScrollToRow).not.toHaveBeenCalled();
      // The selection follows the open book to its new row.
      expect(screen.getByRole("option", { name: "book.zip" })).toHaveClass("Mui-selected");
      expect(screen.getByRole("option", { name: "a.zip" })).not.toHaveClass("Mui-selected");
    });

    it("scrolls to the open book again when the search changes", async () => {
      const { store } = await renderWithOpenBook([row("a.zip"), row("book.zip")]);

      act(() => {
        store.dispatch({ type: "fileNavigator/setSearchText", payload: "book" });
      });

      expect(mockScrollToRow).toHaveBeenCalledWith({
        align: "smart",
        behavior: "instant",
        index: 0,
      });
    });

    it("scrolls to the open book again when a search that hid it is cleared", async () => {
      const { store } = await renderWithOpenBook([row("a.zip"), row("book.zip")]);
      act(() => {
        store.dispatch({ type: "fileNavigator/setSearchText", payload: "a" });
      });

      act(() => {
        store.dispatch({ type: "fileNavigator/setSearchText", payload: "" });
      });

      expect(mockScrollToRow).toHaveBeenCalledWith({
        align: "smart",
        behavior: "instant",
        index: 1,
      });
    });

    it("keeps the scroll position when a re-read brings the open book's row back", async () => {
      const { store } = await renderWithOpenBook([row("a.zip"), row("book.zip")]);
      act(() => {
        store.dispatch(reread([row("a.zip")]));
      });

      act(() => {
        store.dispatch(reread([row("a.zip"), row("b.zip"), row("book.zip")]));
      });

      expect(mockScrollToRow).not.toHaveBeenCalled();
    });
  });

  describe("keyboard", () => {
    const file = (name: string): DirEntry => ({ name, isDirectory: false, lastModified: 0 });
    const folder = (name: string): DirEntry => ({ name, isDirectory: true, lastModified: 0 });

    /** Lists `path`, as if its listing had just been read (so mounting does not read it again). */
    const inFolder = (path: string, entries: DirEntry[]) => {
      const preloadedState = createBasePreloadedState();
      preloadedState.fileNavigator.history = [path];
      preloadedState.fileNavigator.historyIndex = 0;
      preloadedState.fileNavigator.loadedPath = path;
      preloadedState.fileNavigator.entries = entries;
      return preloadedState;
    };

    /** Renders the panel inside the side pane, next to a reader that records its page turns. */
    const renderInPane = (preloadedState: ReturnType<typeof createBasePreloadedState>) => {
      const actions = createReaderActionSpies();
      const view = renderWithProviders(
        <ReaderInputProvider>
          <TestReader actions={actions} testId="reader" />
          <div data-side-pane="">
            <FileNavigator />
          </div>
        </ReaderInputProvider>,
        { preloadedState },
      );
      return { ...view, actions };
    };

    const listbox = () => screen.getByRole("listbox", { name: "File Navigator" });
    const activeOption = () => {
      const id = listbox().getAttribute("aria-activedescendant");
      return id === null ? null : document.getElementById(id);
    };

    beforeEach(() => {
      // What the thunk does at once: the folder becomes the current one and loads.
      vi.mocked(FileNavigatorSlice.loadDirectory).mockImplementation(
        ({ dirPath, forceUpdate }) =>
          ((dispatch: Store["dispatch"], getState: () => RootState) => {
            const { fileNavigator } = getState();
            const isShown = fileNavigator.history[fileNavigator.historyIndex] === dirPath;
            if (
              !forceUpdate &&
              isShown &&
              FileNavigatorSlice.isDirectoryReadyOrPending(fileNavigator, dirPath)
            ) {
              return;
            }
            dispatch(FileNavigatorSlice.setIsDirEntriesLoading(true));
            dispatch(FileNavigatorSlice.directoryPathOpened(dirPath));
          }) as unknown as ReturnType<typeof FileNavigatorSlice.loadDirectory>,
      );
    });

    afterEach(() => {
      vi.mocked(FileNavigatorSlice.loadDirectory).mockReset();
    });

    it("opens the active file with Enter at once and returns the keys to the reader", async () => {
      const { actions } = renderInPane(inFolder("/dir", [file("a.zip"), file("b.zip")]));

      await user.keyboard("{F6}{ArrowDown}");
      expect(activeOption()).toBe(screen.getByRole("option", { name: "b.zip" }));
      await user.keyboard("{Enter}");

      expect(ReadReducer.openBook).toHaveBeenCalledWith({
        path: "/dir/b.zip",
        origin: { kind: "fileNavigator" },
        entersWhenEmpty: true,
      });
      expect(listbox()).not.toHaveFocus();
      await user.keyboard("{ArrowDown}");
      expect(actions.nextPage).toHaveBeenCalledTimes(1);
    });

    it("enters a folder with Right and lands on its first row", async () => {
      const { store, actions } = renderInPane(
        inFolder("/dir", [file("a.zip"), file("b.zip"), folder("sub")]),
      );

      await user.keyboard("{F6}{End}{ArrowRight}");
      expect(FileNavigatorSlice.setSearchText).toHaveBeenCalledWith("");
      expect(FileNavigatorSlice.loadDirectory).toHaveBeenCalledWith({ dirPath: "/dir/sub" });
      finishLoad(store, "/dir/sub", [file("x.zip"), file("y.zip")]);

      expect(listbox()).toHaveFocus();
      expect(activeOption()).toBe(screen.getByRole("option", { name: "x.zip" }));
      await user.keyboard("{ArrowDown}");
      expect(activeOption()).toBe(screen.getByRole("option", { name: "y.zip" }));
      expect(actions.nextPage).not.toHaveBeenCalled();
    });

    it("does nothing with Right on a file", async () => {
      renderInPane(inFolder("/dir", [file("a.pdf")]));

      await user.keyboard("{F6}{ArrowRight}");

      expect(FileNavigatorSlice.loadDirectory).not.toHaveBeenCalled();
      expect(listbox()).toHaveFocus();
    });

    it("goes to the parent with Left and lands on the folder just left", async () => {
      const { store } = renderInPane(inFolder("/dir/sub", [file("x.zip")]));

      await user.keyboard("{F6}{ArrowLeft}");
      expect(FileNavigatorSlice.loadDirectory).toHaveBeenCalledWith({ dirPath: "/dir" });
      finishLoad(store, "/dir", [file("a.zip"), file("b.zip"), folder("sub"), file("z.zip")]);

      expect(listbox()).toHaveFocus();
      expect(activeOption()).toBe(screen.getByRole("option", { name: "sub" }));
    });

    it("does nothing with Left at the root and keeps the search", async () => {
      const preloadedState = inFolder("/", [file("x.zip"), file("y.zip")]);
      preloadedState.fileNavigator.searchText = "x";
      const { store } = renderInPane(preloadedState);

      await user.keyboard("{F6}{ArrowLeft}");

      expect(FileNavigatorSlice.loadDirectory).not.toHaveBeenCalled();
      expect(store.getState().fileNavigator.searchText).toBe("x");
      expect(listbox()).toHaveFocus();
    });

    it("does nothing with Left when the parent cannot be resolved", async () => {
      const { dirname } = await import("@tauri-apps/api/path");
      vi.mocked(dirname).mockRejectedValueOnce(new Error("No parent"));
      renderInPane(inFolder("C:\\", [file("x.zip")]));

      await user.keyboard("{F6}{ArrowLeft}");

      expect(FileNavigatorSlice.loadDirectory).not.toHaveBeenCalled();
      expect(listbox()).toHaveFocus();
    });

    it("does nothing with Left when the folder's name cannot be resolved", async () => {
      const { basename } = await import("@tauri-apps/api/path");
      vi.mocked(basename).mockRejectedValueOnce(new Error("No name"));
      renderInPane(inFolder("/dir/..", [file("x.zip")]));

      await user.keyboard("{F6}{ArrowLeft}");
      await waitFor(() => expect(basename).toHaveBeenCalledWith("/dir/.."));

      expect(FileNavigatorSlice.loadDirectory).not.toHaveBeenCalled();
      expect(listbox()).toHaveFocus();
    });

    it("leaves an empty folder with Left", async () => {
      const { store, actions } = renderInPane(inFolder("/dir", [folder("empty")]));

      await user.keyboard("{F6}{ArrowRight}");
      finishLoad(store, "/dir/empty", []);

      const panel = document.activeElement;
      expect(panel).toHaveAttribute("tabindex", "-1");
      expect(panel).toContainElement(screen.getByText("No supported files."));
      await user.keyboard("{ArrowLeft}");
      expect(FileNavigatorSlice.loadDirectory).toHaveBeenCalledWith({ dirPath: "/dir" });
      expect(actions.previousPage).not.toHaveBeenCalled();
      expect(actions.nextPage).not.toHaveBeenCalled();
      finishLoad(store, "/dir", [folder("empty")]);

      expect(listbox()).toHaveFocus();
      expect(activeOption()).toBe(screen.getByRole("option", { name: "empty" }));
    });

    it("lands on a row, not the search field, after a reload", async () => {
      const preloadedState = inFolder("/dir", []);
      preloadedState.fileNavigator.loadedPath = null;
      preloadedState.fileNavigator.pendingPath = "/dir";
      preloadedState.fileNavigator.isLoading = true;
      preloadedState.fileNavigator.searchText = "b";
      const { store } = renderInPane(preloadedState);

      await user.keyboard("{F6}");
      expect(screen.getByRole("searchbox")).not.toHaveFocus();
      finishLoad(store, "/dir", [file("a.zip"), file("b.zip")]);

      expect(listbox()).toHaveFocus();
      expect(activeOption()).toBe(screen.getByRole("option", { name: "b.zip" }));
    });

    it("lands on a row after Ctrl+Tab into the panel reads an unloaded folder", async () => {
      // Without `loadedPath` or `pendingPath`, mounting reads the folder.
      const preloadedState = inFolder("/dir", [file("a.zip"), file("b.zip")]);
      preloadedState.fileNavigator.loadedPath = null;
      const actions = createReaderActionSpies();
      const ui = (showPanel: boolean) => (
        <ReaderInputProvider>
          <TestReader actions={actions} />
          <div data-side-pane="">{showPanel && <FileNavigator />}</div>
        </ReaderInputProvider>
      );
      // As with Ctrl+Tab, the request waits for the panel to mount.
      const { store, rerender } = renderWithProviders(ui(false), { preloadedState });
      await user.keyboard("{F6}");
      rerender(ui(true));
      expect(FileNavigatorSlice.loadDirectory).toHaveBeenCalledWith({
        dirPath: "/dir",
        forceUpdate: true,
      });
      finishLoad(store, "/dir", [file("a.zip"), file("b.zip")]);

      expect(listbox()).toHaveFocus();
      expect(activeOption()).toBe(screen.getByRole("option", { name: "a.zip" }));
    });

    it("lands on the open book at once on Ctrl+Tab, then follows a newly opened book", async () => {
      const preloadedState = inFolder("/dir", [file("a.zip"), file("b.zip")]);
      preloadedState.reader.history = ["/dir/b.zip"];
      preloadedState.reader.historyIndex = 0;
      const actions = createReaderActionSpies();
      const ui = (showPanel: boolean) => (
        <ReaderInputProvider>
          <TestReader actions={actions} />
          <div data-side-pane="">{showPanel && <FileNavigator />}</div>
        </ReaderInputProvider>
      );
      const { store, rerender } = renderWithProviders(ui(false), { preloadedState });
      await user.keyboard("{F6}");
      rerender(ui(true));

      expect(FileNavigatorSlice.loadDirectory).not.toHaveBeenCalled();
      expect(listbox()).toHaveFocus();
      expect(activeOption()).toBe(screen.getByRole("option", { name: "b.zip" }));

      act(() => {
        store.dispatch(ReadReducer.bookPathOpened({ path: "/dir/a.zip", origin: null }));
      });
      expect(activeOption()).toBe(screen.getByRole("option", { name: "a.zip" }));
    });

    it("lands in the search field when the search hides every entry", async () => {
      const preloadedState = inFolder("/dir", [file("a.zip")]);
      preloadedState.fileNavigator.searchText = "zzz";
      renderInPane(preloadedState);

      await user.keyboard("{F6}");

      expect(screen.getByRole("searchbox")).toHaveFocus();
    });

    it("lands on the open book at once on F6", async () => {
      const preloadedState = inFolder("/dir", [file("a.zip"), file("b.zip")]);
      preloadedState.reader.history = ["/dir/b.zip"];
      preloadedState.reader.historyIndex = 0;
      renderInPane(preloadedState);

      await user.keyboard("{F6}");

      expect(activeOption()).toBe(screen.getByRole("option", { name: "b.zip" }));
    });

    it("does not scroll away from the folder just left", async () => {
      const preloadedState = inFolder("/dir/sub", [file("x.zip")]);
      preloadedState.reader.history = ["/dir/book.zip"];
      preloadedState.reader.historyIndex = 0;
      const { store } = renderInPane(preloadedState);

      await user.keyboard("{F6}{ArrowLeft}");
      finishLoad(store, "/dir", [file("a.zip"), file("book.zip"), folder("sub")]);

      expect(activeOption()).toBe(screen.getByRole("option", { name: "sub" }));
      expect(listbox()).toHaveAttribute("data-default-scroll-offset", "0");
      expect(mockScrollToRow).toHaveBeenLastCalledWith({
        align: "smart",
        behavior: "instant",
        index: 2,
      });
    });

    describe("File Navigator commands", () => {
      const withCommands = (preloadedState: ReturnType<typeof createBasePreloadedState>) => {
        preloadedState.settings.shortcuts.sidePane = {
          fileNavigatorParentFolder: ["Alt+ArrowUp"],
          fileNavigatorHome: ["Alt+Home"],
          fileNavigatorBack: ["Alt+ArrowLeft"],
          fileNavigatorForward: ["Alt+ArrowRight"],
          fileNavigatorRefresh: ["F5"],
          fileNavigatorFocusPath: ["Alt+P"],
        };
        return preloadedState;
      };
      const twoFolders = (index: number) => {
        const preloadedState = withCommands(inFolder("/a", [file("x.zip")]));
        preloadedState.fileNavigator.history = ["/a", "/b"];
        preloadedState.fileNavigator.historyIndex = index;
        preloadedState.fileNavigator.loadedPath = index === 0 ? "/a" : "/b";
        return preloadedState;
      };
      const pathBox = () => screen.getByRole("textbox", { name: "path" });

      beforeEach(() => {
        submitSpy.mockClear();
      });

      it("parent folder reverts an edited path box, then leaves the folder", async () => {
        const { store } = renderInPane(withCommands(inFolder("/dir/sub", [file("x.zip")])));
        // The box is replaced once the folder changes, so read it as the folder loads.
        const load = vi.mocked(FileNavigatorSlice.loadDirectory).getMockImplementation();
        if (!load) {
          throw new Error("loadDirectory is not mocked");
        }
        let pathAtLoad: string | null = null;
        vi.mocked(FileNavigatorSlice.loadDirectory).mockImplementation((args) => {
          pathAtLoad ??= (pathBox() as HTMLInputElement).value;
          return load(args);
        });

        await user.click(pathBox());
        await user.keyboard("/typed");
        await user.keyboard("{Alt>}{ArrowUp}{/Alt}");
        await waitFor(() =>
          expect(FileNavigatorSlice.loadDirectory).toHaveBeenCalledWith({ dirPath: "/dir" }),
        );
        finishLoad(store, "/dir", [file("a.zip"), folder("sub")]);

        expect(pathAtLoad).toBe("/dir/sub");
        expect(listbox()).toHaveFocus();
      });

      it("back focuses the first row of the loaded folder", async () => {
        const { store } = renderInPane(twoFolders(1));

        await user.keyboard("{F6}{Alt>}{ArrowLeft}{/Alt}");
        expect(FileNavigatorSlice.loadDirectory).toHaveBeenCalledWith({
          dirPath: "/a",
          forceUpdate: true,
        });
        expect(store.getState().fileNavigator.historyIndex).toBe(0);
        await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
        finishLoad(store, "/a", [file("p.zip"), file("q.zip")]);

        expect(listbox()).toHaveFocus();
        expect(activeOption()).toBe(screen.getByRole("option", { name: "p.zip" }));
      });

      it("forward focuses the first row of the loaded folder", async () => {
        const { store } = renderInPane(twoFolders(0));

        await user.keyboard("{F6}{Alt>}{ArrowRight}{/Alt}");
        expect(FileNavigatorSlice.loadDirectory).toHaveBeenCalledWith({
          dirPath: "/b",
          forceUpdate: true,
        });
        finishLoad(store, "/b", [file("p.zip"), file("q.zip")]);

        expect(listbox()).toHaveFocus();
        expect(activeOption()).toBe(screen.getByRole("option", { name: "p.zip" }));
      });

      it("back at the start of the history does nothing", async () => {
        const { store } = renderInPane(twoFolders(0));

        await user.keyboard("{F6}{Alt>}{ArrowLeft}{/Alt}");

        expect(FileNavigatorSlice.loadDirectory).not.toHaveBeenCalled();
        expect(store.getState().fileNavigator.historyIndex).toBe(0);
        expect(listbox()).toHaveFocus();
      });

      it("forward at the end does nothing", async () => {
        const { store } = renderInPane(twoFolders(1));

        await user.keyboard("{F6}{Alt>}{ArrowRight}{/Alt}");

        expect(FileNavigatorSlice.loadDirectory).not.toHaveBeenCalled();
        expect(store.getState().fileNavigator.historyIndex).toBe(1);
        expect(listbox()).toHaveFocus();
      });

      it("home when already home with a filter focuses the list, not the search box", async () => {
        const preloadedState = withCommands(inFolder("/dir", [file("a.zip"), file("b.zip")]));
        preloadedState.settings.fileNavigator.homeDirectory = "/dir";
        preloadedState.fileNavigator.searchText = "zzz";
        const { store } = renderInPane(preloadedState);

        await user.keyboard("{F6}");
        expect(screen.getByRole("searchbox")).toHaveFocus();
        await user.keyboard("{Alt>}{Home}{/Alt}");

        await waitFor(() => expect(listbox()).toHaveFocus());
        expect(store.getState().fileNavigator.searchText).toBe("");
        expect(activeOption()).toBe(screen.getByRole("option", { name: "a.zip" }));
      });

      it("home from another folder focuses the first row after the load", async () => {
        const preloadedState = withCommands(inFolder("/dir", [file("x.zip")]));
        preloadedState.settings.fileNavigator.homeDirectory = "/home";
        const { store } = renderInPane(preloadedState);

        await user.keyboard("{F6}{Alt>}{Home}{/Alt}");
        await waitFor(() =>
          expect(FileNavigatorSlice.loadDirectory).toHaveBeenCalledWith({ dirPath: "/home" }),
        );
        finishLoad(store, "/home", [file("p.zip"), file("q.zip")]);

        expect(listbox()).toHaveFocus();
        expect(activeOption()).toBe(screen.getByRole("option", { name: "p.zip" }));
      });

      it("home logs a failed home folder lookup and goes nowhere", async () => {
        const { homeDir } = await import("@tauri-apps/api/path");
        vi.mocked(homeDir).mockRejectedValueOnce(new Error("no home"));
        const unhandled = vi.fn();
        process.on("unhandledRejection", unhandled);
        onTestFinished(() => {
          process.off("unhandledRejection", unhandled);
        });
        renderInPane(withCommands(inFolder("/dir", [file("x.zip")])));

        await user.keyboard("{F6}{Alt>}{Home}{/Alt}");
        await waitFor(() => expect(warn).toHaveBeenCalledWith(expect.stringContaining("no home")));
        await act(() => new Promise((resolve) => setTimeout(resolve, 0)));

        expect(unhandled).not.toHaveBeenCalled();
        expect(FileNavigatorSlice.loadDirectory).not.toHaveBeenCalled();
      });

      it("home does not pull the focus back once it has left the pane", async () => {
        const { homeDir } = await import("@tauri-apps/api/path");
        let resolveHome: (path: string) => void = () => {};
        vi.mocked(homeDir).mockReturnValueOnce(
          new Promise((resolve) => {
            resolveHome = resolve;
          }),
        );
        const { store } = renderInPane(withCommands(inFolder("/dir", [file("x.zip")])));

        await user.keyboard("{F6}{Alt>}{Home}{/Alt}");
        await user.keyboard("{Escape}");
        expect(listbox()).not.toHaveFocus();
        await act(async () => resolveHome("/mock/home"));
        await waitFor(() =>
          expect(FileNavigatorSlice.loadDirectory).toHaveBeenCalledWith({ dirPath: "/mock/home" }),
        );
        finishLoad(store, "/mock/home", [file("p.zip")]);

        expect(listbox()).not.toHaveFocus();
      });

      it("back at the start of the history leaves a half-typed path", async () => {
        renderInPane(twoFolders(0));

        await user.click(pathBox());
        await user.keyboard("/typed");
        await user.keyboard("{Alt>}{ArrowLeft}{/Alt}");

        expect(pathBox()).toHaveValue("/a/typed");
      });

      it("forward at the end of the history leaves a half-typed path", async () => {
        renderInPane(twoFolders(1));

        await user.click(pathBox());
        await user.keyboard("/typed");
        await user.keyboard("{Alt>}{ArrowRight}{/Alt}");

        expect(pathBox()).toHaveValue("/b/typed");
      });

      it("parent folder at the root leaves a half-typed path", async () => {
        renderInPane(withCommands(inFolder("/", [file("x.zip")])));

        await user.click(pathBox());
        await user.keyboard("typed");
        await user.keyboard("{Alt>}{ArrowUp}{/Alt}");
        await act(() => new Promise((resolve) => setTimeout(resolve, 0)));

        expect(FileNavigatorSlice.loadDirectory).not.toHaveBeenCalled();
        expect(pathBox()).toHaveValue("/typed");
      });

      it("refresh keeps the current row and does not submit a half-typed path", async () => {
        const preloadedState = withCommands(
          inFolder("/dir", [file("a.zip"), file("b.zip"), file("c.zip")]),
        );
        preloadedState.reader.history = ["/dir/b.zip"];
        preloadedState.reader.historyIndex = 0;
        const { store } = renderInPane(preloadedState);

        await user.click(pathBox());
        await user.keyboard("/typ");
        await user.keyboard("{F5}");
        expect(FileNavigatorSlice.loadDirectory).toHaveBeenCalledWith({
          dirPath: "/dir",
          forceUpdate: true,
        });
        finishLoad(store, "/dir", [file("a.zip"), file("b.zip"), file("c.zip")]);

        expect(listbox()).toHaveFocus();
        expect(activeOption()).toBe(screen.getByRole("option", { name: "b.zip" }));
        expect(submitSpy).toHaveBeenCalledWith("/dir");
        expect(submitSpy).not.toHaveBeenCalledWith("/dir/typ");
      });

      it("does nothing once another panel is active", async () => {
        const actions = createReaderActionSpies();
        const ui = (panel: React.ReactNode) => (
          <ReaderInputProvider>
            <TestReader actions={actions} />
            <div data-side-pane="">{panel}</div>
          </ReaderInputProvider>
        );
        const { rerender } = renderWithProviders(ui(<FileNavigator />), {
          preloadedState: withCommands(inFolder("/dir", [file("a.zip")])),
        });
        await user.keyboard("{F6}{F5}");
        expect(FileNavigatorSlice.loadDirectory).toHaveBeenCalledWith({
          dirPath: "/dir",
          forceUpdate: true,
        });

        rerender(ui(<OtherPanel />));
        const other = screen.getByRole("button", { name: "other panel" });
        act(() => other.focus());

        expect(fireEvent.keyDown(other, { key: "F5" })).toBe(true);
      });

      it("focus path selects the path text", async () => {
        renderInPane(withCommands(inFolder("/dir", [file("a.zip")])));

        await user.keyboard("{F6}{Alt>}p{/Alt}");

        expect(pathBox()).toHaveFocus();
        const input = pathBox() as HTMLInputElement;
        expect([input.selectionStart, input.selectionEnd]).toEqual([0, "/dir".length]);
      });
    });

    describe("a folder moved to with the arrow keys", () => {
      // The default sort does not group folders, so the `z-` folders come after `a01.zip`…`a50.zip`.
      const aFiles = () =>
        Array.from({ length: 50 }, (_, i) => file(`a${String(i + 1).padStart(2, "0")}.zip`));
      // Index 50 of 51 rows, centred and clamped to the end of the list.
      const AT_LAST_ROW = "1476";
      const AT_A41 = "1278";

      const withOpenBook = (
        preloadedState: ReturnType<typeof createBasePreloadedState>,
        openPath: string,
      ) => {
        preloadedState.reader.history = [openPath];
        preloadedState.reader.historyIndex = 0;
        return preloadedState;
      };

      it("starts the parent's list at the folder just left", async () => {
        const { store } = renderInPane(
          withOpenBook(inFolder("/dir/z-sub", [file("x.zip")]), "/dir/a41.zip"),
        );

        await user.keyboard("{F6}{ArrowLeft}");
        mockScrollToRow.mockClear();
        finishLoad(store, "/dir", [...aFiles(), folder("z-sub")]);

        expect(listbox()).toHaveAttribute("data-default-scroll-offset", AT_LAST_ROW);
        // F6 followed the open book; the move into the parent no longer does.
        expect(mockScrollToRow).not.toHaveBeenCalledWith(expect.objectContaining({ index: 40 }));
        expect(activeOption()).toBe(screen.getByRole("option", { name: "z-sub" }));
      });

      it("starts the parent's list at the empty folder just left", async () => {
        const listing = [...aFiles(), folder("z-empty")];
        const { store } = renderInPane(withOpenBook(inFolder("/dir", listing), "/dir/a41.zip"));

        await user.keyboard("{F6}{End}{ArrowRight}");
        finishLoad(store, "/dir/z-empty", []);
        await user.keyboard("{ArrowLeft}");
        finishLoad(store, "/dir", listing);

        expect(listbox()).toHaveAttribute("data-default-scroll-offset", AT_LAST_ROW);
        expect(activeOption()).toBe(screen.getByRole("option", { name: "z-empty" }));
      });

      it("starts a child's list at the top even when the open book is in it", async () => {
        const { store } = renderInPane(
          withOpenBook(inFolder("/dir", [...aFiles(), folder("z-sub")]), "/dir/z-sub/a41.zip"),
        );

        await user.keyboard("{F6}{End}{ArrowRight}");
        finishLoad(store, "/dir/z-sub", aFiles());

        expect(listbox()).toHaveAttribute("data-default-scroll-offset", "0");
        expect(activeOption()).toBe(screen.getByRole("option", { name: "a01.zip" }));
      });

      it("falls back to the top when the folder just left is not listed", async () => {
        const { store } = renderInPane(
          withOpenBook(inFolder("/dir/z-sub", [file("x.zip")]), "/dir/a41.zip"),
        );

        await user.keyboard("{F6}{ArrowLeft}");
        finishLoad(store, "/dir", aFiles());

        expect(listbox()).toHaveAttribute("data-default-scroll-offset", "0");
      });

      it("does not apply a folder target to another folder", async () => {
        const { store } = renderInPane(
          withOpenBook(inFolder("/dir", [...aFiles(), folder("z-sub")]), "/other/a41.zip"),
        );

        await user.keyboard("{F6}{End}{ArrowRight}");
        // Another folder is shown before the one entered has loaded.
        act(() => {
          store.dispatch(FileNavigatorSlice.directoryPathOpened("/other"));
        });
        finishLoad(store, "/other", aFiles());
        expect(listbox()).toHaveAttribute("data-default-scroll-offset", AT_A41);

        act(() => {
          store.dispatch(ReadReducer.bookPathOpened({ path: "/dir/z-sub/a41.zip", origin: null }));
          store.dispatch(FileNavigatorSlice.directoryPathOpened("/dir/z-sub"));
        });
        finishLoad(store, "/dir/z-sub", aFiles());
        expect(listbox()).toHaveAttribute("data-default-scroll-offset", AT_A41);
      });

      it("does not scroll the list it takes down when an entered folder starts loading", async () => {
        renderInPane(
          withOpenBook(inFolder("/dir", [...aFiles(), folder("z-sub")]), "/dir/z-sub/a41.zip"),
        );
        await user.keyboard("{F6}{End}");
        mockScrollToRow.mockClear();

        await user.keyboard("{ArrowRight}");

        expect(FileNavigatorSlice.loadDirectory).toHaveBeenCalledWith({ dirPath: "/dir/z-sub" });
        expect(mockScrollToRow).not.toHaveBeenCalled();
      });

      /** Reads `/dir/z-sub` again in the foreground, as Refresh does. */
      const reload = (store: Store) => {
        act(() => {
          store.dispatch(FileNavigatorSlice.setIsDirEntriesLoading(true));
        });
        finishLoad(store, "/dir/z-sub", aFiles());
      };

      it("forgets the target of an empty folder", async () => {
        const { store } = renderInPane(
          withOpenBook(inFolder("/dir", [...aFiles(), folder("z-sub")]), "/dir/z-sub/a41.zip"),
        );

        await user.keyboard("{F6}{End}{ArrowRight}");
        finishLoad(store, "/dir/z-sub", []);
        reload(store);

        expect(listbox()).toHaveAttribute("data-default-scroll-offset", AT_A41);
      });

      it("forgets the target of a folder that failed to load", async () => {
        const { store } = renderInPane(
          withOpenBook(inFolder("/dir", [...aFiles(), folder("z-sub")]), "/dir/z-sub/a41.zip"),
        );

        await user.keyboard("{F6}{End}{ArrowRight}");
        act(() => {
          store.dispatch({
            type: "fileNavigator/loadDirectory/rejected",
            payload: { code: "path", message: "x" },
            meta: { requestId: null, arg: { dirPath: "/dir/z-sub" } },
            error: { message: "Rejected" },
          });
        });
        reload(store);

        expect(listbox()).toHaveAttribute("data-default-scroll-offset", AT_A41);
      });

      it("forgets the target once the keyboard is released during the load", async () => {
        const { store } = renderInPane(
          withOpenBook(inFolder("/dir", [...aFiles(), folder("z-sub")]), "/dir/z-sub/a41.zip"),
        );

        await user.keyboard("{F6}{End}{ArrowRight}");
        await user.click(screen.getByTestId("reader"));
        finishLoad(store, "/dir/z-sub", aFiles());

        expect(listbox()).toHaveAttribute("data-default-scroll-offset", AT_A41);
      });

      it("does not jump to the open book on Escape after a keyboard folder move", async () => {
        const { store } = renderInPane(
          withOpenBook(inFolder("/dir/z-sub", [file("x.zip")]), "/dir/a05.zip"),
        );

        await user.keyboard("{F6}{ArrowLeft}");
        finishLoad(store, "/dir", [...aFiles(), folder("z-sub")]);
        mockScrollToRow.mockClear();
        await user.keyboard("{Escape}");

        expect(mockScrollToRow).not.toHaveBeenCalled();
      });
    });

    it("makes a clicked entry the active row", async () => {
      renderInPane(inFolder("/dir", [file("a.zip"), file("b.zip")]));

      await user.click(screen.getByRole("option", { name: "b.zip" }));

      expect(activeOption()).toBe(screen.getByRole("option", { name: "b.zip" }));
    });

    it("keeps focus in the search field when it is clicked while the list has focus", async () => {
      renderInPane(inFolder("/dir", [file("a.zip")]));

      await user.keyboard("{F6}");
      await user.click(screen.getByRole("searchbox"));

      expect(screen.getByRole("searchbox")).toHaveFocus();
    });

    it("keeps the page turning after a click on the 'no files' message", async () => {
      const { actions } = renderInPane(inFolder("/dir", []));

      await user.click(screen.getByText("No supported files."));
      await user.keyboard("{ArrowDown}");

      expect(actions.nextPage).toHaveBeenCalledTimes(1);
    });

    it("focuses the list once it mounts when the pane is entered before its height is known", async () => {
      vi.mocked(useElementSize).mockReturnValue({ width: 0, height: 0 });
      const actions = createReaderActionSpies();
      const ui = () => (
        <ReaderInputProvider>
          <TestReader actions={actions} />
          <div data-side-pane="">
            <FileNavigator />
          </div>
        </ReaderInputProvider>
      );
      const { rerender } = renderWithProviders(ui(), {
        preloadedState: inFolder("/dir", [file("a.zip")]),
      });
      await user.keyboard("{F6}");
      expect(screen.queryByRole("listbox")).not.toBeInTheDocument();

      vi.mocked(useElementSize).mockReturnValue({ width: 300, height: 360 });
      rerender(ui());

      expect(listbox()).toHaveFocus();
    });

    it("logs a failed keyboard scroll", async () => {
      renderInPane(inFolder("/dir", [file("a.zip")]));
      mockScrollToRow.mockImplementationOnce(() => {
        throw new Error("Scroll failed");
      });

      await user.keyboard("{F6}");

      expect(error).toHaveBeenCalledWith(expect.stringContaining("Failed to scroll to row 0"));
    });

    it("still navigates without stealing focus when the pane is left while leaveFolder or enterFolder is awaiting path IPC", async () => {
      const { dirname, join } = await import("@tauri-apps/api/path");
      let resolveDirname!: (value: string) => void;
      vi.mocked(dirname).mockImplementationOnce(
        () =>
          new Promise<string>((resolve) => {
            resolveDirname = resolve;
          }),
      );

      const { store } = renderInPane(inFolder("/dir/sub", [file("x.zip"), folder("nested")]));
      await user.keyboard("{F6}{ArrowLeft}");
      await user.keyboard("{Escape}");
      expect(listbox()).not.toHaveFocus();

      await act(async () => {
        resolveDirname("/dir");
      });
      await waitFor(() =>
        expect(FileNavigatorSlice.loadDirectory).toHaveBeenCalledWith({ dirPath: "/dir" }),
      );
      finishLoad(store, "/dir", [folder("sub"), file("a.zip")]);
      expect(listbox()).not.toHaveFocus();

      // Same for enterFolder when leaving the pane while join() is pending.
      vi.mocked(FileNavigatorSlice.loadDirectory).mockClear();
      let resolveJoin!: (value: string) => void;
      vi.mocked(join).mockImplementationOnce(
        () =>
          new Promise<string>((resolve) => {
            resolveJoin = resolve;
          }),
      );
      await user.keyboard("{F6}{ArrowRight}");
      await user.keyboard("{Escape}");
      expect(listbox()).not.toHaveFocus();

      await act(async () => {
        resolveJoin("/dir/sub");
      });
      await waitFor(() =>
        expect(FileNavigatorSlice.loadDirectory).toHaveBeenCalledWith({ dirPath: "/dir/sub" }),
      );
      finishLoad(store, "/dir/sub", [file("x.zip")]);
      expect(listbox()).not.toHaveFocus();
    });

    it("ignores stale enterFolder result if the folder changed mid-await", async () => {
      const { join } = await import("@tauri-apps/api/path");
      let resolveJoin!: (value: string) => void;
      vi.mocked(join).mockImplementationOnce(
        () =>
          new Promise<string>((resolve) => {
            resolveJoin = resolve;
          }),
      );

      const { store } = renderInPane(inFolder("/dir", [folder("sub")]));
      await user.keyboard("{F6}{ArrowRight}");
      act(() => {
        store.dispatch(FileNavigatorSlice.directoryPathOpened("/other"));
      });
      await act(async () => {
        resolveJoin("/dir/sub");
      });

      expect(FileNavigatorSlice.loadDirectory).not.toHaveBeenCalledWith({ dirPath: "/dir/sub" });
    });

    it("ignores stale leaveFolder result if the folder changed mid-await", async () => {
      const { dirname } = await import("@tauri-apps/api/path");
      let resolveDirname!: (value: string) => void;
      vi.mocked(dirname).mockImplementationOnce(
        () =>
          new Promise<string>((resolve) => {
            resolveDirname = resolve;
          }),
      );

      const { store } = renderInPane(inFolder("/dir/sub", [file("a.zip")]));
      await user.keyboard("{F6}{ArrowLeft}");
      act(() => {
        store.dispatch(FileNavigatorSlice.directoryPathOpened("/elsewhere"));
      });
      await act(async () => {
        resolveDirname("/dir");
      });

      expect(FileNavigatorSlice.loadDirectory).not.toHaveBeenCalledWith({ dirPath: "/dir" });
    });
  });

  describe("a click", () => {
    const folderRow = (name: string): DirEntry => ({ name, isDirectory: true, lastModified: 0 });
    const ROWS = [folderRow("sub"), folderRow("sub2"), fileRow("a.zip"), fileRow("b.pdf")];
    const IMAGES_ONLY = listingBytes(true, []);
    const WITH_FOLDER = listingBytes(false, [folderRow("v1")]);

    const row = (name: string) => screen.getByRole("option", { name });
    /** Clicks a row; each has its own place, as jsdom would put them all at 0, 0. */
    const click = (name: string, init: MouseEventInit = {}) => {
      const y = ROWS.findIndex((entry) => entry.name === name) * 36;
      fireEvent.click(row(name), { detail: 1, clientX: 50, clientY: y, ...init });
    };
    const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    const busyRow = () =>
      screen
        .queryByRole("progressbar", { hidden: true })
        ?.closest('[role="none"]')
        ?.querySelector('[role="option"]') ?? null;

    /** Shows `/dir` with an open book from elsewhere, in a view and a pane that can be hidden. */
    const renderDir = () => {
      const ui = (isPaneShown: boolean) => (
        <TooltipShownContext value={isPaneShown}>
          <FileNavigator />
        </TooltipShownContext>
      );
      const view = renderWithProviders(ui(true), {
        preloadedState: dirWithOpenBook(ROWS, "/books/open.zip"),
        view: "reader",
      });
      return { ...view, showPane: (isShown: boolean) => view.rerender(ui(isShown)) };
    };

    const expectNothingDone = () => {
      expect(FileNavigatorSlice.loadDirectory).not.toHaveBeenCalled();
      expect(ReadReducer.openBook).not.toHaveBeenCalled();
    };

    beforeEach(() => {
      vi.mocked(getEntriesInDir).mockReset().mockResolvedValue(WITH_FOLDER);
    });

    it.each([
      ["zip", "a.zip", { entersWhenEmpty: true }],
      ["PDF", "b.pdf", {}],
    ])("opens a %s at once", async (_, name, extra) => {
      renderDir();

      click(name);
      await act(async () => {});

      expect(ReadReducer.openBook).toHaveBeenCalledWith({
        path: `/dir/${name}`,
        origin: { kind: "fileNavigator" },
        ...extra,
      });
      expect(getEntriesInDir).not.toHaveBeenCalled();
    });

    it.each([
      ["folders", { hasPages: false, entries: [folderRow("v1")] }],
      ["books and images", { hasPages: true, entries: [fileRow("1.zip")] }],
      ["nothing", { hasPages: false, entries: [] }],
    ])("enters a folder that holds %s and leaves the reader alone", async (_, listing) => {
      vi.mocked(getEntriesInDir).mockResolvedValue(listingBytes(listing.hasPages, listing.entries));
      renderDir();

      click("sub");
      await settle();

      expect(FileNavigatorSlice.loadDirectory).toHaveBeenCalledExactlyOnceWith({
        dirPath: "/dir/sub",
        listing,
      });
      expect(ReadReducer.openBook).not.toHaveBeenCalled();
    });

    it("opens a folder of images as a book and keeps the list", async () => {
      vi.mocked(getEntriesInDir).mockResolvedValue(IMAGES_ONLY);
      renderDir();

      click("sub");
      await settle();

      expect(ReadReducer.openBook).toHaveBeenCalledExactlyOnceWith({
        path: "/dir/sub",
        origin: { kind: "fileNavigator" },
      });
      expect(FileNavigatorSlice.loadDirectory).not.toHaveBeenCalled();
      expect(busyRow()).toBeNull();
    });

    it("on a folder that cannot be read reports the error once and stays", async () => {
      vi.mocked(getEntriesInDir).mockRejectedValue(new CommandError(ErrorCode.io, "gone"));
      const { store } = renderDir();

      click("sub");
      await settle();

      expect(store.getState().errorNotification.pending).toEqual([
        { context: "explorer", code: ErrorCode.io },
      ]);
      expect(getEntriesInDir).toHaveBeenCalledTimes(1);
      expect(busyRow()).toBeNull();
      expectNothingDone();
    });

    it.each([
      ["first", [0, 1]],
      ["last", [1, 0]],
    ])("counts only on the last of two folders when the other one answers %s", async (_, order) => {
      const looks = [deferred<ArrayBuffer>(), deferred<ArrayBuffer>()];
      vi.mocked(getEntriesInDir)
        .mockReturnValueOnce(looks[0].promise)
        .mockReturnValueOnce(looks[1].promise);
      renderDir();

      click("sub");
      await settle();
      expect(busyRow()).toBe(row("sub"));
      click("sub2");
      await settle();
      for (const index of order) {
        expect(busyRow()).toBe(row("sub2"));
        looks[index].resolve(WITH_FOLDER);
        await settle();
        if (index === 1) {
          break;
        }
        expect(FileNavigatorSlice.loadDirectory).not.toHaveBeenCalled();
      }
      looks[0].resolve(WITH_FOLDER);
      await settle();

      expect(FileNavigatorSlice.loadDirectory).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ dirPath: "/dir/sub2" }),
      );
      expect(busyRow()).toBeNull();
    });

    it.each([
      [
        "Entering an archive",
        () => fireEvent.click(screen.getByTestId("browse-button"), { detail: 0 }),
      ],
      ["Opening a book", () => click("a.zip", { detail: 0 })],
      ["Looking into a folder", () => click("sub", { detail: 0 })],
    ])("%s gives way to the next click, also while its path is made", async (_, act1) => {
      const { join } = await import("@tauri-apps/api/path");
      const path = deferred<string>();
      vi.mocked(join).mockReturnValueOnce(path.promise);
      renderDir();

      act1();
      click("b.pdf", { detail: 0 });
      await settle();
      path.resolve("/dir/late");
      await settle();

      expect(ReadReducer.openBook).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ path: "/dir/b.pdf" }),
      );
      expect(FileNavigatorSlice.loadDirectory).not.toHaveBeenCalled();
      expect(getEntriesInDir).not.toHaveBeenCalled();
    });

    type Rendered = ReturnType<typeof renderDir>;
    /** What happens meanwhile, in one or more steps that each render. */
    const drops: [string, ...((view: Rendered) => void)[]][] = [
      [
        "a move to another folder",
        ({ store }) => store.dispatch(FileNavigatorSlice.directoryPathOpened("/other")),
      ],
      [
        "a book opened elsewhere",
        ({ store }) =>
          store.dispatch(ReadReducer.bookPathOpened({ path: "/x/new.zip", origin: null })),
      ],
      [
        "the open book opened again",
        ({ store }) =>
          store.dispatch({
            type: "reader/loadBook/pending",
            meta: { requestId: "again", arg: "/books/open.zip" },
          }),
      ],
      [
        "hiding the pane and showing it again",
        ({ showPane }) => showPane(false),
        ({ showPane }) => showPane(true),
      ],
      [
        "showing the bookshelf and coming back",
        ({ store }) => store.dispatch(setActiveView("bookshelf")),
        ({ store }) => store.dispatch(setActiveView("reader")),
      ],
      ["another tab", ({ unmount }) => unmount()],
      ["typing in the search box", () => screen.getByRole("searchbox").focus()],
      ["typing in the path box", () => screen.getByRole("textbox", { name: "path" }).focus()],
    ];
    const answers: [string, (look: ReturnType<typeof deferred<ArrayBuffer>>) => void][] = [
      ["a folder to enter", (look) => look.resolve(WITH_FOLDER)],
      ["a folder to open", (look) => look.resolve(IMAGES_ONLY)],
      ["a failure", (look) => look.reject(new CommandError(ErrorCode.io, "gone"))],
    ];
    describe.each(drops)("on a folder is dropped by %s", (_, ...steps) => {
      it.each(answers)("when the answer is %s", async (_, answer) => {
        const look = deferred<ArrayBuffer>();
        vi.mocked(getEntriesInDir).mockReturnValue(look.promise);
        const view = renderDir();

        click("sub");
        await settle();
        for (const step of steps) {
          act(() => {
            step(view);
          });
        }
        vi.mocked(FileNavigatorSlice.loadDirectory).mockClear();
        answer(look);
        await settle();

        expectNothingDone();
        expect(view.store.getState().errorNotification.pending).toEqual([]);
        expect(busyRow()).toBeNull();
      });
    });

    it("on a folder is dropped by a click on a book", async () => {
      const look = deferred<ArrayBuffer>();
      vi.mocked(getEntriesInDir).mockReturnValue(look.promise);
      renderDir();

      click("sub");
      await settle();
      click("a.zip");
      expect(busyRow()).toBeNull();
      look.resolve(WITH_FOLDER);
      await settle();

      expect(FileNavigatorSlice.loadDirectory).not.toHaveBeenCalled();
      expect(ReadReducer.openBook).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ path: "/dir/a.zip" }),
      );
    });

    it("on a folder still counts after a background re-read of the list", async () => {
      const look = deferred<ArrayBuffer>();
      vi.mocked(getEntriesInDir).mockReturnValue(look.promise);
      const { store } = renderDir();

      click("sub");
      await settle();
      finishLoad(store, "/dir", [fileRow("0.zip"), ...ROWS]);
      look.resolve(WITH_FOLDER);
      await settle();

      expect(FileNavigatorSlice.loadDirectory).toHaveBeenCalledWith(
        expect.objectContaining({ dirPath: "/dir/sub" }),
      );
    });

    it("on a folder counts when the search box had the focus before it", async () => {
      renderDir();
      act(() => screen.getByRole("searchbox").focus());

      // Assistive technology clicks without moving the focus.
      click("sub", { detail: 0 });
      await settle();

      expect(FileNavigatorSlice.loadDirectory).toHaveBeenCalledWith(
        expect.objectContaining({ dirPath: "/dir/sub" }),
      );
    });

    it("does nothing as the second half of a double click", async () => {
      const { store } = renderDir();

      click("sub", { clientX: 50, clientY: 50 });
      await settle();
      // The entered folder has a book where the pointer is.
      act(() => {
        store.dispatch(FileNavigatorSlice.directoryPathOpened("/dir/sub"));
      });
      finishLoad(store, "/dir/sub", ROWS);
      click("a.zip", { detail: 2, clientX: 53, clientY: 47 });
      await settle();

      expect(ReadReducer.openBook).not.toHaveBeenCalled();
    });

    it("on the browse button enters the archive, once for a double click", async () => {
      renderDir();
      const browse = screen.getByTestId("browse-button");

      fireEvent.click(browse, { detail: 1, clientX: 290, clientY: 90 });
      fireEvent.click(browse, { detail: 2, clientX: 290, clientY: 90 });
      await settle();

      expect(FileNavigatorSlice.loadDirectory).toHaveBeenCalledExactlyOnceWith({
        dirPath: "/dir/a.zip",
      });
      expect(ReadReducer.openBook).not.toHaveBeenCalled();
    });

    it("on an entry of the menu is never taken for a second half", async () => {
      renderDir();

      click("a.zip", { clientX: 50, clientY: 50 });
      await settle();
      fireEvent.contextMenu(row("b.pdf"));
      fireEvent.click(screen.getByRole("menuitem", { name: "Open" }), {
        detail: 1,
        clientX: 50,
        clientY: 50,
      });
      await settle();

      expect(ReadReducer.openBook).toHaveBeenCalledTimes(2);
      expect(ReadReducer.openBook).toHaveBeenLastCalledWith({
        path: "/dir/b.pdf",
        origin: { kind: "fileNavigator" },
      });
    });

    it("acts right after another one elsewhere", async () => {
      renderDir();

      click("a.zip", { clientX: 50, clientY: 50 });
      await settle();
      click("b.pdf", { clientX: 50, clientY: 56 });
      await settle();

      expect(ReadReducer.openBook).toHaveBeenCalledTimes(2);
    });

    it("acts in the same place after 500 ms, counted from the last one that acted", async () => {
      const now = vi.spyOn(performance, "now");
      onTestFinished(() => now.mockRestore());
      renderDir();

      for (const time of [1000, 1499, 1500]) {
        now.mockReturnValue(time);
        click("a.zip", { clientX: 50, clientY: 50 });
        await settle();
      }

      expect(ReadReducer.openBook).toHaveBeenCalledTimes(2);
    });

    it("by assistive technology is never taken for a second half", async () => {
      renderDir();

      click("a.zip", { detail: 0, clientX: 0, clientY: 0 });
      await settle();
      click("b.pdf", { detail: 0, clientX: 0, clientY: 0 });
      await settle();

      expect(ReadReducer.openBook).toHaveBeenCalledTimes(2);
    });
  });

  describe("the line that opens the folder shown", () => {
    const line = () => screen.queryByRole("button", { name: "Open this folder as a book" });
    const withImages = (entries: DirEntry[]) => {
      const preloadedState = dirWithOpenBook(entries, "/books/open.zip");
      preloadedState.fileNavigator.hasPages = true;
      return preloadedState;
    };

    it("stands above the list of a folder with images", () => {
      renderWithProviders(<FileNavigator />, { preloadedState: withImages([fileRow("a.zip")]) });

      const box = vi.mocked(useElementSize).mock.calls[0][0].current;
      expect(line()?.nextElementSibling).toBe(box);
      expect(box).toContainElement(screen.getByRole("listbox"));
    });

    it("stands above the 'no files' text, and above a search without results", () => {
      const { store } = renderWithProviders(<FileNavigator />, { preloadedState: withImages([]) });
      expect(line()).toBeInTheDocument();
      expect(screen.getByText("No supported files.")).toBeInTheDocument();

      act(() => {
        store.dispatch({ type: "fileNavigator/setSearchText", payload: "zzz" });
      });
      expect(line()).toBeInTheDocument();
    });

    it("is not there without images, nor while the folder loads", () => {
      const { store } = renderWithProviders(<FileNavigator />, {
        preloadedState: withImages([fileRow("a.zip")]),
      });

      act(() => {
        store.dispatch(FileNavigatorSlice.setIsDirEntriesLoading(true));
      });
      expect(line()).not.toBeInTheDocument();
      finishLoad(store, "/dir", [fileRow("a.zip")]);
      expect(line()).not.toBeInTheDocument();
    });

    // It stands where the first row was, or the first row comes where it was.
    it.each([
      [
        "a row",
        "it",
        () => screen.getAllByRole("option")[0],
        () => line() as HTMLElement,
        ["/dir/a.zip"],
      ],
      [
        "it",
        "a row",
        () => line() as HTMLElement,
        () => screen.getAllByRole("option")[0],
        ["/dir"],
      ],
    ])(
      "takes a double click that starts on %s and ends on %s for one click",
      async (_, _end, first, second, opened) => {
        renderWithProviders(<FileNavigator />, { preloadedState: withImages([fileRow("a.zip")]) });

        fireEvent.click(first(), { detail: 1, clientX: 50, clientY: 150 });
        fireEvent.click(second(), { detail: 2, clientX: 50, clientY: 150 });
        await act(async () => {});

        expect(vi.mocked(ReadReducer.openBook).mock.calls.map(([{ path }]) => path)).toEqual(
          opened,
        );
      },
    );

    it("opens the folder shown on a click and drops a folder being looked into", async () => {
      const look = deferred<ArrayBuffer>();
      vi.mocked(getEntriesInDir).mockReturnValue(look.promise);
      const actions = createReaderActionSpies();
      renderWithProviders(
        <ReaderInputProvider>
          <TestReader actions={actions} />
          <div data-side-pane="">
            <FileNavigator />
          </div>
        </ReaderInputProvider>,
        { preloadedState: withImages([{ name: "sub", isDirectory: true, lastModified: 0 }]) },
      );

      await user.click(screen.getByRole("option", { name: "sub" }));
      // Elsewhere, so that it is no second half of a double click on the row.
      await user.pointer({
        keys: "[MouseLeft]",
        target: line() as HTMLElement,
        coords: { clientX: 50, clientY: 150 },
      });
      look.resolve(listingBytes(false, []));
      await act(() => new Promise((resolve) => setTimeout(resolve, 0)));

      expect(ReadReducer.openBook).toHaveBeenCalledExactlyOnceWith({
        path: "/dir",
        origin: { kind: "fileNavigator" },
      });
      expect(FileNavigatorSlice.loadDirectory).not.toHaveBeenCalled();
      await user.keyboard(" ");
      expect(actions.nextPage).toHaveBeenCalledTimes(1);
      expect(ReadReducer.openBook).toHaveBeenCalledTimes(1);
    });
  });
});
