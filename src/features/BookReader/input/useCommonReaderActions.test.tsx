import { act, renderHook, waitFor } from "@testing-library/react";
import type React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../bindings/api";
import { createMockBookmark, createMockBookWithState } from "../../../test/factories";
import { mockTauri } from "../../../test/mocks/tauri";
import {
  createBasePreloadedState,
  createTestStore,
  createTestWrapper,
  deferred,
  mockSettingsCommands,
  type RootState,
} from "../../../test/utils";
import { openSettingsWindow } from "../../../utils/WindowOpener";
import { fullscreenChanged } from "../../MainView/slice";
import { SidePaneFocusProvider } from "../../SidePane/SidePaneFocusContext";
import { adjacentBookRequested } from "../adjacentBook/adjacentBookSlice";
import { loadBook } from "../slice";
import { useCommonReaderActions } from "./useCommonReaderActions";

vi.mock("../../../utils/WindowOpener", () => ({
  openSettingsWindow: vi.fn(() => Promise.resolve()),
}));

const KEYBOARD = { byKeyboard: true };

const renderActions = (preloadedState: RootState) => {
  const store = createTestStore(preloadedState);
  const dispatch = vi.spyOn(store, "dispatch");
  const { result } = renderHook(() => useCommonReaderActions(), {
    wrapper: createTestWrapper({ store }),
  });
  return { store, dispatch, actions: result.current };
};

const PANE_TAB_IDS = [0, 1, 2];

/** Renders the actions under a side pane of three panels, starting at `sidePane`. */
const renderPaneActions = (sidePane: RootState["settings"]["layout"]["sidePane"]) => {
  const preloadedState = createBasePreloadedState();
  preloadedState.settings.layout.sidePane = sidePane;
  const store = createTestStore(preloadedState);
  const Wrapper = createTestWrapper({ store });
  const { result } = renderHook(() => useCommonReaderActions(), {
    wrapper: ({ children }: { children: React.ReactNode }) => (
      <Wrapper>
        <SidePaneFocusProvider tabIds={PANE_TAB_IDS}>{children}</SidePaneFocusProvider>
      </Wrapper>
    ),
  });
  return { store, actions: result.current };
};

/** A comic open at page index 3, with its (empty) bookmark list loaded. */
const stateWithOpenBook = () => {
  const preloadedState = createBasePreloadedState();
  preloadedState.reader.book = createMockBookWithState({ id: 42 });
  preloadedState.reader.index = 3;
  preloadedState.reader.entries = ["p1", "p2", "p3", "p4"];
  preloadedState.bookmark = {
    bookId: 42,
    bookmarks: [],
    status: "succeeded",
    pendingAdds: [],
    changeCount: 0,
  };
  return preloadedState;
};

