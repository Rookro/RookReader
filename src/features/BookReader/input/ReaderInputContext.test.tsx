import { IconButton } from "@mui/material";
import { act, fireEvent, render, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { api } from "../../../bindings/api";
import { ViewShownContext } from "../../../hooks/useViewShown";
import { useAppSelector } from "../../../store/store";
import {
  BY_SIDE_READER_SHORTCUTS,
  createMockBookmark,
  createMockBookWithState,
} from "../../../test/factories";
import { createReaderActionSpies, TestReader } from "../../../test/readerInput";
import {
  createBasePreloadedState,
  createTestStore,
  createTestWrapper,
  mockSettingsCommands,
  type RootState,
} from "../../../test/utils";
import { installFocusVisibleShim } from "../../../utils/focusVisibleShim";
import { openSettingsWindow } from "../../../utils/WindowOpener";
import { BookshelfKeyboardProvider } from "../../Bookshelf/BookshelfKeyboardContext";
import { setActiveView } from "../../MainView/slice";
import { updateSettings } from "../../Settings/slice";
import { setNovelDirection } from "../slice";
import { ReaderInputProvider, useReaderInput } from "./ReaderInputContext";
import type { PointerPosition, ReaderActions, ReaderInputApi } from "./types";

vi.mock("../../../utils/WindowOpener", () => ({
  openSettingsWindow: vi.fn(() => Promise.resolve()),
}));

const makeActions = () => ({
  ...createReaderActionSpies(),
  toggleLoupe: vi.fn<(at?: PointerPosition) => void>(),
});

const renderReader = (preloadedState: RootState = createBasePreloadedState()) => {
  const actions = makeActions();
  const store = createTestStore(preloadedState);
  const Wrapper = createTestWrapper({ store, view: "reader" });
  const ui = (readerActions: ReaderActions) => (
    <Wrapper>
      <ReaderInputProvider>
        <TestReader actions={readerActions} testId="reading-area" />
      </ReaderInputProvider>
    </Wrapper>
  );
  const view = render(ui(actions));
  const moves = () => actions.nextPage.mock.calls.length + actions.previousPage.mock.calls.length;
  /** Re-renders the reader with other actions. */
  const swapActions = (readerActions: ReaderActions) => view.rerender(ui(readerActions));
  return { ...view, store, actions, moves, swapActions };
};

const withView = (activeView: "reader" | "bookshelf") => {
  const preloadedState = createBasePreloadedState();
  preloadedState.view.activeView = activeView;
  return preloadedState;
};

/** A reader view with three books in its history, at `historyIndex`. */
const withHistory = (historyIndex: number) => {
  const preloadedState = createBasePreloadedState();
  preloadedState.reader.history = ["/book/1", "/book/2", "/book/3"];
  preloadedState.reader.historyIndex = historyIndex;
  return preloadedState;
};

/** The reader and the bookshelf, each active while its view is shown. */
function BothViews() {
  const activeView = useAppSelector((state) => state.view.activeView);
  return (
    <ViewShownContext value={activeView === "reader"}>
      <ReaderInputProvider>
        <TestReader actions={makeActions()} testId="reading-area" />
        <BookshelfKeyboardProvider isActive={activeView === "bookshelf"}>
          {null}
        </BookshelfKeyboardProvider>
      </ReaderInputProvider>
    </ViewShownContext>
  );
}

// fireEvent has no auxClick.
const auxClick = (button: number) =>
  new MouseEvent("auxclick", { button, bubbles: true, cancelable: true });

describe("ReaderInputProvider", () => {
  it("delivers a key press while the reader view is active", () => {
    const { moves } = renderReader(withView("reader"));
    fireEvent.keyDown(document.body, { key: "ArrowLeft" });
    expect(moves()).toBe(1);
  });

  it("switches to the bookshelf with L, marked as entered from the keyboard", () => {
    const { store } = renderReader(withView("reader"));
    fireEvent.keyDown(document.body, { key: "l" });
    expect(store.getState().view).toMatchObject({
      activeView: "bookshelf",
      enteredByKeyboard: true,
    });
  });

  it("ignores every key press while the bookshelf view is active", () => {
    const { moves } = renderReader(withView("bookshelf"));
    fireEvent.keyDown(document.body, { key: "ArrowLeft" });
    expect(moves()).toBe(0);
  });

  it("ignores a key press typed into a text field", () => {
    const { moves } = renderReader();
    const input = document.createElement("input");
    document.body.appendChild(input);
    fireEvent.keyDown(input, { key: "ArrowLeft" });
    expect(moves()).toBe(0);
    input.remove();
  });

  // A key pressed in a dialog belongs to the dialog, not to the page behind it
  it("ignores a key press inside a dialog", () => {
    const { moves } = renderReader();
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    const button = document.createElement("button");
    dialog.appendChild(button);
    document.body.appendChild(dialog);
    fireEvent.keyDown(button, { key: "ArrowLeft" });
    expect(moves()).toBe(0);
    dialog.remove();
  });

  it("stops listening once the provider unmounts", () => {
    const { unmount, moves, actions, store } = renderReader(withHistory(1));
    unmount();
    // Not prevented: a leftover listener would still claim the bound key or button.
    expect(fireEvent.keyDown(document.body, { key: "ArrowLeft" })).toBe(true);
    fireEvent.mouseDown(document.body, { button: 1 });
    expect(fireEvent.mouseDown(document.body, { button: 3 })).toBe(true);
    expect(fireEvent.mouseUp(document.body, { button: 3 })).toBe(true);
    expect(fireEvent(document.body, auxClick(3))).toBe(true);
    expect(moves()).toBe(0);
    expect(actions.toggleLoupe).not.toHaveBeenCalled();
    expect(store.getState().reader.historyIndex).toBe(1);
  });

  it("ignores the loupe button while the bookshelf view is active", () => {
    const { actions, getByTestId } = renderReader(withView("bookshelf"));
    fireEvent.mouseDown(getByTestId("reading-area"), { button: 1 });
    expect(actions.toggleLoupe).not.toHaveBeenCalled();
  });

  it("follows a direction that changes after mount", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.isNovel = true;
    preloadedState.reader.novelDirection = "ltr";
    const { actions, store } = renderReader(preloadedState);

    act(() => {
      store.dispatch(setNovelDirection("rtl"));
    });
    fireEvent.keyDown(document.body, { key: "ArrowLeft" });

    expect(actions.nextPage).toHaveBeenCalledTimes(1);
    expect(actions.previousPage).not.toHaveBeenCalled();
  });

  it("uses the reader's latest actions without re-registering", () => {
    const { actions, swapActions } = renderReader();
    const latest = makeActions();
    swapActions(latest);

    fireEvent.keyDown(document.body, { key: "ArrowLeft" });

    expect(latest.nextPage).toHaveBeenCalledTimes(1);
    expect(actions.nextPage).not.toHaveBeenCalled();
  });

  it.each([
    ["rtl", "nextPage"],
    ["ltr", "previousPage"],
  ] as const)(
    "pages a novel by its own direction, not the comic setting (%s)",
    (direction, expected) => {
      const preloadedState = createBasePreloadedState();
      preloadedState.reader.isNovel = true;
      preloadedState.reader.novelDirection = direction;
      // The opposite comic setting must not reach the novel.
      preloadedState.settings.reader.comic.readingDirection = direction === "rtl" ? "ltr" : "rtl";
      const { actions } = renderReader(preloadedState);

      fireEvent.keyDown(document.body, { key: "ArrowLeft" });

      expect(actions[expected]).toHaveBeenCalledTimes(1);
    },
  );

  it("toggles the loupe with its button over the reading area, at the pointer", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.shortcuts.reader.toggleLoupe = ["MouseMiddle"];
    const { actions, getByTestId } = renderReader(preloadedState);

    fireEvent.mouseDown(getByTestId("reading-area"), { button: 1, clientX: 10, clientY: 20 });

    expect(actions.toggleLoupe).toHaveBeenCalledWith({ clientX: 10, clientY: 20 });
  });

  it("does not toggle the loupe with its button outside the reading area", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.shortcuts.reader.toggleLoupe = ["MouseMiddle"];
    const { actions } = renderReader(preloadedState);

    fireEvent.mouseDown(document.body, { button: 1 });

    expect(actions.toggleLoupe).not.toHaveBeenCalled();
  });

  it("stops delivering to a reader once it unmounts", () => {
    const actions = createReaderActionSpies();
    const Wrapper = createTestWrapper({ preloadedState: createBasePreloadedState() });
    const { rerender } = render(
      <Wrapper>
        <ReaderInputProvider>
          <TestReader actions={actions} />
        </ReaderInputProvider>
      </Wrapper>,
    );
    rerender(
      <Wrapper>
        <ReaderInputProvider>{null}</ReaderInputProvider>
      </Wrapper>,
    );

    fireEvent.keyDown(document.body, { key: "ArrowLeft" });

    expect(actions.nextPage).not.toHaveBeenCalled();
  });
});

