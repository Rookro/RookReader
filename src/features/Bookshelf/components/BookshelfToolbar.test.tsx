import { open } from "@tauri-apps/plugin-dialog";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../bindings/api";
import i18n from "../../../i18n/config";
import {
  createMockBookshelfActions,
  createMockBookWithState,
  createMockCollection,
} from "../../../test/factories";
import {
  createBasePreloadedState,
  mockSettingsCommands,
  renderWithProviders,
} from "../../../test/utils";
import { openSettingsWindow } from "../../../utils/WindowOpener";
import { fullscreenChanged } from "../../MainView/slice";
import { setSettings } from "../../Settings/slice";
import { BookshelfActionsContext } from "./BookshelfActionsContext";
import BookshelfToolbar from "./BookshelfToolbar";

const { requestGridFocus, goToReadingBook } = vi.hoisted(() => ({
  requestGridFocus: vi.fn(),
  goToReadingBook: vi.fn(),
}));
vi.mock("../BookshelfKeyboardContext", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../BookshelfKeyboardContext")>();
  return {
    ...actual,
    useBookshelfKeyboard: () => ({
      isKeyboardInUse: false,
      registerArea: () => () => {},
      focusArea: vi.fn(),
      requestGridFocus,
      goToReadingBook,
      onUserInput: () => () => {},
      visitMemory: { current: { lastSeenReadingBookId: undefined, focusedItemKey: null } },
    }),
  };
});

// Mock WindowOpener
vi.mock("../../../utils/WindowOpener", () => ({
  openSettingsWindow: vi.fn(),
}));

type DragDropHandlers = Parameters<
  typeof import("../../../hooks/useDragDropEvent").useDragDropEvent
>[0];

const { listeners } = vi.hoisted(() => ({ listeners: new Set<DragDropHandlers>() }));

vi.mock("../../../hooks/useDragDropEvent", async () => {
  const { useEffect } = await import("react");
  return {
    useDragDropEvent: (handlers: DragDropHandlers) => {
      useEffect(() => {
        if (handlers.enabled === false) return;
        listeners.add(handlers);
        return () => {
          listeners.delete(handlers);
        };
      }, [handlers]);
    },
  };
});

/** Sends a drag-drop event to every listener, like the window does. */
const windowEvent = (type: "over" | "drop" | "leave", paths: string[] = []) =>
  act(() => {
    for (const handlers of listeners) {
      if (type === "over") handlers.onDrag?.();
      if (type === "drop") handlers.onDrop?.(paths);
      if (type === "leave") handlers.onLeave?.();
    }
  });

/** Holds the state of the Add books dialog, as the grid does. */
function ToolbarWithDialog() {
  const [isAddBooksOpen, setIsAddBooksOpen] = useState(false);
  return (
    <BookshelfToolbar isAddBooksOpen={isAddBooksOpen} onAddBooksOpenChange={setIsAddBooksOpen} />
  );
}