describe("useCommonReaderActions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSettingsCommands();
  });

  it("toggles the spread, shifts it and flips the direction in a comic", async () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.reader.comic.enableSpread = true;
    preloadedState.settings.reader.comic.readingDirection = "rtl";
    const { store, actions } = renderActions(preloadedState);

    act(() => {
      actions.shiftSpread(KEYBOARD);
      actions.toggleDirection(KEYBOARD);
      actions.toggleSpread(KEYBOARD);
    });

    expect(store.getState().reader.isSpreadShifted).toBe(true);
    expect(store.getState().reader.readingDirection).toBe("ltr");
    await waitFor(() => expect(store.getState().settings.reader.comic.enableSpread).toBe(false));
  });

  it.each(["toggleSpread", "shiftSpread", "toggleDirection"] as const)(
    "does nothing for %s in an EPUB",
    (action) => {
      const preloadedState = createBasePreloadedState();
      preloadedState.reader.isNovel = true;
      preloadedState.settings.reader.comic.enableSpread = true;
      const { dispatch, actions } = renderActions(preloadedState);

      actions[action](KEYBOARD);

      expect(dispatch).not.toHaveBeenCalled();
    },
  );

  it("does not shift the spread while the spread is off", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.reader.comic.enableSpread = false;
    const { store, dispatch, actions } = renderActions(preloadedState);

    actions.shiftSpread(KEYBOARD);

    expect(dispatch).not.toHaveBeenCalled();
    expect(store.getState().reader.isSpreadShifted).toBe(false);
  });

  it("opens the next and previous book on request", () => {
    const { dispatch, actions } = renderActions(stateWithOpenBook());

    actions.nextBook(KEYBOARD);
    actions.previousBook(KEYBOARD);

    expect(dispatch).toHaveBeenCalledWith(
      adjacentBookRequested({ direction: "next", source: "command" }),
    );
    expect(dispatch).toHaveBeenCalledWith(
      adjacentBookRequested({ direction: "previous", source: "command" }),
    );
  });

  it("adds a bookmark at the current page", async () => {
    vi.mocked(api.createBookmark).mockResolvedValue(
      createMockBookmark({ id: 1, bookId: 42, pageIndex: 3 }),
    );
    const { actions } = renderActions(stateWithOpenBook());

    act(() => actions.toggleBookmark(KEYBOARD));

    await waitFor(() => expect(api.createBookmark).toHaveBeenCalledWith(42, "Page 4", 3, null));
  });

  // A key press has no disabled button in front of it; the toggle itself must wait for the list.
  it.each([
    ["the list is still loading", { bookId: 42, status: "loading" }],
    ["the list belongs to another book", { bookId: 7, status: "succeeded" }],
  ] as const)("does not touch bookmarks while %s", (_case, list) => {
    const preloadedState = stateWithOpenBook();
    preloadedState.bookmark = {
      ...list,
      pendingAdds: [],
      changeCount: 0,
      bookmarks: [createMockBookmark({ id: 1, bookId: list.bookId, pageIndex: 3, cfi: null })],
    };
    const { store, actions } = renderActions(preloadedState);

    actions.toggleBookmark(KEYBOARD);

    expect(api.createBookmark).not.toHaveBeenCalled();
    expect(api.deleteBookmark).not.toHaveBeenCalled();
    expect(store.getState().bookmark.bookmarks).toHaveLength(1);
  });

  it("shows and hides the side pane on its current tab", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.layout.sidePane = { isHidden: false, tabIndex: 2 };
    const { store, actions } = renderActions(preloadedState);

    act(() => actions.toggleSidePane(KEYBOARD));

    expect(store.getState().settings.layout.sidePane).toEqual({ isHidden: true, tabIndex: 2 });
  });

  it.each([true, false])(
    "opens the settings window with the localized title, byKeyboard %s",
    (byKeyboard) => {
      const { actions } = renderActions(createBasePreloadedState());

      act(() => actions.openSettings({ byKeyboard }));

      expect(openSettingsWindow).toHaveBeenCalledWith("Settings", byKeyboard, "#fff");
    },
  );

  it.each([true, false])("switches to the bookshelf, byKeyboard %s", (byKeyboard) => {
    const { store, actions } = renderActions(createBasePreloadedState());

    act(() => actions.toggleReaderBookshelf({ byKeyboard }));

    expect(store.getState().view).toMatchObject({
      activeView: "bookshelf",
      enteredByKeyboard: byKeyboard,
    });
  });
});