describe("ReaderInputProvider: common actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSettingsCommands();
  });

  it("shows and hides the side pane with P", () => {
    const { store } = renderReader();

    fireEvent.keyDown(document.body, { key: "p" });
    expect(store.getState().settings.layout.sidePane.isHidden).toBe(true);

    fireEvent.keyDown(document.body, { key: "p" });
    expect(store.getState().settings.layout.sidePane.isHidden).toBe(false);
  });

  it("adds a bookmark with B, then removes it with B", async () => {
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
    vi.mocked(api.createBookmark).mockResolvedValue(
      createMockBookmark({ id: 1, bookId: 42, pageIndex: 3, cfi: null }),
    );
    const { store } = renderReader(preloadedState);

    fireEvent.keyDown(document.body, { key: "b" });
    await waitFor(() => expect(store.getState().bookmark.bookmarks).toHaveLength(1));
    expect(api.createBookmark).toHaveBeenCalledWith(42, "Page 4", 3, null);

    fireEvent.keyDown(document.body, { key: "b" });
    await waitFor(() => expect(store.getState().bookmark.bookmarks).toHaveLength(0));
    expect(api.deleteBookmark).toHaveBeenCalledWith(1);
  });

  it("toggles the loupe, not the side pane, when P is moved to the loupe", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.shortcuts.reader.toggleLoupe = ["P"];
    preloadedState.settings.shortcuts.reader.toggleSidePane = [];
    const { actions, store } = renderReader(preloadedState);

    fireEvent.keyDown(document.body, { key: "p" });

    expect(actions.toggleLoupe).toHaveBeenCalledTimes(1);
    expect(store.getState().settings.layout.sidePane.isHidden).toBe(false);
  });

  // Space on a mouse-focused toolbar button turns the page instead of pressing the button.
  it("turns the page with Space on a mouse-focused button and claims the key", () => {
    const { actions } = renderReader();
    const button = document.createElement("button");
    document.body.appendChild(button);
    onTestFinished(() => button.remove());
    const native = button.matches.bind(button);
    vi.spyOn(button, "matches").mockImplementation((selector) =>
      selector === ":focus-visible" ? false : native(selector),
    );
    button.focus();
    const event = new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true });

    fireEvent(button, event);

    expect(actions.nextPage).toHaveBeenCalledTimes(1);
    expect(actions.nextPage).toHaveBeenCalledWith();
    expect(event.defaultPrevented).toBe(true);
  });
});

