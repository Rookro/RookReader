import { isAbsolute, join } from "@tauri-apps/api/path";
import { WebviewWindow } from "@tauri-apps/api/webviewWindow";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../bindings/api";
import { createMockBookmark, createMockBookWithState } from "../../../test/factories";
import {
  createBasePreloadedState,
  mockSettingsCommands,
  renderWithProviders,
} from "../../../test/utils";
import { ErrorCode } from "../../../types/Error";
import * as WindowOpener from "../../../utils/WindowOpener";
import * as SettingsReducer from "../../Settings/slice";
import { useRegisterSidePanel } from "../../SidePane/SidePaneFocusContext";
import { ReaderInputProvider } from "../input/ReaderInputContext";
import { bookPathOpened, type ReaderState, setNovelLocation } from "../slice";
import ReaderToolbar from "./ReaderToolbar";

const DummySidePanel = () => {
  const panelRef = useRef<HTMLDivElement>(null);
  useRegisterSidePanel(() => panelRef.current?.focus(), true);
  return <div ref={panelRef} tabIndex={-1} data-side-pane="" data-testid="dummy-side-panel" />;
};

describe("ReaderToolbar", () => {
  const user = userEvent.setup();

  beforeEach(() => {
    vi.clearAllMocks();
    mockSettingsCommands();
    vi.spyOn(SettingsReducer, "updateSettings");
  });

  describe("shortcut hints", () => {
    const withGlobal = (global: Record<string, string[]>) => {
      const state = createBasePreloadedState();
      state.settings.shortcuts.global = global;
      return state;
    };

    it("move-to-bookshelf tooltip and aria-keyshortcuts follow toggleReaderBookshelf", async () => {
      const first = renderWithProviders(<ReaderToolbar />, {
        preloadedState: withGlobal({ toggleReaderBookshelf: ["K"] }),
      });
      const button = screen.getByRole("button", { name: "library" });
      expect(button).toHaveAttribute("aria-keyshortcuts", "K");
      await user.hover(button);
      expect(await screen.findByRole("tooltip")).toHaveTextContent("Move to Bookshelf (K)");
      first.unmount();

      renderWithProviders(<ReaderToolbar />, {
        preloadedState: withGlobal({ toggleReaderBookshelf: [] }),
      });
      const unbound = screen.getByRole("button", { name: "library" });
      expect(unbound).not.toHaveAttribute("aria-keyshortcuts");
      await user.hover(unbound);
      expect(await screen.findByRole("tooltip")).toHaveTextContent(/^Move to Bookshelf$/);
    });

    it("settings button aria-keyshortcuts follows openSettings", () => {
      const first = renderWithProviders(<ReaderToolbar />);
      expect(screen.getByRole("button", { name: "settings" })).toHaveAttribute(
        "aria-keyshortcuts",
        "Control+,",
      );
      first.unmount();

      renderWithProviders(<ReaderToolbar />, {
        preloadedState: withGlobal({ openSettings: ["MouseBack"] }),
      });
      expect(screen.getByRole("button", { name: "settings" })).not.toHaveAttribute(
        "aria-keyshortcuts",
      );
    });

    /** A comic open mid-history with its bookmarks loaded, so every button is enabled. */
    const enabledState = () => {
      const state = createBasePreloadedState();
      state.reader.history = ["/path/1", "/path/2", "/path/3"];
      state.reader.historyIndex = 1;
      state.reader.book = createMockBookWithState({ id: 42 });
      state.reader.entries = ["p1", "p2"];
      state.reader.readingDirection = "rtl";
      state.bookmark = {
        bookId: 42,
        bookmarks: [],
        status: "succeeded",
        pendingAdds: [],
        changeCount: 0,
      };
      state.settings.reader.comic.enableSpread = true;
      return state;
    };

    it.each([
      ["back", "Back (Mouse Back)"],
      ["forward", "Forward (Mouse Forward)"],
      ["toggle-bookmark", "Add bookmark (B)"],
      ["toggle-two-paged", "Toggle two-page spread (S)"],
      ["shift-spread", "Shift the spread pairing by one page (Shift+S)"],
      ["toggle-direction", "Switch to left-to-right (D)"],
      ["settings", "Settings (Ctrl+,)"],
    ])("the %s tooltip names its command's first binding", async (ariaLabel, tooltip) => {
      renderWithProviders(<ReaderToolbar />, { preloadedState: enabledState() });
      await user.hover(screen.getByRole("button", { name: ariaLabel }));

      expect((await screen.findByRole("tooltip")).textContent).toBe(tooltip);
    });

    it.each([
      ["toggle-bookmark", "B"],
      ["toggle-two-paged", "S"],
      ["shift-spread", "Shift+S"],
      ["toggle-direction", "D"],
    ])("the enabled %s button has aria-keyshortcuts %s", (ariaLabel, keys) => {
      renderWithProviders(<ReaderToolbar />, { preloadedState: enabledState() });

      expect(screen.getByRole("button", { name: ariaLabel })).toHaveAttribute(
        "aria-keyshortcuts",
        keys,
      );
    });

    it("history buttons get aria-keyshortcuts only from a keyboard binding", () => {
      const first = renderWithProviders(<ReaderToolbar />, { preloadedState: enabledState() });
      expect(screen.getByRole("button", { name: "back" })).not.toHaveAttribute("aria-keyshortcuts");
      first.unmount();

      const state = enabledState();
      state.settings.shortcuts.reader = {
        historyBack: ["Alt+ArrowLeft"],
        historyForward: ["Alt+ArrowRight"],
      };
      renderWithProviders(<ReaderToolbar />, { preloadedState: state });
      expect(screen.getByRole("button", { name: "back" })).toHaveAttribute(
        "aria-keyshortcuts",
        "Alt+ArrowLeft",
      );
      expect(screen.getByRole("button", { name: "forward" })).toHaveAttribute(
        "aria-keyshortcuts",
        "Alt+ArrowRight",
      );
    });

    it("a disabled button has no aria-keyshortcuts and its wrapper no name", async () => {
      const state = createBasePreloadedState();
      state.settings.shortcuts.reader = { historyBack: ["Alt+J"], historyForward: ["Alt+K"] };
      state.settings.reader.comic.enableSpread = false;
      renderWithProviders(<ReaderToolbar />, { preloadedState: state });

      for (const name of ["back", "forward", "toggle-bookmark", "shift-spread"]) {
        const button = screen.getByRole("button", { name });
        expect(button).toBeDisabled();
        expect(button).not.toHaveAttribute("aria-keyshortcuts");
        expect(button.parentElement).not.toHaveAttribute("aria-label");
      }
      // The tooltip keeps the key while the button is disabled.
      await user.hover(screen.getByRole("button", { name: "back" }).parentElement as HTMLElement);
      expect((await screen.findByRole("tooltip")).textContent).toBe("Back (Alt+J)");
    });

    it("a novel's spread and direction buttons are disabled and show no key", async () => {
      const state = enabledState();
      state.reader.isNovel = true;
      renderWithProviders(<ReaderToolbar />, { preloadedState: state });

      for (const name of ["toggle-two-paged", "shift-spread", "toggle-direction"]) {
        const button = screen.getByRole("button", { name });
        expect(button).toBeDisabled();
        expect(button).not.toHaveAttribute("aria-keyshortcuts");
        expect(button.parentElement).not.toHaveAttribute("aria-label");
      }

      const toggleSpread = screen.getByRole("button", { name: "toggle-two-paged" });
      await user.hover(toggleSpread.parentElement as HTMLElement);
      expect((await screen.findByRole("tooltip")).textContent).toBe("Toggle two-page spread");
      await user.unhover(toggleSpread.parentElement as HTMLElement);

      const shiftSpread = screen.getByRole("button", { name: "shift-spread" });
      await user.hover(shiftSpread.parentElement as HTMLElement);
      await waitFor(() =>
        expect(screen.getByRole("tooltip").textContent).toBe(
          "Shift the spread pairing by one page",
        ),
      );
      await user.unhover(shiftSpread.parentElement as HTMLElement);

      const direction = screen.getByRole("button", { name: "toggle-direction" });
      await user.hover(direction.parentElement as HTMLElement);
      await waitFor(() =>
        expect(screen.getByRole("tooltip").textContent).toBe(
          "Page direction follows the book's writing mode",
        ),
      );
    });
  });

  it("should dispatch setActiveView('bookshelf') when library button is clicked", async () => {
    const { store } = renderWithProviders(<ReaderToolbar />);

    const libraryButton = screen.getByRole("button", { name: "library" });
    await user.click(libraryButton);

    expect(store.getState().view.activeView).toBe("bookshelf");
  });

  it("tells the bookshelf whether its button was pressed from the keyboard", () => {
    const { store } = renderWithProviders(<ReaderToolbar />);
    const libraryButton = screen.getByRole("button", { name: "library" });

    fireEvent.click(libraryButton, { detail: 0 });
    expect(store.getState().view).toEqual({ activeView: "bookshelf", enteredByKeyboard: true });

    fireEvent.click(libraryButton, { detail: 1 });
    expect(store.getState().view).toEqual({ activeView: "bookshelf", enteredByKeyboard: false });
  });

  it("should dispatch goBackBookHistory when back button is clicked", async () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.history = ["/path/1", "/path/2"];
    preloadedState.reader.historyIndex = 1;
    preloadedState.reader.entries = [];
    preloadedState.reader.index = 0;

    const { store } = renderWithProviders(<ReaderToolbar />, { preloadedState });

    const backButton = screen.getByLabelText("back");
    await user.click(backButton);

    expect(store.getState().reader.historyIndex).toBe(0);
  });

  it("should disable back button if historyIndex <= 0", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.history = ["/path/1"];
    preloadedState.reader.historyIndex = 0;
    preloadedState.reader.entries = [];
    preloadedState.reader.index = 0;

    renderWithProviders(<ReaderToolbar />, { preloadedState });

    const backButton = screen.getByLabelText("back");
    expect(backButton).toBeDisabled();
  });

  it("should toggle isTwoPagedView when button is clicked", async () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.view.activeView = "reader" as const;
    preloadedState.settings.reader.comic.enableSpread = true;

    const { store } = renderWithProviders(<ReaderToolbar />, { preloadedState });

    const toggleButton = screen.getByLabelText("toggle-two-paged");
    await user.click(toggleButton);

    expect(store.getState().settings.reader.comic.enableSpread).toBe(false);
    expect(SettingsReducer.updateSettings).toHaveBeenCalledWith({
      key: "reader",
      value: expect.objectContaining({ comic: expect.objectContaining({ enableSpread: false }) }),
    });
  });

  it("should shift the spread pairing when the button is clicked", async () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.view.activeView = "reader" as const;
    preloadedState.settings.reader.comic.enableSpread = true;
    preloadedState.reader.entries = ["p1", "p2", "p3", "p4"];
    preloadedState.reader.index = 2;

    const { store } = renderWithProviders(<ReaderToolbar />, { preloadedState });

    await user.click(screen.getByLabelText("shift-spread"));

    expect(store.getState().reader.isSpreadShifted).toBe(true);
  });

  it("should reset the spread pairing when it is already shifted", async () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.view.activeView = "reader" as const;
    preloadedState.settings.reader.comic.enableSpread = true;
    preloadedState.reader.entries = ["p1", "p2", "p3"];
    preloadedState.reader.isSpreadShifted = true;

    const { store } = renderWithProviders(<ReaderToolbar />, { preloadedState });

    await user.click(screen.getByLabelText("shift-spread"));

    expect(store.getState().reader.isSpreadShifted).toBe(false);
  });

  it("should disable the shift-spread button when spread mode is off", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.view.activeView = "reader" as const;
    preloadedState.settings.reader.comic.enableSpread = false;
    preloadedState.reader.entries = ["p1", "p2", "p3"];

    renderWithProviders(<ReaderToolbar />, { preloadedState });

    expect(screen.getByLabelText("shift-spread")).toBeDisabled();
  });

  it("should toggle direction when button is clicked", async () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.view.activeView = "reader" as const;
    preloadedState.reader.book = createMockBookWithState({ id: 7 });
    preloadedState.reader.readingDirection = "ltr" as const;

    const { store } = renderWithProviders(<ReaderToolbar />, { preloadedState });

    const directionButton = screen.getByLabelText("toggle-direction");
    await user.click(directionButton);

    await waitFor(() => {
      expect(api.updateReadingDirection).toHaveBeenCalledWith(7, "rtl");
    });
    expect(store.getState().reader.readingDirection).toBe("rtl");
    // The direction belongs to the book; the default that seeds new books stays put.
    expect(SettingsReducer.updateSettings).not.toHaveBeenCalled();
  });

  it("should dispatch goForwardBookHistory when forward button is clicked", async () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.history = ["/path/1", "/path/2"];
    preloadedState.reader.historyIndex = 0;
    preloadedState.reader.entries = [];
    preloadedState.reader.index = 0;

    const { store } = renderWithProviders(<ReaderToolbar />, { preloadedState });

    const forwardButton = screen.getByLabelText("forward");
    await user.click(forwardButton);

    expect(store.getState().reader.historyIndex).toBe(1);
  });

  it("shows the path of a book opened elsewhere", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.history = ["/a.zip"];
    preloadedState.reader.historyIndex = 0;
    const { store } = renderWithProviders(<ReaderToolbar />, { preloadedState });

    act(() => {
      store.dispatch(bookPathOpened({ path: "/b.zip", origin: null }));
    });

    expect(screen.getByLabelText("container-path-input")).toHaveValue("/b.zip");
    expect(screen.getByLabelText("back")).toBeEnabled();
    expect(screen.getByLabelText("forward")).toBeDisabled();
  });

  it("should disable forward button if historyIndex is at the end", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.history = ["/path/1"];
    preloadedState.reader.historyIndex = 0;
    preloadedState.reader.entries = [];
    preloadedState.reader.index = 0;

    renderWithProviders(<ReaderToolbar />, { preloadedState });

    const forwardButton = screen.getByLabelText("forward");
    expect(forwardButton).toBeDisabled();
  });

  it("should toggle direction from rtl to ltr when button is clicked", async () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.view.activeView = "reader" as const;
    preloadedState.reader.book = createMockBookWithState({ id: 7 });
    preloadedState.reader.readingDirection = "rtl" as const;

    const { store } = renderWithProviders(<ReaderToolbar />, { preloadedState });

    const directionButton = screen.getByLabelText("toggle-direction");
    await user.click(directionButton);

    await waitFor(() => {
      expect(api.updateReadingDirection).toHaveBeenCalledWith(7, "ltr");
    });
    expect(store.getState().reader.readingDirection).toBe("ltr");
    expect(SettingsReducer.updateSettings).not.toHaveBeenCalled();
  });

  // A typed path has no shelf or folder behind it, so it must not keep the previous origin
  it("should open the submitted path with no origin", async () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.history = ["/path/old"];
    preloadedState.reader.originHistory = [{ kind: "fileNavigator" }];
    preloadedState.reader.historyIndex = 0;
    preloadedState.reader.origin = { kind: "fileNavigator" };

    const { store } = renderWithProviders(<ReaderToolbar />, { preloadedState });

    const input = screen.getByLabelText("container-path-input");
    await user.clear(input);
    await user.type(input, "/path/new{enter}");

    const { history, historyIndex, origin } = store.getState().reader;
    expect(history[historyIndex]).toBe("/path/new");
    expect(origin).toBeNull();
  });

  it("should trigger form submission on blur", async () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.history = ["/path/old"];
    preloadedState.reader.historyIndex = 0;

    const { store } = renderWithProviders(<ReaderToolbar />, { preloadedState });

    const input = screen.getByLabelText("container-path-input");
    await user.clear(input);
    await user.type(input, "/path/blur");
    await user.tab(); // Trigger blur

    expect(store.getState().reader.history).toContain("/path/blur");
  });

  describe("path box Escape, whitespace, and keyboard leave", () => {
    const stateAtOldPath = () => {
      const preloadedState = createBasePreloadedState();
      preloadedState.reader.history = ["/path/old"];
      preloadedState.reader.historyIndex = 0;
      return preloadedState;
    };

    it("reverts an edited path on Escape, then blurs on the next Escape", async () => {
      const { store } = renderWithProviders(<ReaderToolbar />, {
        preloadedState: stateAtOldPath(),
      });
      const input = screen.getByLabelText("container-path-input");

      await user.type(input, "/half");
      await user.keyboard("{Escape}");
      expect(input).toHaveValue("/path/old");
      expect(input).toHaveFocus();
      expect(store.getState().reader.history).toEqual(["/path/old"]);

      await user.keyboard("{Escape}");
      expect(input).not.toHaveFocus();
      expect(store.getState().reader.history).toEqual(["/path/old"]);
    });

    it("keeps an edited path when Escape ends an IME composition", async () => {
      renderWithProviders(<ReaderToolbar />, { preloadedState: stateAtOldPath() });
      const input = screen.getByLabelText("container-path-input");

      await user.type(input, "/half");
      fireEvent.keyDown(input, { key: "Escape", isComposing: true });
      expect(input).toHaveValue("/path/old/half");
      expect(input).toHaveFocus();

      fireEvent.keyDown(input, { key: "Escape", keyCode: 229 });
      expect(input).toHaveValue("/path/old/half");
      expect(input).toHaveFocus();
    });

    it("ignores whitespace-only path submission and restores the current path", async () => {
      const { store } = renderWithProviders(<ReaderToolbar />, {
        preloadedState: stateAtOldPath(),
      });
      const input = screen.getByLabelText("container-path-input");

      await user.clear(input);
      await user.type(input, "   {Enter}");
      expect(store.getState().reader.history).toEqual(["/path/old"]);
      expect(input).toHaveValue("/path/old");

      await user.clear(input);
      await user.type(input, "   ");
      await user.tab();
      expect(store.getState().reader.history).toEqual(["/path/old"]);
      expect(input).toHaveValue("/path/old");
    });

    it("reverts a half-typed path without opening when F6 moves focus to a registered side panel", async () => {
      const { store } = renderWithProviders(
        <ReaderInputProvider>
          <ReaderToolbar />
          <DummySidePanel />
        </ReaderInputProvider>,
        { preloadedState: stateAtOldPath() },
      );
      const input = screen.getByLabelText("container-path-input");

      await user.type(input, "/half");
      await user.keyboard("{F6}");

      expect(screen.getByTestId("dummy-side-panel")).toHaveFocus();
      expect(input).toHaveValue("/path/old");
      expect(store.getState().reader.history).toEqual(["/path/old"]);
    });
  });

  describe("path box: retrying and full paths", () => {
    const refusal = { context: "open-container", code: ErrorCode.path };
    const origin = { kind: "bookshelf", collectionId: 5 } as const;

    /** The reader at `path`, whose last open failed unless `reader` says otherwise. */
    const renderAt = (path: string, reader: Partial<ReaderState> = {}) => {
      const preloadedState = createBasePreloadedState();
      Object.assign(preloadedState.reader, {
        history: [path],
        historyIndex: 0,
        loadFailed: true,
        origin,
        originHistory: [origin],
        ...reader,
      });
      const { store } = renderWithProviders(<ReaderToolbar />, { preloadedState });
      return { store, input: screen.getByLabelText("container-path-input") };
    };

    const type = async (input: HTMLElement, text: string) => {
      await user.clear(input);
      await user.type(input, text);
    };

    /** Holds the next check of a typed path until the test answers it. */
    const holdCheck = () => {
      let answer: (isFull: boolean) => void = () => {};
      vi.mocked(isAbsolute).mockReturnValueOnce(
        new Promise((resolve) => {
          answer = resolve;
        }),
      );
      return (isFull: boolean) => act(async () => answer(isFull));
    };

    it.each(["/path/old", "books/a.zip"])(
      "retries %s, which failed to open, on Enter and keeps its origin",
      async (path) => {
        const { store, input } = renderAt(path);

        await user.click(input);
        await user.keyboard("{Enter}");

        await waitFor(() => expect(api.openBook).toHaveBeenCalledExactlyOnceWith(path));
        // The page keys do nothing while the box has focus.
        expect(input).not.toHaveFocus();
        expect(store.getState().reader.history).toEqual([path]);
        expect(store.getState().reader.origin).toEqual(origin);
        expect(store.getState().errorNotification.pending).toEqual([]);
      },
    );

    it.each(["{Tab}", "{Escape}"])("does not retry when %s leaves the box", async (key) => {
      const { input } = renderAt("/path/old");

      await user.click(input);
      await user.keyboard(key);

      expect(input).not.toHaveFocus();
      expect(api.openBook).not.toHaveBeenCalled();
    });

    it.each([
      ["open", { loadFailed: false, book: createMockBookWithState({ id: 1 }) }],
      ["loading", { loadFailed: false, isLoading: true }],
    ])("does nothing on Enter while the book is %s", async (_, reader) => {
      const { store, input } = renderAt("/path/old", reader);

      await user.click(input);
      await user.keyboard("{Enter}");

      expect(api.openBook).not.toHaveBeenCalled();
      expect(store.getState().reader.origin).toEqual(origin);
    });

    it("refuses a path that is not full and keeps the text after Enter", async () => {
      const { store, input } = renderAt("/path/old");

      await type(input, "books/a.zip{Enter}");

      await waitFor(() => expect(store.getState().errorNotification.pending).toEqual([refusal]));
      expect(store.getState().reader.history).toEqual(["/path/old"]);
      expect(input).toHaveValue("books/a.zip");
      expect(input).toHaveFocus();
    });

    it("puts the current path back after leaving with a refused path", async () => {
      const { store, input } = renderAt("/path/old");

      await type(input, "books/a.zip");
      await user.tab();

      await waitFor(() => expect(input).toHaveValue("/path/old"));
      expect(store.getState().errorNotification.pending).toEqual([refusal]);
      expect(store.getState().reader.history).toEqual(["/path/old"]);
    });

    it("opens the tidied path", async () => {
      const { store, input } = renderAt("/path/old");
      vi.mocked(join).mockResolvedValueOnce("/path/new");

      await type(input, "/path/x/../new{Enter}");

      await waitFor(() =>
        expect(store.getState().reader.history).toEqual(["/path/old", "/path/new"]),
      );
      expect(store.getState().reader.origin).toBeNull();
    });

    it("puts the current path back when the text tidies to it", async () => {
      const { input } = renderAt("/path/old", { loadFailed: false });
      vi.mocked(join).mockResolvedValueOnce("/path/old");

      await type(input, "/path/./old{Enter}");

      await waitFor(() => expect(input).toHaveValue("/path/old"));
      expect(api.openBook).not.toHaveBeenCalled();
    });

    it("opens a book once when the box is left while its path is checked", async () => {
      const { store, input } = renderAt("/path/old");
      const answer = holdCheck();
      vi.mocked(api.openBook).mockResolvedValueOnce({
        entries: ["p1"],
        isDirectory: false,
        isNovel: false,
        hasPreviews: false,
        book: createMockBookWithState({ id: 1, filePath: "/path/new" }),
        recordError: null,
        historyEpoch: 0,
      });

      await type(input, "/path/new{Enter}");
      await user.tab();
      await answer(true);

      await waitFor(() => expect(api.openBook).toHaveBeenCalledExactlyOnceWith("/path/new"));
      expect(store.getState().reader.history).toEqual(["/path/old", "/path/new"]);
    });

    it("keeps what is typed while a refused path is checked", async () => {
      const { input } = renderAt("/path/old");
      const answer = holdCheck();

      await type(input, "books");
      await user.tab();
      await user.type(input, "/more");
      await answer(false);

      expect(input).toHaveValue("books/more");
    });
  });

  it("should prevent context menu propagation on input", () => {
    renderWithProviders(<ReaderToolbar />);

    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    const stopPropagationSpy = vi.spyOn(event, "stopPropagation");

    screen.getByLabelText("container-path-input").dispatchEvent(event);

    expect(stopPropagationSpy).toHaveBeenCalled();
  });

  it("should open settings window when button is clicked", async () => {
    renderWithProviders(<ReaderToolbar />);

    const settingsButton = screen.getByLabelText("settings");
    await user.click(settingsButton);

    expect(WebviewWindow).toHaveBeenCalledWith("settings", expect.anything());
  });

  it("tells the settings window whether its button was pressed from the keyboard", () => {
    const openSpy = vi.spyOn(WindowOpener, "openSettingsWindow").mockResolvedValue(undefined);
    try {
      renderWithProviders(<ReaderToolbar />);
      const settingsButton = screen.getByLabelText("settings");

      fireEvent.click(settingsButton, { detail: 1 });
      expect(openSpy).toHaveBeenLastCalledWith("Settings", false, "#fff");

      fireEvent.click(settingsButton, { detail: 0 });
      expect(openSpy).toHaveBeenLastCalledWith("Settings", true, "#fff");
    } finally {
      openSpy.mockRestore();
    }
  });

  describe("bookmark toggle", () => {
    /** Builds a state with a book open at `index`, optionally as a novel at `cfi`. */
    const stateWithOpenBook = (options?: {
      index?: number;
      cfi?: string | null;
      isNovel?: boolean;
      entries?: string[];
    }) => {
      const preloadedState = createBasePreloadedState();
      preloadedState.reader.history = ["/path/book.zip"];
      preloadedState.reader.historyIndex = 0;
      preloadedState.reader.book = createMockBookWithState({ id: 42 });
      preloadedState.reader.index = options?.index ?? 3;
      preloadedState.reader.cfi = options?.cfi ?? null;
      preloadedState.reader.isNovel = options?.isNovel ?? false;
      preloadedState.reader.entries = options?.entries ?? ["p1", "p2", "p3", "p4"];
      // The open book's (empty) list, as useBookmarkSync leaves it once loaded.
      preloadedState.bookmark = {
        bookId: 42,
        bookmarks: [],
        status: "succeeded",
        pendingAdds: [],
        changeCount: 0,
      };
      return preloadedState;
    };

    it("should be disabled while no book is open", () => {
      renderWithProviders(<ReaderToolbar />);

      expect(screen.getByLabelText("toggle-bookmark")).toBeDisabled();
    });

    // A list loaded for another book must not make this page look bookmarked
    it("does not show another book's bookmark on the same page", () => {
      const preloadedState = stateWithOpenBook({ index: 3 });
      preloadedState.bookmark = {
        bookId: 7,
        bookmarks: [createMockBookmark({ id: 1, bookId: 7, pageIndex: 3 })],
        status: "succeeded",
        pendingAdds: [],
        changeCount: 0,
      };

      renderWithProviders(<ReaderToolbar />, { preloadedState });

      expect(screen.getByLabelText("toggle-bookmark")).toBeDisabled();
      expect(screen.getByTestId("BookmarkBorderIcon")).toBeInTheDocument();
    });

    // Without the list the page cannot be known to be unbookmarked; a click could duplicate
    it("is disabled when the open book's bookmarks failed to load", () => {
      const preloadedState = stateWithOpenBook();
      preloadedState.bookmark = {
        bookId: 42,
        bookmarks: [],
        status: "failed",
        pendingAdds: [],
        changeCount: 0,
      };

      renderWithProviders(<ReaderToolbar />, { preloadedState });

      expect(screen.getByLabelText("toggle-bookmark")).toBeDisabled();
    });

    it("is disabled while the open book's bookmarks are loading", () => {
      const preloadedState = stateWithOpenBook();
      preloadedState.bookmark = {
        bookId: 42,
        bookmarks: [],
        status: "loading",
        pendingAdds: [],
        changeCount: 0,
      };

      renderWithProviders(<ReaderToolbar />, { preloadedState });

      expect(screen.getByLabelText("toggle-bookmark")).toBeDisabled();
    });

    it("should add a bookmark named after the page number for a comic", async () => {
      const preloadedState = stateWithOpenBook();
      vi.mocked(api.createBookmark).mockResolvedValue(
        createMockBookmark({ id: 1, bookId: 42, pageIndex: 3 }),
      );

      renderWithProviders(<ReaderToolbar />, { preloadedState });
      await user.click(screen.getByLabelText("toggle-bookmark"));

      await waitFor(() => {
        expect(api.createBookmark).toHaveBeenCalledWith(42, "Page 4", 3, null);
      });
    });

    it("should add a bookmark named after the section label for a novel", async () => {
      const preloadedState = stateWithOpenBook({
        index: 1,
        cfi: "epubcfi(/6/8!/4/2/1:0)",
        isNovel: true,
        entries: ["Chapter 1", "Chapter 2"],
      });
      vi.mocked(api.createBookmark).mockResolvedValue(
        createMockBookmark({ id: 1, bookId: 42, pageIndex: 1 }),
      );

      renderWithProviders(<ReaderToolbar />, { preloadedState });
      await user.click(screen.getByLabelText("toggle-bookmark"));

      await waitFor(() => {
        expect(api.createBookmark).toHaveBeenCalledWith(
          42,
          "Chapter 2",
          1,
          "epubcfi(/6/8!/4/2/1:0)",
        );
      });
    });

    it("should remove the bookmark when the current position is already bookmarked", async () => {
      const preloadedState = stateWithOpenBook();
      preloadedState.bookmark.bookmarks = [
        createMockBookmark({ id: 7, bookId: 42, pageIndex: 3, cfi: null }),
      ];

      renderWithProviders(<ReaderToolbar />, { preloadedState });
      await user.click(screen.getByLabelText("toggle-bookmark"));

      await waitFor(() => {
        expect(api.deleteBookmark).toHaveBeenCalledWith(7);
      });
      expect(api.createBookmark).not.toHaveBeenCalled();
    });

    it("should match a novel bookmark by CFI rather than page index", async () => {
      const preloadedState = stateWithOpenBook({
        index: 1,
        cfi: "epubcfi(/6/8!/4/2/1:0)",
        isNovel: true,
        entries: ["Chapter 1", "Chapter 2"],
      });
      // Same section, different position: this is not the current bookmark.
      preloadedState.bookmark.bookmarks = [
        createMockBookmark({ id: 7, bookId: 42, pageIndex: 1, cfi: "epubcfi(/6/8!/4/2/9:0)" }),
      ];
      vi.mocked(api.createBookmark).mockResolvedValue(
        createMockBookmark({ id: 8, bookId: 42, pageIndex: 1 }),
      );

      renderWithProviders(<ReaderToolbar />, { preloadedState });
      await user.click(screen.getByLabelText("toggle-bookmark"));

      await waitFor(() => {
        expect(api.createBookmark).toHaveBeenCalled();
      });
      expect(api.deleteBookmark).not.toHaveBeenCalled();
    });

    it("follows a novel's bookmark by CFI within one section", () => {
      const preloadedState = stateWithOpenBook({
        index: 1,
        cfi: "a",
        isNovel: true,
        entries: ["Chapter 1", "Chapter 2"],
      });
      preloadedState.bookmark.bookmarks = [
        createMockBookmark({ id: 7, bookId: 42, pageIndex: 1, cfi: "a" }),
      ];
      const { store } = renderWithProviders(<ReaderToolbar />, { preloadedState });
      expect(screen.getByTestId("BookmarkIcon")).toBeInTheDocument();

      act(() => {
        store.dispatch(setNovelLocation({ index: 1, cfi: "b" }));
      });
      expect(screen.getByTestId("BookmarkBorderIcon")).toBeInTheDocument();

      act(() => {
        store.dispatch(setNovelLocation({ index: 1, cfi: "a" }));
      });
      expect(screen.getByTestId("BookmarkIcon")).toBeInTheDocument();
    });

    it("is disabled for a novel until a CFI is reported, then enables", () => {
      const preloadedState = stateWithOpenBook({
        index: 0,
        cfi: null,
        isNovel: true,
        entries: ["Chapter 1"],
      });
      const { store } = renderWithProviders(<ReaderToolbar />, { preloadedState });

      const button = screen.getByLabelText("toggle-bookmark");
      expect(button).toBeDisabled();
      expect(button).not.toHaveAttribute("aria-keyshortcuts");

      act(() => {
        store.dispatch(setNovelLocation({ index: 0, cfi: "epubcfi(/6/2)" }));
      });
      expect(button).toBeEnabled();
      expect(button).toHaveAttribute("aria-keyshortcuts", "B");
    });
  });

  describe("icons", () => {
    it.each([
      ["rtl", "ReadingDirection-rtl"],
      ["ltr", "ReadingDirection-ltr"],
    ])("should show the %s reading-direction icon", (direction, testId) => {
      const preloadedState = createBasePreloadedState();
      preloadedState.reader.readingDirection = direction as "rtl" | "ltr";

      renderWithProviders(<ReaderToolbar />, { preloadedState });

      expect(screen.getByTestId(testId)).toBeInTheDocument();
    });
  });

  describe("novel direction", () => {
    // A novel's page order comes from its writing mode, so the toolbar reports it and
    // offers no switch; the comic setting is deliberately the opposite in each case.
    it.each([
      ["rtl", "ltr", "ReadingDirection-rtl"],
      ["ltr", "rtl", "ReadingDirection-ltr"],
    ])(
      "should show the detected %s direction and disable the button",
      (novelDirection, comicDirection, testId) => {
        const preloadedState = createBasePreloadedState();
        preloadedState.reader.isNovel = true;
        preloadedState.reader.novelDirection = novelDirection as "rtl" | "ltr";
        preloadedState.reader.readingDirection = comicDirection as "rtl" | "ltr";

        renderWithProviders(<ReaderToolbar />, { preloadedState });

        expect(screen.getByTestId(testId)).toBeInTheDocument();
        expect(screen.getByLabelText("toggle-direction")).toBeDisabled();
      },
    );

    it("should fall back to rtl before the novel's writing mode is detected", () => {
      const preloadedState = createBasePreloadedState();
      preloadedState.reader.isNovel = true;
      preloadedState.reader.novelDirection = null;
      preloadedState.settings.reader.comic.readingDirection = "ltr";

      renderWithProviders(<ReaderToolbar />, { preloadedState });

      expect(screen.getByTestId("ReadingDirection-rtl")).toBeInTheDocument();
    });

    it("should not change the stored direction when the disabled button is clicked", () => {
      const preloadedState = createBasePreloadedState();
      preloadedState.reader.isNovel = true;
      preloadedState.reader.novelDirection = "rtl";
      preloadedState.reader.book = createMockBookWithState({ id: 7 });
      preloadedState.reader.readingDirection = "ltr";

      const { store } = renderWithProviders(<ReaderToolbar />, { preloadedState });

      // userEvent refuses to click through `pointer-events: none`, so dispatch the
      // event directly to prove a disabled button still runs no handler.
      fireEvent.click(screen.getByLabelText("toggle-direction"));

      expect(api.updateReadingDirection).not.toHaveBeenCalled();
      expect(store.getState().reader.readingDirection).toBe("ltr");
    });

    it("does not toggle spread or shift spread when the disabled novel buttons are clicked", () => {
      const preloadedState = createBasePreloadedState();
      preloadedState.reader.isNovel = true;
      preloadedState.reader.book = createMockBookWithState({ id: 7 });
      preloadedState.reader.isSpreadShifted = false;
      preloadedState.settings.reader.comic.enableSpread = true;

      const { store } = renderWithProviders(<ReaderToolbar />, { preloadedState });

      fireEvent.click(screen.getByLabelText("toggle-two-paged"));
      fireEvent.click(screen.getByLabelText("shift-spread"));

      expect(SettingsReducer.updateSettings).not.toHaveBeenCalled();
      expect(api.updateSpreadShift).not.toHaveBeenCalled();
      expect(store.getState().settings.reader.comic.enableSpread).toBe(true);
      expect(store.getState().reader.isSpreadShifted).toBe(false);
    });
  });

  describe("tooltips", () => {
    it.each([
      ["rtl", "Switch to left-to-right"],
      ["ltr", "Switch to right-to-left"],
    ])("should offer the opposite direction when reading %s", async (direction, tooltip) => {
      const preloadedState = createBasePreloadedState();
      preloadedState.reader.readingDirection = direction as "rtl" | "ltr";

      renderWithProviders(<ReaderToolbar />, { preloadedState });
      await user.hover(screen.getByLabelText("toggle-direction"));

      expect(await screen.findByRole("tooltip")).toHaveTextContent(tooltip);
    });

    it.each([
      ["back", "Back"],
      ["forward", "Forward"],
      ["toggle-two-paged", "Toggle two-page spread"],
      ["settings", "Settings"],
    ])("should describe the %s button on hover", async (ariaLabel, tooltip) => {
      // Sit in the middle of the history so both back and forward stay enabled;
      // a disabled button has pointer-events: none and cannot be hovered.
      const preloadedState = createBasePreloadedState();
      preloadedState.reader.history = ["/path/1", "/path/2", "/path/3"];
      preloadedState.reader.historyIndex = 1;

      renderWithProviders(<ReaderToolbar />, { preloadedState });
      await user.hover(screen.getByLabelText(ariaLabel));

      expect(await screen.findByRole("tooltip")).toHaveTextContent(tooltip);
    });
  });
});