describe("useCommonReaderActions: what a command tells in full screen", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSettingsCommands(undefined, { stateful: true });
    vi.mocked(api.createBookmark).mockResolvedValue(
      createMockBookmark({ id: 1, bookId: 42, pageIndex: 3 }),
    );
    vi.mocked(api.deleteBookmark).mockResolvedValue(null);
  });

  const setup = (prepare: (state: RootState) => void = () => {}) => {
    const preloadedState = stateWithOpenBook();
    preloadedState.view.isFullscreen = true;
    preloadedState.settings.reader.comic.enableSpread = true;
    preloadedState.settings.reader.comic.readingDirection = "rtl";
    prepare(preloadedState);
    const store = createTestStore(preloadedState);
    const { result } = renderHook(() => useCommonReaderActions(), {
      wrapper: createTestWrapper({ store }),
    });
    const run = (action: "toggleBookmark" | "toggleSpread" | "shiftSpread" | "toggleDirection") =>
      act(async () => result.current[action](KEYBOARD));
    return { store, run, notice: () => store.getState().reader.actionNotice?.kind ?? null };
  };

  it.each([
    ["toggleBookmark", "bookmark-added", "bookmark-removed"],
    ["toggleSpread", "single-page", "spread"],
    ["shiftSpread", "spread-shifted", "spread-reset"],
    ["toggleDirection", "direction-ltr", "direction-rtl"],
  ] as const)("tells the new state after %s", async (action, first, second) => {
    const { run, notice } = setup();
    await run(action);
    expect(notice()).toBe(first);
    await run(action);
    expect(notice()).toBe(second);
  });

  it.each(["toggleSpread", "shiftSpread", "toggleDirection"] as const)(
    "tells nothing after %s in a novel",
    async (action) => {
      const { run, notice } = setup((state) => {
        state.reader.isNovel = true;
      });
      await run(action);
      expect(notice()).toBeNull();
    },
  );

  it("tells nothing for the shift in single-page view", async () => {
    const { run, notice } = setup((state) => {
      state.settings.reader.comic.enableSpread = false;
    });
    await run("shiftSpread");
    expect(notice()).toBeNull();
  });

  it("waits until the change is saved, and tells nothing when that failed", async () => {
    const saving = deferred<ReturnType<typeof createMockBookmark>>();
    vi.mocked(api.createBookmark).mockReturnValueOnce(saving.promise);
    const { run, notice } = setup();
    await run("toggleBookmark");
    expect(notice()).toBeNull();
    await act(async () => saving.reject(new Error("failed")));
    expect(notice()).toBeNull();

    mockTauri.invoke.mockRejectedValue({ code: 1, message: "failed" });
    await run("toggleSpread");
    expect(notice()).toBeNull();
  });

  it("tells nothing once another book was opened", async () => {
    const saving = deferred<ReturnType<typeof createMockBookmark>>();
    vi.mocked(api.createBookmark).mockReturnValueOnce(saving.promise);
    const { store, run, notice } = setup((state) => {
      state.reader.history = ["/books/b.zip"];
      state.reader.historyIndex = 0;
    });
    await run("toggleBookmark");
    act(() => {
      store.dispatch(loadBook.pending("next", "/books/b.zip"));
      store.dispatch(
        loadBook.fulfilled(
          {
            entries: ["q1"],
            isDirectory: false,
            isNovel: false,
            hasPreviews: false,
            book: createMockBookWithState({ id: 43 }),
            readingDirection: "rtl",
          } as never,
          "next",
          "/books/b.zip",
        ),
      );
    });
    expect(store.getState().reader).toMatchObject({ isLoading: false, book: { id: 43 } });
    await act(async () => saving.resolve(createMockBookmark({ id: 1, bookId: 42, pageIndex: 3 })));
    expect(notice()).toBeNull();
  });

  it.each([
    [
      "in the window, though full screen has begun meanwhile",
      (state: RootState) => {
        state.view.isFullscreen = false;
      },
      fullscreenChanged(true),
    ],
    [
      "while a book loaded that is open by then",
      (state: RootState) => {
        state.reader.isLoading = true;
        state.reader.loadRequestId = "next";
        state.reader.history = ["/books/b.epub"];
        state.reader.historyIndex = 0;
      },
      loadBook.fulfilled(
        {
          entries: [],
          isDirectory: false,
          isNovel: true,
          hasPreviews: false,
          book: createMockBookWithState({ id: 43 }),
          readingDirection: null,
        } as never,
        "next",
        "/books/b.epub",
      ),
    ],
  ])("tells nothing of a spread switched %s", async (_, prepare, meanwhile) => {
    const { store, run, notice } = setup(prepare);
    const { reader } = store.getState().settings;
    const saving = deferred<unknown>();
    mockTauri.invoke.mockReturnValue(saving.promise);
    await run("toggleSpread");
    act(() => {
      store.dispatch(meanwhile);
    });
    expect(store.getState().reader.isLoading).toBe(false);
    await act(async () =>
      saving.resolve({
        ...store.getState().settings,
        reader: { ...reader, comic: { ...reader.comic, enableSpread: false } },
      }),
    );
    expect(store.getState().settings.reader.comic.enableSpread).toBe(false);
    expect(notice()).toBeNull();
  });

  it("tells nothing in the window, nor while a book loads", async () => {
    const { store, run, notice } = setup();
    act(() => {
      store.dispatch(fullscreenChanged(false));
    });
    await run("shiftSpread");
    expect(notice()).toBeNull();

    const loading = setup((state) => {
      state.reader.isLoading = true;
    });
    await loading.run("shiftSpread");
    expect(loading.notice()).toBeNull();
  });
});

describe("useCommonReaderActions: side pane", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSettingsCommands();
  });

  it("shows a hidden pane on its current tab with enterPane", () => {
    const { store, actions } = renderPaneActions({ isHidden: true, tabIndex: 1 });

    act(() => actions.enterPane(KEYBOARD));

    expect(store.getState().settings.layout.sidePane).toEqual({ isHidden: false, tabIndex: 1 });
  });

  it("blurs the pane's focused element with returnToReader", () => {
    const { actions } = renderPaneActions({ isHidden: false, tabIndex: 0 });
    const pane = document.createElement("div");
    pane.setAttribute("data-side-pane", "");
    const button = document.createElement("button");
    pane.appendChild(button);
    document.body.appendChild(pane);
    button.focus();

    act(() => actions.returnToReader(KEYBOARD));

    expect(document.activeElement).toBe(document.body);
    pane.remove();
  });

  it.each([
    { action: "nextSidePanel", from: 2, to: 0 },
    { action: "previousSidePanel", from: 0, to: 2 },
  ] as const)("$action moves from panel $from to $to", ({ action, from, to }) => {
    const { store, actions } = renderPaneActions({ isHidden: false, tabIndex: from });

    act(() => actions[action](KEYBOARD));

    expect(store.getState().settings.layout.sidePane).toEqual({ isHidden: false, tabIndex: to });
  });
});