describe("ReaderInputProvider: side pane", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSettingsCommands();
  });

  const appendPaneButton = () => {
    const pane = document.createElement("div");
    pane.setAttribute("data-side-pane", "");
    const button = document.createElement("button");
    pane.appendChild(button);
    document.body.appendChild(pane);
    onTestFinished(() => pane.remove());
    return button;
  };

  it("shows a hidden pane with F6 from its tab strip", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.layout.sidePane.isHidden = true;
    const { store } = renderReader(preloadedState);

    fireEvent.keyDown(appendPaneButton(), { key: "F6" });

    expect(store.getState().settings.layout.sidePane.isHidden).toBe(false);
  });

  it("keeps a key on the body from the reader once the keyboard is in the pane", () => {
    const { moves } = renderReader();

    fireEvent.keyDown(appendPaneButton(), { key: "ArrowDown" });
    expect(fireEvent.keyDown(document.body, { key: "ArrowDown" })).toBe(false);

    expect(moves()).toBe(0);
  });
});

describe("ReaderInputProvider: mouse side buttons", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    { button: 3, expected: 0, path: "/book/1" },
    { button: 4, expected: 2, path: "/book/3" },
  ])("steps through the book history with button $button", async ({ button, expected, path }) => {
    const { store } = renderReader(withHistory(1));

    expect(fireEvent.mouseDown(document.body, { button })).toBe(false);

    expect(store.getState().reader.historyIndex).toBe(expected);
    await waitFor(() => expect(api.openBook).toHaveBeenCalledWith(path));
  });

  // The webview's own navigation must not run at the end of the history either.
  it("claims the back button at the start of the history", () => {
    const { store } = renderReader(withHistory(0));

    expect(fireEvent.mouseDown(document.body, { button: 3 })).toBe(false);

    expect(store.getState().reader.historyIndex).toBe(0);
    expect(api.openBook).not.toHaveBeenCalled();
  });

  it.each([3, 4])("prevents the release of button %i and does nothing else", (button) => {
    const { store, moves } = renderReader(withHistory(1));

    expect(fireEvent.mouseUp(document.body, { button })).toBe(false);
    expect(fireEvent(document.body, auxClick(button))).toBe(false);

    expect(store.getState().reader.historyIndex).toBe(1);
    expect(moves()).toBe(0);
  });

  it("leaves the release of other buttons alone", () => {
    renderReader(withHistory(1));

    expect(fireEvent.mouseUp(document.body, { button: 1 })).toBe(true);
    expect(fireEvent(document.body, auxClick(1))).toBe(true);
  });

  it("toggles only the loupe when MouseBack is moved to it, over the reading area", () => {
    const preloadedState = withHistory(1);
    preloadedState.settings.shortcuts.reader.toggleLoupe = ["MouseBack"];
    preloadedState.settings.shortcuts.reader.historyBack = [];
    const { actions, store, getByTestId } = renderReader(preloadedState);

    fireEvent.mouseDown(getByTestId("reading-area"), { button: 3 });

    expect(actions.toggleLoupe).toHaveBeenCalledTimes(1);
    expect(store.getState().reader.historyIndex).toBe(1);
  });

  it("mouse shortcuts run in the capture phase, before a component prevents the press", () => {
    const { store } = renderReader(withHistory(1));
    const child = document.createElement("div");
    child.addEventListener("mousedown", (e) => e.preventDefault());
    document.body.appendChild(child);
    onTestFinished(() => child.remove());

    fireEvent.mouseDown(child, { button: 3 });

    expect(store.getState().reader.historyIndex).toBe(0);
  });

  it("a bound middle button prevents its mouseup and auxclick, until the next press", () => {
    const { actions, getByTestId } = renderReader();
    const area = getByTestId("reading-area");

    fireEvent.mouseDown(area, { button: 1 });
    expect(actions.toggleLoupe).toHaveBeenCalledTimes(1);
    expect(fireEvent.mouseUp(area, { button: 1 })).toBe(false);
    expect(fireEvent(area, auxClick(1))).toBe(false);

    // A release with no auxclick leaves the mark for the next press to clear.
    fireEvent.mouseDown(area, { button: 1 });
    expect(actions.toggleLoupe).toHaveBeenCalledTimes(2);
    expect(fireEvent.mouseUp(area, { button: 1 })).toBe(false);

    // Outside the reading area the loupe yields, so this press is not handled.
    fireEvent.mouseDown(document.body, { button: 1 });
    expect(actions.toggleLoupe).toHaveBeenCalledTimes(2);
    expect(fireEvent.mouseUp(document.body, { button: 1 })).toBe(true);
    expect(fireEvent(document.body, auxClick(1))).toBe(true);
  });

  it("a window blur during a handled middle press keeps its mouseup and auxclick prevented", () => {
    const { getByTestId } = renderReader();

    fireEvent.mouseDown(getByTestId("reading-area"), { button: 1 });
    fireEvent.blur(window);

    expect(fireEvent.mouseUp(window, { button: 1 })).toBe(false);
    expect(fireEvent(window, auxClick(1))).toBe(false);
  });

  it("a middle press that switches to the bookshelf still prevents its mouseup and auxclick", () => {
    const preloadedState = withView("reader");
    preloadedState.settings.shortcuts.reader.toggleLoupe = [];
    preloadedState.settings.shortcuts.global.toggleReaderBookshelf = ["MouseMiddle"];
    const store = createTestStore(preloadedState);
    const Wrapper = createTestWrapper({ store });
    const { getByTestId } = render(
      <Wrapper>
        <BothViews />
      </Wrapper>,
    );

    fireEvent.mouseDown(getByTestId("reading-area"), { button: 1 });
    expect(store.getState().view.activeView).toBe("bookshelf");

    expect(fireEvent.mouseUp(window, { button: 1 })).toBe(false);
    expect(fireEvent(window, auxClick(1))).toBe(false);
  });

  describe("over the side pane", () => {
    const appendPaneRow = () => {
      const pane = document.createElement("div");
      pane.setAttribute("data-side-pane", "");
      const row = document.createElement("div");
      pane.appendChild(row);
      document.body.appendChild(pane);
      onTestFinished(() => pane.remove());
      return row;
    };

    it("MouseBack bound to openSettings opens settings with byKeyboard false", () => {
      const preloadedState = withHistory(1);
      preloadedState.settings.shortcuts.reader.historyBack = [];
      preloadedState.settings.shortcuts.global.openSettings = ["MouseBack"];
      renderReader(preloadedState);

      expect(fireEvent.mouseDown(appendPaneRow(), { button: 3 })).toBe(false);

      expect(openSettingsWindow).toHaveBeenCalledWith("Settings", false, "#fff");
    });

    it("MouseBack bound to toggleReaderBookshelf switches with byKeyboard false", () => {
      const preloadedState = withHistory(1);
      preloadedState.settings.shortcuts.reader.historyBack = [];
      preloadedState.settings.shortcuts.global.toggleReaderBookshelf = ["MouseBack"];
      const { store } = renderReader(preloadedState);

      fireEvent.mouseDown(appendPaneRow(), { button: 3 });

      expect(store.getState().view).toMatchObject({
        activeView: "bookshelf",
        enteredByKeyboard: false,
      });
    });
  });

  it("ignores the side buttons while a dialog is open", () => {
    const { store } = renderReader(withHistory(1));
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    document.body.appendChild(dialog);

    expect(fireEvent.mouseDown(dialog, { button: 3 })).toBe(true);
    // The webview's own history navigation is still stopped.
    expect(fireEvent.mouseUp(dialog, { button: 3, cancelable: true })).toBe(false);

    expect(store.getState().reader.historyIndex).toBe(1);
    dialog.remove();
  });

  // Only keys are typed into a field; a side button over the path input still goes back.
  it("goes back in the history with a side button over a text field", () => {
    const { store } = renderReader(withHistory(1));
    const input = document.createElement("input");
    document.body.appendChild(input);

    fireEvent.mouseDown(input, { button: 3 });

    expect(store.getState().reader.historyIndex).toBe(0);
    input.remove();
  });

  it("ignores the side buttons while the bookshelf view is active", () => {
    const preloadedState = withHistory(1);
    preloadedState.view.activeView = "bookshelf";
    const { store } = renderReader(preloadedState);

    expect(fireEvent.mouseDown(document.body, { button: 3 })).toBe(true);
    expect(fireEvent.mouseUp(document.body, { button: 3 })).toBe(true);

    expect(store.getState().reader.historyIndex).toBe(1);
  });
});

