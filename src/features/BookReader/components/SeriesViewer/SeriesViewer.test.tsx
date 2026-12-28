import { act, fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BookWithState } from "../../../../domain/entities";
import { useElementSize } from "../../../../hooks/useElementSize";
import { ViewShownContext } from "../../../../hooks/useViewShown";
import { createMockBookWithState, createMockSeries } from "../../../../test/factories";
import { mockScrollToRow } from "../../../../test/mocks/components";
import { createReaderActionSpies, TestReader } from "../../../../test/readerInput";
import {
  createBasePreloadedState,
  type RootState,
  renderWithProviders,
} from "../../../../test/utils";
import { setSidePane } from "../../../Settings/slice";
import { ReaderInputProvider } from "../../input/ReaderInputContext";
import { fetchOpenSeries } from "../../openSeriesSlice";
import { bookPathOpened, loadBook, openBook } from "../../slice";
import SeriesViewer from "./SeriesViewer";

// jsdom has no layout.
vi.mock("../../../../hooks/useElementSize");
vi.mock("../../slice", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../slice")>();
  // The thunk's own actions, which the slices listen to, stay.
  const spy = vi.fn((payload: unknown) => ({ type: "test/openBook", payload }));
  return { ...actual, openBook: Object.assign(spy, actual.openBook) };
});

const volume = (id: number, overrides?: Partial<BookWithState>) =>
  createMockBookWithState({
    id,
    filePath: `/s/${id}.zip`,
    displayName: `Vol ${id}.zip`,
    seriesId: 5,
    seriesOrder: id,
    ...overrides,
  });

const volumes = (count: number) => Array.from({ length: count }, (_, i) => volume(i + 1));

/** Series 5 "Night Harbor" with `books` loaded and `open` open. */
const stateWith = ({
  books = volumes(3),
  open = books[1] ?? volume(2),
  openSeries,
}: {
  books?: BookWithState[];
  open?: BookWithState;
  openSeries?: Partial<RootState["openSeries"]>;
} = {}) => {
  const state = createBasePreloadedState();
  state.series.series = [createMockSeries({ id: 5, name: "Night Harbor" })];
  state.openSeries = { seriesId: 5, books, status: "succeeded", requestId: null, ...openSeries };
  state.reader = {
    ...state.reader,
    history: [open.filePath],
    originHistory: [{ kind: "bookshelf", collectionId: 4 }],
    historyIndex: 0,
    origin: { kind: "bookshelf", collectionId: 4 },
    book: open,
  };
  return state;
};

/** What a loaded comic brings besides its book. */
const LOADED = {
  entries: ["1.jpg"],
  isDirectory: false,
  isNovel: false,
  hasPreviews: false,
  readingDirection: null,
};

const LOAD_FAILED = "The books of this series could not be loaded.";