describe("BookshelfToolbar", () => {
  const user = userEvent.setup();
  const mockActions = createMockBookshelfActions();
  // The toolbar opens grid-hosted dialogs through the actions context.
  const navigationBar = (
    <BookshelfActionsContext.Provider value={mockActions}>
      <ToolbarWithDialog />
    </BookshelfActionsContext.Provider>
  );

  const inSeries = () => {
    const state = createBasePreloadedState();
    state.series = {
      series: [{ id: 1, name: "Selected Series", createdAt: "2026-03-01T15:30:00Z" }],
      selectedId: 1,
      status: "idle",
    };
    return state;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockSettingsCommands();
  });

  // Verify that the search input field is displayed and state is updated based on input
  it("should render search input and handle text changes", async () => {
    const { store } = renderWithProviders(navigationBar);

    // Search by localized placeholder text
    const searchInput = screen.getByPlaceholderText(i18n.t("bookshelf.search-placeholder"));
    expect(searchInput).toBeInTheDocument();

    await user.type(searchInput, "test query");

    expect(store.getState().collection.searchText).toBe("test query");
  });

  it("should reflect searchText from state", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.collection.searchText = "initial search";

    renderWithProviders(navigationBar, { preloadedState });

    const searchInput = screen.getByPlaceholderText(
      i18n.t("bookshelf.search-placeholder"),
    ) as HTMLInputElement;
    expect(searchInput.value).toBe("initial search");
  });

  it("offers the order of the last reading besides those of the File Navigator", async () => {
    const { store } = renderWithProviders(navigationBar);
    await user.click(screen.getByRole("combobox"));

    const options = screen.getAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual([
      "Name (A→Z)",
      "Name (Z→A)",
      "Date (Oldest first)",
      "Date (Newest first)",
      "Recently read",
    ]);
    expect(within(options[4]).getByTestId("HistoryIcon")).toBeInTheDocument();

    await user.click(options[4]);
    expect(store.getState().settings.bookshelf.sortOrder).toBe("last_read_desc");
  });

  // Verify that the sort order selection change is correctly reflected in the state
  it("should handle sort order change", async () => {
    const { store } = renderWithProviders(navigationBar);

    // Initially should be name_asc (default)
    expect(store.getState().settings.bookshelf.sortOrder).toBe("name_asc");

    const select = screen.getByRole("combobox");
    await user.click(select);

    // Search by localized option name
    const option = screen.getByRole("option", { name: i18n.t("bookshelf.sort.name-desc") });
    await user.click(option);

    expect(store.getState().settings.bookshelf.sortOrder).toBe("name_desc");
  });

  // Verify that the settings window is opened when the settings button is clicked
  it("should open settings window when button is clicked", async () => {
    renderWithProviders(navigationBar);

    const settingsButton = screen.getByRole("button", {
      name: /settings/i,
    });
    await user.click(settingsButton);

    expect(openSettingsWindow).toHaveBeenCalled();
  });

  it("tells the settings window whether its button was pressed from the keyboard", () => {
    renderWithProviders(navigationBar);
    const settingsButton = screen.getByRole("button", { name: /settings/i });

    fireEvent.click(settingsButton, { detail: 1 });
    expect(openSettingsWindow).toHaveBeenLastCalledWith("Settings", false, "#fff");

    fireEvent.click(settingsButton, { detail: 0 });
    expect(openSettingsWindow).toHaveBeenLastCalledWith("Settings", true, "#fff");
  });

  it("has a way out of full screen, and no button for it in a window", () => {
    const { store } = renderWithProviders(navigationBar);
    expect(screen.queryByTestId("toggle-fullscreen")).not.toBeInTheDocument();

    act(() => {
      store.dispatch(fullscreenChanged(true));
    });
    expect(screen.getByRole("button", { name: "Exit full screen" })).toBeInTheDocument();
  });

  it("settings button aria-keyshortcuts follows openSettings", () => {
    const first = renderWithProviders(navigationBar);
    expect(screen.getByRole("button", { name: /settings/i })).toHaveAttribute(
      "aria-keyshortcuts",
      "Control+,",
    );
    first.unmount();

    const preloadedState = createBasePreloadedState();
    preloadedState.settings.shortcuts.global = { openSettings: [] };
    renderWithProviders(navigationBar, { preloadedState });
    expect(screen.getByRole("button", { name: /settings/i })).not.toHaveAttribute(
      "aria-keyshortcuts",
    );
  });

  it("settings tooltip names openSettings' first binding", async () => {
    renderWithProviders(navigationBar);
    await user.hover(screen.getByRole("button", { name: /settings/i }));
    expect((await screen.findByRole("tooltip")).textContent).toBe("Settings (Ctrl+,)");
  });

  // Verify that the book addition dialog is displayed when the add button is clicked
  it("should open add book dialog when add button is clicked", async () => {
    renderWithProviders(navigationBar);

    const addButton = screen.getByText(i18n.t("bookshelf.add-books"));
    await user.click(addButton);

    // Check if dialog title is present
    expect(
      screen.getByRole("dialog", { name: i18n.t("bookshelf.book-addition.title") }),
    ).toBeInTheDocument();
  });

  it("should render breadcrumbs when a series is selected", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.series = {
      series: [{ id: 1, name: "Selected Series", createdAt: "2026-03-01T15:30:00Z" }],
      selectedId: 1,
      status: "idle",
    };

    renderWithProviders(navigationBar, { preloadedState });

    expect(screen.getByText(i18n.t("bookshelf.title"))).toBeInTheDocument();
    expect(screen.getByText("Selected Series")).toBeInTheDocument();
  });

  it("should render breadcrumbs in the row of the grid size buttons, below the search box", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.series = {
      series: [{ id: 1, name: "Selected Series", createdAt: "2026-03-01T15:30:00Z" }],
      selectedId: 1,
      status: "idle",
    };

    renderWithProviders(navigationBar, { preloadedState });

    const breadcrumbRow = screen
      .getByRole("navigation", { name: i18n.t("bookshelf.breadcrumb-label") })
      .closest(".MuiToolbar-root");
    const sizeRow = screen
      .getByRole("group", { name: i18n.t("bookshelf.grid-size-change") })
      .closest(".MuiToolbar-root");
    const searchRow = screen
      .getByPlaceholderText(i18n.t("bookshelf.search-placeholder"))
      .closest(".MuiToolbar-root");

    expect(breadcrumbRow).not.toBeNull();
    expect(breadcrumbRow).toBe(sizeRow);
    expect(breadcrumbRow).not.toBe(searchRow);
  });

  it("should clear selected series when 'Bookshelf' link is clicked", async () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.series = {
      series: [{ id: 1, name: "Selected Series", createdAt: "2026-03-01T15:30:00Z" }],
      selectedId: 1,
      status: "idle",
    };

    const { store } = renderWithProviders(navigationBar, { preloadedState });

    const bookshelfLink = screen.getByText(i18n.t("bookshelf.title"));
    await user.click(bookshelfLink);

    expect(store.getState().series.selectedId).toBeNull();
  });

  it("an open series shows its name with Rename Series, and Edit order beside the size", () => {
    renderWithProviders(navigationBar, { preloadedState: inSeries() });

    const breadcrumb = screen.getByRole("navigation", {
      name: i18n.t("bookshelf.breadcrumb-label"),
    });
    const row = breadcrumb.closest(".MuiToolbar-root") as HTMLElement;
    expect(within(breadcrumb).getByText("Selected Series")).toBeInTheDocument();
    expect(
      within(row)
        .getAllByRole("button")
        .slice(0, 4)
        .map((button) => button.getAttribute("aria-label") ?? button.textContent),
    ).toEqual(["Bookshelves", "Rename Series", "Edit order", "Grid size: Small"]);
  });

  it("the open series' whole name is in a tooltip", async () => {
    renderWithProviders(navigationBar, { preloadedState: inSeries() });
    await user.hover(screen.getByText("Selected Series"));
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Selected Series");
  });

  it("a series that is not loaded yet cannot be renamed or reordered", () => {
    const state = inSeries();
    state.series.series = [];
    renderWithProviders(navigationBar, { preloadedState: state });

    expect(
      screen.getByRole("navigation", { name: i18n.t("bookshelf.breadcrumb-label") }),
    ).toHaveTextContent("...");
    expect(screen.queryByRole("button", { name: "Rename Series" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit order" })).not.toBeInTheDocument();
  });

  it("the way back keeps its name, also as a tooltip, where only its icon is shown", async () => {
    renderWithProviders(navigationBar, { preloadedState: inSeries() });
    const back = screen.getByRole("button", { name: i18n.t("bookshelf.title") });
    expect(back).toHaveAttribute("aria-label", i18n.t("bookshelf.title"));
    await user.hover(back);
    expect(await screen.findByRole("tooltip")).toHaveTextContent(i18n.t("bookshelf.title"));
  });

  describe("keyboard", () => {
    const withBooks = () => {
      const state = createBasePreloadedState();
      state.collection = {
        ...state.collection,
        books: [createMockBookWithState({ id: 1, displayName: "A" })],
        status: "succeeded",
      };
      return state;
    };
    const searchBox = () =>
      screen.getByRole("searchbox", { name: i18n.t("bookshelf.search-label") });

    it("Enter in the search box focuses the grid's first item", () => {
      renderWithProviders(navigationBar, { preloadedState: withBooks() });
      const event = fireEvent.keyDown(searchBox(), { key: "Enter" });
      expect(requestGridFocus).toHaveBeenCalledWith(0);
      expect(event).toBe(false);
    });

    it("Enter with nothing listed stays in the search box", () => {
      renderWithProviders(navigationBar);
      fireEvent.keyDown(searchBox(), { key: "Enter" });
      expect(requestGridFocus).not.toHaveBeenCalled();
    });

    it("Enter while composing does nothing", () => {
      renderWithProviders(navigationBar, { preloadedState: withBooks() });
      fireEvent.keyDown(searchBox(), { key: "Enter", isComposing: true });
      fireEvent.keyDown(searchBox(), { key: "Enter", keyCode: 229 });
      expect(requestGridFocus).not.toHaveBeenCalled();
    });

    it("Esc clears the text first, then returns to the grid", () => {
      const state = withBooks();
      state.collection.searchText = "abc";
      const { store } = renderWithProviders(navigationBar, { preloadedState: state });

      expect(fireEvent.keyDown(searchBox(), { key: "Escape" })).toBe(false);
      expect(store.getState().collection.searchText).toBe("");
      expect(requestGridFocus).not.toHaveBeenCalled();

      expect(fireEvent.keyDown(searchBox(), { key: "Escape" })).toBe(false);
      expect(requestGridFocus).toHaveBeenCalledWith();
    });

    it("a held Esc clears the text and stays in the search box", () => {
      const state = withBooks();
      state.collection.searchText = "abc";
      const { store } = renderWithProviders(navigationBar, { preloadedState: state });

      fireEvent.keyDown(searchBox(), { key: "Escape" });
      expect(fireEvent.keyDown(searchBox(), { key: "Escape", repeat: true })).toBe(false);

      expect(store.getState().collection.searchText).toBe("");
      expect(requestGridFocus).not.toHaveBeenCalled();
    });

    it("Enter and Esc with a modifier are left alone", () => {
      const state = withBooks();
      state.collection.searchText = "abc";
      const { store } = renderWithProviders(navigationBar, { preloadedState: state });

      for (const init of [
        { ctrlKey: true },
        { altKey: true },
        { shiftKey: true },
        { metaKey: true },
      ]) {
        expect(fireEvent.keyDown(searchBox(), { key: "Enter", ...init })).toBe(true);
        expect(fireEvent.keyDown(searchBox(), { key: "Escape", ...init })).toBe(true);
      }
      expect(store.getState().collection.searchText).toBe("abc");
      expect(requestGridFocus).not.toHaveBeenCalled();
    });

    it("Esc while composing does nothing", () => {
      const state = withBooks();
      state.collection.searchText = "abc";
      const { store } = renderWithProviders(navigationBar, { preloadedState: state });
      fireEvent.keyDown(searchBox(), { key: "Escape", isComposing: true });
      expect(store.getState().collection.searchText).toBe("abc");
      expect(requestGridFocus).not.toHaveBeenCalled();
    });

    it("the breadcrumb is a button reachable by Tab and leaves the series, focusing the grid", async () => {
      const { store } = renderWithProviders(navigationBar, { preloadedState: inSeries() });
      const back = screen.getByRole("button", { name: i18n.t("bookshelf.title") });
      expect(back.tagName).toBe("BUTTON");
      expect(back).not.toHaveAttribute("tabindex", "-1");

      back.focus();
      await user.keyboard("{Enter}");

      expect(store.getState().series.selectedId).toBeNull();
      expect(requestGridFocus).toHaveBeenCalledWith();
    });

    it("the search box, sort select and settings button have localized names", () => {
      renderWithProviders(navigationBar);
      expect(searchBox()).toBeInTheDocument();
      expect(
        screen.getByRole("combobox", { name: i18n.t("bookshelf.sort.title") }),
      ).toBeInTheDocument();
      expect(screen.getByRole("button", { name: i18n.t("common.settings") })).toBeInTheDocument();
    });
  });

  describe("Go to reading book", () => {
    const withReading = (
      adjust: (state: ReturnType<typeof createBasePreloadedState>) => void = () => {},
    ) => {
      const state = createBasePreloadedState();
      state.reader = {
        ...state.reader,
        book: createMockBookWithState({ id: 5 }),
        isLoading: false,
      };
      adjust(state);
      return state;
    };
    const goButton = () =>
      screen.getByRole("button", { name: i18n.t("bookshelf.go-to-reading-book") });
    const precedes = (a: Element, b: Element) =>
      (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

    it.each([
      ["at the top level", createBasePreloadedState],
      ["in an open series", inSeries],
    ])("keeps its place in the first row %s", (_where, state) => {
      renderWithProviders(navigationBar, { preloadedState: state() });
      const search = screen.getByRole("searchbox");
      const row = search.closest(".MuiToolbar-root") as HTMLElement;
      expect([search, ...within(row).getAllByRole("button")]).toEqual([
        search,
        goButton(),
        screen.getByRole("button", { name: i18n.t("bookshelf.add-books") }),
        screen.getByRole("button", { name: i18n.t("common.settings") }),
      ]);
      expect(precedes(search, goButton())).toBe(true);
    });

    it("keeps its name where only its icon is shown", () => {
      const name = i18n.t("bookshelf.go-to-reading-book");
      const { unmount } = renderWithProviders(navigationBar, { preloadedState: withReading() });
      expect(goButton()).toBeEnabled();
      expect(goButton()).toHaveAttribute("aria-label", name);
      unmount();
      renderWithProviders(navigationBar);
      expect(goButton()).toBeDisabled();
      expect(goButton()).toHaveAttribute("aria-label", name);
    });

    it("is disabled, in place, with no reading book or while it loads", () => {
      const { unmount } = renderWithProviders(navigationBar, {
        preloadedState: withReading((state) => {
          state.reader.book = null;
        }),
      });
      expect(goButton()).toBeDisabled();
      unmount();
      renderWithProviders(navigationBar, {
        preloadedState: withReading((state) => {
          state.reader.isLoading = true;
        }),
      });
      expect(goButton()).toBeDisabled();
    });

    it("has no aria-keyshortcuts while disabled", () => {
      renderWithProviders(navigationBar, {
        preloadedState: withReading((state) => {
          state.reader.book = null;
        }),
      });
      expect(goButton()).toBeDisabled();
      expect(goButton()).not.toHaveAttribute("aria-keyshortcuts");
    });

    it("shows its tooltip while disabled, without naming the wrapper", async () => {
      renderWithProviders(navigationBar, {
        preloadedState: withReading((state) => {
          state.reader.book = null;
        }),
      });
      const wrapper = goButton().parentElement as HTMLElement;
      expect(wrapper).not.toHaveAttribute("aria-label");
      await user.hover(wrapper);
      expect(await screen.findByRole("tooltip")).toHaveTextContent(
        `${i18n.t("bookshelf.go-to-reading-book-tooltip")} (R)`,
      );
    });

    it("go-to-reading-book tooltip and aria follow goToReadingBook", async () => {
      renderWithProviders(navigationBar, {
        preloadedState: withReading((state) => {
          state.settings.shortcuts.bookshelf = { goToReadingBook: ["G"] };
        }),
      });
      expect(goButton()).toHaveAttribute("aria-keyshortcuts", "G");
      await user.hover(goButton().parentElement as HTMLElement);
      expect(await screen.findByRole("tooltip")).toHaveTextContent(
        `${i18n.t("bookshelf.go-to-reading-book-tooltip")} (G)`,
      );
    });

    it("drops the key from the tooltip and aria when goToReadingBook is unbound", async () => {
      renderWithProviders(navigationBar, {
        preloadedState: withReading((state) => {
          state.settings.shortcuts.bookshelf = { goToReadingBook: [] };
        }),
      });
      expect(goButton()).not.toHaveAttribute("aria-keyshortcuts");
      await user.hover(goButton().parentElement as HTMLElement);
      expect(await screen.findByRole("tooltip")).toHaveTextContent(
        new RegExp(`^${i18n.t("bookshelf.go-to-reading-book-tooltip")}$`),
      );
    });

    it("announces R as its shortcut and calls goToReadingBook when clicked", async () => {
      renderWithProviders(navigationBar, { preloadedState: withReading() });
      expect(goButton()).toHaveAttribute("aria-keyshortcuts", "R");
      expect(goButton()).toBeEnabled();
      await user.click(goButton());
      expect(goToReadingBook).toHaveBeenCalledOnce();
    });
  });

  it("hides the sort order but not Add books in an open series", () => {
    renderWithProviders(navigationBar, { preloadedState: inSeries() });

    expect(screen.queryByText(i18n.t("bookshelf.sort.title"))).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: i18n.t("bookshelf.add-books") })).toBeEnabled();
  });

  it("should reflect the stored sort order rather than only its initial value", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.bookshelf.sortOrder = "date_desc";

    renderWithProviders(navigationBar, { preloadedState });

    expect(screen.getByRole("combobox")).toHaveTextContent(i18n.t("bookshelf.sort.date-desc"));
  });

  it("should follow the store when the sort order changes elsewhere", async () => {
    const { store } = renderWithProviders(navigationBar, {
      preloadedState: createBasePreloadedState(),
    });
    expect(screen.getByRole("combobox")).toHaveTextContent(i18n.t("bookshelf.sort.name-asc"));

    // Stands in for the settings window writing a new sort order.
    const settings = store.getState().settings;
    act(() => {
      store.dispatch(
        setSettings({ ...settings, bookshelf: { ...settings.bookshelf, sortOrder: "date_asc" } }),
      );
    });

    await waitFor(() =>
      expect(screen.getByRole("combobox")).toHaveTextContent(i18n.t("bookshelf.sort.date-asc")),
    );
  });

  it.each([
    ["at the top level", createBasePreloadedState],
    ["in an open series", inSeries],
  ])("the grid size buttons save the size %s", async (_where, state) => {
    const { store } = renderWithProviders(navigationBar, { preloadedState: state() });

    await user.click(screen.getByRole("button", { name: "Grid size: Large" }));

    await waitFor(() => expect(store.getState().settings.bookshelf.gridSize).toBe(2));
  });

  describe("dropping books", () => {
    const onBookshelf = (collectionId: number | null = 3) => {
      const preloadedState = createBasePreloadedState();
      preloadedState.view.activeView = "bookshelf";
      preloadedState.collection.collections = [createMockCollection({ id: 3, name: "Manga" })];
      preloadedState.collection.selectedId = collectionId;
      return preloadedState;
    };

    it("adds books dropped on the bookshelf to the collection shown", async () => {
      vi.mocked(api.registerBooks).mockResolvedValue({
        bookIds: [7],
        alreadyPresent: 0,
        failures: [],
      });
      renderWithProviders(navigationBar, { preloadedState: onBookshelf() });

      await windowEvent("drop", ["/a.zip"]);

      await waitFor(() =>
        expect(api.registerBooks).toHaveBeenCalledWith(["/a.zip"], 3, null, expect.anything()),
      );
      expect(await screen.findByText("Added 1 book.")).toBeInTheDocument();
    });

    it("leaves a drop to the Add books dialog while it is open", async () => {
      renderWithProviders(navigationBar, { preloadedState: onBookshelf() });
      await user.click(screen.getByText(i18n.t("bookshelf.add-books")));

      await windowEvent("drop", ["/a.zip"]);

      expect(await screen.findByText("/a.zip")).toBeInTheDocument();
      expect(api.registerBooks).not.toHaveBeenCalled();
    });

    it("shows where a drop goes while something is dragged over the bookshelf", async () => {
      renderWithProviders(navigationBar, { preloadedState: onBookshelf() });

      await windowEvent("over");
      expect(screen.getByText('Drop to add to "Manga"')).toBeInTheDocument();

      await windowEvent("leave");
      expect(screen.queryByText('Drop to add to "Manga"')).not.toBeInTheDocument();
    });

    // The box measures the width for the narrow look, and would hold an absolute child inside it.
    it("the drop overlay lies outside the box around the two rows", async () => {
      renderWithProviders(navigationBar, { preloadedState: onBookshelf() });
      await windowEvent("over");

      const rows = screen
        .getByPlaceholderText(i18n.t("bookshelf.search-placeholder"))
        .closest(".MuiToolbar-root")?.parentElement;
      expect(rows).toContainElement(screen.getByRole("combobox"));
      expect(rows).not.toContainElement(screen.getByText('Drop to add to "Manga"'));
    });

    describe("where the books go", () => {
      const saga = { id: 5, name: "Saga", createdAt: "2026-03-01T15:30:00Z" };
      const withSeries = (series: (typeof saga)[]) => {
        const state = onBookshelf();
        state.series = { series, selectedId: 5, status: "idle" };
        return state;
      };
      const withoutCollections = () => {
        const state = onBookshelf();
        state.collection.collections = [];
        return state;
      };

      it.each([
        ["a collection", onBookshelf(), "Adding to: Manga", 'Drop to add to "Manga"'],
        ["no collection", onBookshelf(null), "Adding to: All Books", 'Drop to add to "All Books"'],
        [
          "an open series",
          withSeries([saga]),
          "Adding to the series: Saga",
          'Drop to add to the series "Saga"',
        ],
        [
          "a collection not loaded yet",
          withoutCollections(),
          "Adding to: ...",
          'Drop to add to "..."',
        ],
        [
          "a series not loaded yet",
          withSeries([]),
          "Adding to the series: ...",
          'Drop to add to the series "..."',
        ],
      ])("is told by the dialog and the overlay with %s", async (_with, state, line, overlay) => {
        renderWithProviders(navigationBar, { preloadedState: state });

        await windowEvent("over");
        expect(screen.getByText(overlay)).toBeInTheDocument();
        await windowEvent("leave");

        await user.click(screen.getByRole("button", { name: i18n.t("bookshelf.add-books") }));
        expect(screen.getByRole("dialog")).toHaveAccessibleDescription(line);
      });

      it("is the open series for files chosen in the dialog too", async () => {
        vi.mocked(open).mockResolvedValue(["C:\\b.zip"]);
        vi.mocked(api.registerBooks).mockResolvedValue({
          bookIds: [7],
          alreadyPresent: 0,
          failures: [],
        });
        renderWithProviders(navigationBar, { preloadedState: withSeries([saga]) });

        await user.click(screen.getByRole("button", { name: i18n.t("bookshelf.add-books") }));
        await user.click(screen.getByRole("button", { name: "Select files" }));
        await user.click(await screen.findByRole("button", { name: "Add" }));

        await waitFor(() =>
          expect(api.registerBooks).toHaveBeenCalledWith(["C:\\b.zip"], 3, 5, expect.anything()),
        );
      });
    });

    it("adds books dropped while a series is open to that series", async () => {
      vi.mocked(api.registerBooks).mockResolvedValue({
        bookIds: [7],
        alreadyPresent: 0,
        failures: [],
      });
      const preloadedState = onBookshelf();
      preloadedState.series = {
        series: [{ id: 5, name: "Saga", createdAt: "2026-03-01T15:30:00Z" }],
        selectedId: 5,
        status: "idle",
      };
      renderWithProviders(navigationBar, { preloadedState });

      await windowEvent("over");
      expect(screen.getByText('Drop to add to the series "Saga"')).toBeInTheDocument();

      await windowEvent("drop", ["/a.zip"]);

      await waitFor(() =>
        expect(api.registerBooks).toHaveBeenCalledWith(["/a.zip"], 3, 5, expect.anything()),
      );
    });
  });
});