let dispatchInput: ReaderInputApi["dispatchInput"];

/** Hands the provider's dispatcher to the test, as the reading area's receivers get it. */
const ClickProbe = () => {
  dispatchInput = useReaderInput().dispatchInput;
  return null;
};

describe("ReaderInputProvider: clicks", () => {
  /** A novel read in `direction` with the default or "By side" clicks, in a 100px-wide reading area. */
  const renderClicks = (clicks: "anywhere" | "bySide", direction: "ltr" | "rtl") => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.isNovel = true;
    preloadedState.reader.novelDirection = direction;
    if (clicks === "bySide") {
      preloadedState.settings.shortcuts.reader = BY_SIDE_READER_SHORTCUTS;
    }
    const actions = makeActions();
    const store = createTestStore(preloadedState);
    const Wrapper = createTestWrapper({ store });
    const view = render(
      <Wrapper>
        <ReaderInputProvider>
          <TestReader actions={actions} testId="reading-area" />
          <ClickProbe />
        </ReaderInputProvider>
      </Wrapper>,
    );
    vi.spyOn(view.getByTestId("reading-area"), "getBoundingClientRect").mockReturnValue({
      left: 0,
      width: 100,
    } as DOMRect);
    return { store, actions };
  };

  const clickAt = (clientX: number, button: "left" | "right" = "left") => {
    act(() => {
      dispatchInput({
        kind: "click",
        button,
        event: new MouseEvent(button === "left" ? "click" : "contextmenu", { cancelable: true }),
        at: { clientX, clientY: 0 },
      });
    });
  };

  it("turns a left click by the half of the reading area it lands in", () => {
    const { actions } = renderClicks("bySide", "rtl");

    clickAt(20);
    expect(actions.nextPage).toHaveBeenCalledTimes(1);
    expect(actions.previousPage).not.toHaveBeenCalled();

    clickAt(80);
    expect(actions.previousPage).toHaveBeenCalledTimes(1);
    expect(actions.nextPage).toHaveBeenCalledTimes(1);
  });

  it("flips the halves when the direction changes while reading", () => {
    const { actions, store } = renderClicks("bySide", "rtl");

    act(() => {
      store.dispatch(setNovelDirection("ltr"));
    });
    clickAt(20);

    expect(actions.previousPage).toHaveBeenCalledTimes(1);
    expect(actions.nextPage).not.toHaveBeenCalled();
  });

  it("applies click bindings changed while reading", async () => {
    mockSettingsCommands();
    const { actions, store } = renderClicks("anywhere", "rtl");

    clickAt(80);
    expect(actions.nextPage).toHaveBeenCalledTimes(1);

    await act(async () => {
      await store.dispatch(
        updateSettings({ key: "shortcuts", value: { reader: BY_SIDE_READER_SHORTCUTS } }),
      );
    });
    clickAt(80);

    expect(actions.previousPage).toHaveBeenCalledTimes(1);
    expect(actions.nextPage).toHaveBeenCalledTimes(1);
  });
});