describe("SeriesViewer", () => {
  const user = userEvent.setup();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useElementSize).mockReturnValue({ width: 300, height: 360 });
  });

  const render = (preloadedState: Partial<RootState>) =>
    renderWithProviders(<SeriesViewer />, { preloadedState });
  const names = () => screen.queryAllByRole("option").map((row) => row.getAttribute("aria-label"));
  const selected = () => screen.getByRole("option", { selected: true }).getAttribute("aria-label");
  const scrolledTo = (index: number) => ({ align: "smart", behavior: "instant", index });

  /** Opens another volume as the reader does, up to the load. */
  const startLoad = (store: ReturnType<typeof render>["store"], path: string) =>
    act(() => {
      store.dispatch(bookPathOpened({ path, origin: null }));
      store.dispatch(loadBook.pending("load", path));
    });

  describe("header", () => {
    it("shows the title, the name of the series and the place of the open volume", () => {
      render(stateWith());
      expect(screen.getByText("Series")).toBeInTheDocument();
      expect(screen.getByText("Night Harbor")).toBeInTheDocument();
      expect(screen.getByText("2 / 3")).toHaveAttribute("aria-hidden", "true");
      expect(screen.getByText("Book 2 of 3")).toBeInTheDocument();
      expect(screen.getByRole("listbox")).toHaveAccessibleName("Series: Night Harbor");
    });

    it("shows the full name in a tooltip", async () => {
      render(stateWith());
      await user.hover(screen.getByText("Night Harbor"));
      expect(await screen.findByRole("tooltip")).toHaveTextContent("Night Harbor");
    });

    it("shows no name while it is not known", () => {
      const state = stateWith();
      state.series.series = [];
      render(state);
      expect(screen.getByText("2 / 3")).toBeInTheDocument();
      expect(screen.getByRole("listbox")).toHaveAccessibleName("Series");
    });

    it("shows no place while the open book is not listed", () => {
      render(stateWith({ open: volume(9) }));
      expect(screen.queryByText(/ \/ 3$/)).not.toBeInTheDocument();
      expect(screen.getAllByRole("option")).toHaveLength(3);
    });
  });

  describe("rows", () => {
    const read = volume(1, { lastReadPageIndex: 12, totalPages: 200 });
    const unread = volume(2, { lastReadPageIndex: null, lastOpenedAt: null });

    it("name the volume and the position, in the order of the list", () => {
      render(stateWith({ books: [volume(3, { progress: 0.42 }), read, unread], open: read }));
      expect(names()).toEqual(["Vol 3.zip, 42% read", "Vol 1.zip, page 13 of 200", "Vol 2.zip"]);
    });

    it("tell the path, and the time only for a volume that was opened", async () => {
      render(stateWith({ books: [read, unread], open: read }));
      await user.hover(screen.getByRole("option", { name: "Vol 2.zip" }));
      expect((await screen.findByRole("tooltip")).textContent).toBe("/s/2.zip");

      await user.hover(screen.getByRole("option", { name: /^Vol 1/ }));
      expect(await screen.findByText(/^Last opened: /)).toBeInTheDocument();
      expect(screen.getByText("/s/1.zip")).toBeInTheDocument();
    });

    it("have no menu", () => {
      render(stateWith());
      fireEvent.contextMenu(screen.getAllByRole("option")[0]);
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    });

    it("give room for a cover", () => {
      render(stateWith());
      expect(screen.getByRole("listbox")).toHaveAttribute("data-row-height", "66");
    });
  });

  describe("open volume", () => {
    it("is found although its path is written differently", () => {
      const state = stateWith();
      state.reader.history = ["//server/s/2.zip"];
      render(state);
      expect(selected()).toMatch(/^Vol 2\.zip/);
    });

    it("is the one being loaded, and the one that failed to load", () => {
      const { store } = render(stateWith());

      startLoad(store, "/s/3.zip");
      expect(selected()).toMatch(/^Vol 3\.zip/);
      expect(screen.getByText("3 / 3")).toBeInTheDocument();

      act(() => {
        store.dispatch(loadBook.rejected(new Error(), "load", "/s/3.zip"));
      });
      expect(selected()).toMatch(/^Vol 3\.zip/);
    });

    it("is in view from the start and when another volume opens", () => {
      const books = volumes(50);
      const { store } = render(stateWith({ books, open: books[30] }));
      // 31st row of 66 px, in the middle of 360 px.
      expect(screen.getByRole("listbox")).toHaveAttribute(
        "data-default-scroll-offset",
        String(30 * 66 - (360 - 66) / 2),
      );

      mockScrollToRow.mockClear();
      startLoad(store, "/s/45.zip");
      expect(mockScrollToRow).toHaveBeenLastCalledWith(scrolledTo(44));
    });

    it("is in view again after the pane or the reader was hidden", () => {
      const ui = (isShown: boolean) => (
        <ViewShownContext value={isShown}>
          <SeriesViewer />
        </ViewShownContext>
      );
      const { store, rerender } = renderWithProviders(ui(true), { preloadedState: stateWith() });

      act(() => {
        store.dispatch(setSidePane({ isHidden: true, tabIndex: 4 }));
      });
      mockScrollToRow.mockClear();
      act(() => {
        store.dispatch(setSidePane({ isHidden: false, tabIndex: 4 }));
      });
      expect(mockScrollToRow).toHaveBeenCalledWith(scrolledTo(1));

      rerender(ui(false));
      mockScrollToRow.mockClear();
      rerender(ui(true));
      expect(mockScrollToRow).toHaveBeenCalledWith(scrolledTo(1));
    });
  });

  it("opens a clicked volume where the open book came from", async () => {
    render(stateWith());
    await user.click(screen.getByRole("option", { name: /^Vol 3/ }));
    // Exactly this: the mark of the History list would keep that list out of order.
    expect(vi.mocked(openBook).mock.calls).toEqual([
      [{ path: "/s/3.zip", origin: { kind: "bookshelf", collectionId: 4 } }],
    ]);
  });

  describe("without a list", () => {
    it("says that the books could not be loaded", () => {
      render(stateWith({ books: [], openSeries: { status: "failed" } }));
      expect(screen.getByText(LOAD_FAILED)).toBeInTheDocument();
      expect(names()).toEqual([]);
    });

    it("shows nothing while it is loading", () => {
      render(stateWith({ books: [], openSeries: { status: "loading" } }));
      expect(screen.queryByText(LOAD_FAILED)).not.toBeInTheDocument();
      expect(names()).toEqual([]);
    });

    it.each(["succeeded", "failed"] as const)(
      "takes nothing over from another series (%s)",
      (status) => {
        render(stateWith({ openSeries: { seriesId: 6, status } }));
        expect(names()).toEqual([]);
        expect(screen.queryByText(LOAD_FAILED)).not.toBeInTheDocument();
      },
    );
  });

  describe("keyboard", () => {
    /** Renders the panel inside the side pane, next to a reader that records its page turns. */
    const renderInPane = (preloadedState = stateWith()) => {
      const actions = createReaderActionSpies();
      const view = renderWithProviders(
        <ReaderInputProvider>
          <TestReader actions={actions} testId="reader" />
          <div data-side-pane="">
            <SeriesViewer />
          </div>
        </ReaderInputProvider>,
        { preloadedState },
      );
      return { ...view, actions };
    };

    const activeRow = () => {
      const id = screen.getByRole("listbox").getAttribute("aria-activedescendant");
      return id === null ? null : document.getElementById(id)?.getAttribute("aria-label");
    };

    it("lands on the open volume and opens the active one with Enter", async () => {
      const { actions } = renderInPane();

      await user.keyboard("{F6}");
      expect(screen.getByRole("listbox")).toHaveFocus();
      expect(activeRow()).toMatch(/^Vol 2/);

      await user.keyboard("{Home}");
      expect(activeRow()).toMatch(/^Vol 1/);
      await user.keyboard("{End}");
      expect(activeRow()).toMatch(/^Vol 3/);
      expect(actions.nextPage).not.toHaveBeenCalled();

      await user.keyboard("{Enter}");
      expect(openBook).toHaveBeenCalledWith(expect.objectContaining({ path: "/s/3.zip" }));
      expect(screen.getByRole("listbox")).not.toHaveFocus();
      await user.keyboard("{ArrowDown}");
      expect(actions.nextPage).toHaveBeenCalledTimes(1);
    });

    it("moves by the rows that fit with Page Down", async () => {
      renderInPane(stateWith({ books: volumes(20), open: volume(1) }));
      await user.keyboard("{F6}");
      // jsdom measures nothing, which would hide a wrong row height.
      Object.defineProperty(screen.getByRole("listbox"), "clientHeight", { value: 330 });
      await user.keyboard("{PageDown}");
      expect(activeRow()).toMatch(/^Vol 6\.zip/);
    });

    it("keeps the active row in view when another volume opens", async () => {
      const { store } = renderInPane(stateWith({ books: volumes(20) }));
      // An arrow key first: until then the list follows the open volume by itself.
      await user.keyboard("{F6}{ArrowDown}");
      mockScrollToRow.mockClear();

      startLoad(store, "/s/15.zip");

      expect(selected()).toMatch(/^Vol 15/);
      expect(activeRow()).toMatch(/^Vol 3/);
      expect(mockScrollToRow).not.toHaveBeenCalled();
    });

    it.each([
      { name: "the list is loading", openSeries: { books: [], status: "loading" as const } },
      { name: "another series is still loaded", openSeries: { seriesId: 6 } },
    ])("waits for the open volume while $name", async ({ openSeries }) => {
      const { store } = renderInPane(stateWith({ openSeries }));
      await user.keyboard("{F6}");
      expect(screen.queryByRole("listbox")).not.toBeInTheDocument();

      act(() => {
        store.dispatch(fetchOpenSeries.pending("list", 5));
        store.dispatch(fetchOpenSeries.fulfilled(volumes(3), "list", 5));
      });

      expect(screen.getByRole("listbox")).toHaveFocus();
      expect(activeRow()).toMatch(/^Vol 2/);
    });

    it("moves to the open volume when a book of another series opens while the list is in use", async () => {
      const { store } = renderInPane();
      await user.keyboard("{F6}{ArrowDown}");

      const other = [7, 8].map((id) => volume(id, { seriesId: 6 }));
      startLoad(store, "/s/8.zip");
      act(() => {
        store.dispatch(loadBook.fulfilled({ ...LOADED, book: other[1] }, "load", "/s/8.zip"));
      });
      act(() => {
        store.dispatch(fetchOpenSeries.pending("list", 6));
      });
      expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
      act(() => {
        store.dispatch(fetchOpenSeries.fulfilled(other, "list", 6));
      });

      expect(screen.getByRole("listbox")).toHaveFocus();
      expect(activeRow()).toMatch(/^Vol 8/);
    });

    it.each(["failed", "succeeded"] as const)(
      "takes the focus itself without a list, so that Escape returns to the reader (%s)",
      async (status) => {
        const { actions } = renderInPane(stateWith({ books: [], openSeries: { status } }));
        await user.keyboard("{F6}{ArrowDown}");
        expect(actions.nextPage).not.toHaveBeenCalled();
        await user.keyboard("{Escape}{ArrowDown}");
        expect(actions.nextPage).toHaveBeenCalledTimes(1);
      },
    );
  });
});
