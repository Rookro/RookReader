import { act, renderHook, waitFor } from "@testing-library/react";
import type React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../bindings/api";
import { createMockBookmark, createMockBookWithState } from "../../../test/factories";
import {
  createBasePreloadedState,
  createTestStore,
  createTestWrapper,
  mockSettingsCommands,
  type RootState,
} from "../../../test/utils";
import { openSettingsWindow } from "../../../utils/WindowOpener";
import { SidePaneFocusProvider } from "../../SidePane/SidePaneFocusContext";
import { adjacentBookRequested } from "../adjacentBook/adjacentBookSlice";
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