describe("ReaderInputProvider: while a book opens", () => {
  const loading = (historyIndex = 1) => {
    const preloadedState = withHistory(historyIndex);
    preloadedState.reader.isLoading = true;
    preloadedState.settings.shortcuts.reader.toggleLoupe = ["MouseMiddle"];
    return preloadedState;
  };

  it("turns no page", () => {
    const { moves } = renderReader(loading());
    fireEvent.keyDown(document.body, { key: "ArrowLeft" });
    expect(moves()).toBe(0);
  });

  it("does not toggle the loupe", () => {
    const { actions, getByTestId } = renderReader(loading());
    fireEvent.mouseDown(getByTestId("reading-area"), { button: 1 });
    expect(actions.toggleLoupe).not.toHaveBeenCalled();
  });

  // Guard: the view's own actions do not depend on the reader
  it("still steps through the book history", () => {
    const { store } = renderReader(loading());
    fireEvent.mouseDown(document.body, { button: 3 });
    expect(store.getState().reader.historyIndex).toBe(0);
  });
});

describe("ReaderInputProvider: Space on a button", () => {
  const appendButton = (focusVisible: boolean) => {
    const el = document.createElement("button");
    document.body.appendChild(el);
    onTestFinished(() => el.remove());
    const native = el.matches.bind(el);
    const spy = vi
      .spyOn(el, "matches")
      .mockImplementation((selector) =>
        selector === ":focus-visible" ? focusVisible : native(selector),
      );
    return { el, spy, native };
  };

  const dispatchSpace = (target: EventTarget) => {
    const event = new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    return event;
  };

  it("leaves Space to a button reached with the keyboard", () => {
    const { actions } = renderReader();
    const { el } = appendButton(true);
    el.focus();

    const event = dispatchSpace(el);
    expect(event.defaultPrevented).toBe(false);
    expect(actions.nextPage).not.toHaveBeenCalled();
  });

  it("turns the page on Space after a mouse click, even if :focus-visible flips on keydown", () => {
    const { actions } = renderReader();
    const { el, spy, native } = appendButton(false);

    window.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    el.focus();
    // Simulate Chromium flipping :focus-visible to true on a subsequent non-modifier keydown.
    spy.mockImplementation((selector) => (selector === ":focus-visible" ? true : native(selector)));

    const first = dispatchSpace(el);
    expect(first.defaultPrevented).toBe(true);
    expect(actions.nextPage).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(el, { key: "ArrowDown" });
    const second = dispatchSpace(el);
    expect(second.defaultPrevented).toBe(true);
    expect(actions.nextPage).toHaveBeenCalledTimes(3);
  });

  it("keeps Space turning pages after a mouse click when focusVisibleShim is installed", () => {
    const nativeMatches = Element.prototype.matches;
    Element.prototype.matches = function (this: Element, selector: string): boolean {
      return selector === ":focus-visible" ? false : nativeMatches.call(this, selector);
    } as Element["matches"];
    const cleanupShim = installFocusVisibleShim();
    onTestFinished(() => {
      cleanupShim();
      Element.prototype.matches = nativeMatches;
    });

    const { actions } = renderReader();
    const first = document.createElement("button");
    const second = document.createElement("button");
    document.body.append(first, second);
    onTestFinished(() => {
      first.remove();
      second.remove();
    });

    // Mouse click focuses `first` under pointer modality.
    window.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    first.focus();
    // On Space, focusVisibleShim's capture keydown flips modality to "keyboard" before the reader
    // runs, yet `first` was clicked rather than reached with the keyboard.
    const afterClick1 = dispatchSpace(first);
    const afterClick2 = dispatchSpace(first);
    expect(afterClick1.defaultPrevented).toBe(true);
    expect(afterClick2.defaultPrevented).toBe(true);
    expect(actions.nextPage).toHaveBeenCalledTimes(2);

    // Tabbing to `second` focuses it under keyboard modality, so Space now presses `second`.
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    second.focus();
    const onKeyboardFocused = dispatchSpace(second);
    expect(onKeyboardFocused.defaultPrevented).toBe(false);
    expect(actions.nextPage).toHaveBeenCalledTimes(2);
  });

  it("turns the page on Space after clicking a button that was already keyboard-focused", () => {
    const { actions } = renderReader();
    const { el } = appendButton(true);
    el.focus();

    // Clicking the already-focused button fires pointerdown without another focusin.
    window.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    const event = dispatchSpace(el);
    expect(event.defaultPrevented).toBe(true);
    expect(actions.nextPage).toHaveBeenCalledTimes(1);
  });

  it("turns the page on Space after a keyboard-focused button loses focus", () => {
    const { actions } = renderReader();
    const { el } = appendButton(true);
    el.focus();
    el.blur();

    const event = dispatchSpace(document.body);
    expect(event.defaultPrevented).toBe(true);
    expect(actions.nextPage).toHaveBeenCalledTimes(1);
  });

  it("yields Space to a keyboard-focused button even when Space toggles the loupe", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.shortcuts.reader.toggleLoupe = ["Space"];
    preloadedState.settings.shortcuts.reader.nextPage = ["PageDown", "ArrowDown"];
    const { actions } = renderReader(preloadedState);
    const { el } = appendButton(true);
    el.focus();

    const onButton = dispatchSpace(el);
    expect(onButton.defaultPrevented).toBe(false);
    expect(actions.toggleLoupe).not.toHaveBeenCalled();

    el.blur();
    const onBody = dispatchSpace(document.body);
    expect(onBody.defaultPrevented).toBe(true);
    expect(actions.toggleLoupe).toHaveBeenCalledTimes(1);
  });

  it("leaves Space to a button already keyboard-focused when the reader mounts", () => {
    const { el } = appendButton(true);
    el.focus();
    const { actions } = renderReader();

    const event = dispatchSpace(el);
    expect(event.defaultPrevented).toBe(false);
    expect(actions.nextPage).not.toHaveBeenCalled();
  });

  it("clears stale keyboard focus across a view switch away from and back to the reader", () => {
    const { actions, store } = renderReader();
    const { el, spy, native } = appendButton(true);
    el.focus();

    // Leave the reader view; the button no longer matches :focus-visible while away.
    act(() => {
      store.dispatch(setActiveView("bookshelf"));
    });
    spy.mockImplementation((selector) =>
      selector === ":focus-visible" ? false : native(selector),
    );
    act(() => {
      store.dispatch(setActiveView("reader"));
    });

    const event = dispatchSpace(el);
    expect(event.defaultPrevented).toBe(true);
    expect(actions.nextPage).toHaveBeenCalledTimes(1);
  });

  it("blurs a keyboard-focused button pressed with the primary pointer button", () => {
    renderReader();
    const { el } = appendButton(true);
    el.focus();

    el.dispatchEvent(new PointerEvent("pointerdown", { button: 0, bubbles: true }));

    expect(document.activeElement).not.toBe(el);
  });

  it("blurs a keyboard-focused button pressed with another pointer button and returns Space to the reader", () => {
    const { actions } = renderReader();
    const { el } = appendButton(true);
    el.focus();

    el.dispatchEvent(new PointerEvent("pointerdown", { button: 2, bubbles: true }));

    expect(document.activeElement).not.toBe(el);
    const event = dispatchSpace(document.body);
    expect(event.defaultPrevented).toBe(true);
    expect(actions.nextPage).toHaveBeenCalledTimes(1);
  });

  it("blurs a keyboard-focused button when the pointer is pressed elsewhere and returns Space to the reader", () => {
    const { actions } = renderReader();
    const { el } = appendButton(true);
    el.focus();

    document.body.dispatchEvent(new PointerEvent("pointerdown", { button: 0, bubbles: true }));

    expect(document.activeElement).not.toBe(el);
    const event = dispatchSpace(document.body);
    expect(event.defaultPrevented).toBe(true);
    expect(actions.nextPage).toHaveBeenCalledTimes(1);
  });

  it("clears MUI's keyboard highlight on a keyboard-focused button that is clicked", async () => {
    const actions = makeActions();
    const store = createTestStore(createBasePreloadedState());
    const Wrapper = createTestWrapper({ store });
    const { getByRole } = render(
      <Wrapper>
        <ReaderInputProvider>
          <TestReader actions={actions} testId="reading-area" />
          <IconButton aria-label="action">x</IconButton>
        </ReaderInputProvider>
      </Wrapper>,
    );
    const button = getByRole("button", { name: "action" });
    const native = button.matches.bind(button);
    const spy = vi
      .spyOn(button, "matches")
      .mockImplementation((selector) => (selector === ":focus-visible" ? true : native(selector)));

    await act(async () => {
      button.focus();
    });
    expect(button).toHaveClass("Mui-focusVisible");

    spy.mockImplementation((selector) =>
      selector === ":focus-visible" ? false : native(selector),
    );
    await act(async () => {
      button.dispatchEvent(new PointerEvent("pointerdown", { button: 0, bubbles: true }));
      button.focus();
    });
    expect(button).not.toHaveClass("Mui-focusVisible");

    await act(async () => {
      dispatchSpace(button);
      button.dispatchEvent(new KeyboardEvent("keyup", { key: " ", bubbles: true }));
    });
    expect(actions.nextPage).toHaveBeenCalledTimes(1);
    expect(button).not.toHaveClass("Mui-focusVisible");
  });
});
