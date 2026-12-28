import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../../bindings/api";
import { useElementSize } from "../../../../hooks/useElementSize";
import { createMockBookWithState } from "../../../../test/factories";
import { mockScrollToRow } from "../../../../test/mocks/components";
import { createReaderActionSpies, TestReader } from "../../../../test/readerInput";
import { createBasePreloadedState, deferred, renderWithProviders } from "../../../../test/utils";
import { ReaderInputProvider } from "../../input/ReaderInputContext";
import { novelLoadFailed, openBook, setEntries, setImageIndex } from "../../slice";
import ImageEntriesViewer from "./ImageEntriesViewer";

vi.mock("../PagePicture", () => ({ default: () => <div data-testid="picture" /> }));
// jsdom has no layout.
vi.mock("../../../../hooks/useElementSize");

/** The scrollbar of the tests' theme. */
const SCROLLBAR = 10;

const names = (count: number) =>
  Array.from({ length: count }, (_, i) => `${String(i + 1).padStart(3, "0")}.jpg`);

const comic = (count: number, index = 0, path = "/books/a.zip") => {
  const preloadedState = createBasePreloadedState();
  preloadedState.reader.history = [path];
  preloadedState.reader.historyIndex = 0;
  preloadedState.reader.entries = names(count);
  preloadedState.reader.index = index;
  return preloadedState;
};

const rows = () => screen.getAllByTestId(/^row-wrapper-/);
const namesIn = (row: HTMLElement) =>
  within(row)
    .getAllByRole("option")
    .map((cell) => cell.getAttribute("aria-label"));
const isActive = (name: string) =>
  screen.getByRole("listbox").getAttribute("aria-activedescendant") ===
  screen.getByRole("option", { name }).id;
const setWidth = (width: number) =>
  vi.mocked(useElementSize).mockReturnValue({ width, height: 740 });

describe("ImageEntriesViewer's grid", () => {
  const user = userEvent.setup();

  beforeEach(() => {
    vi.clearAllMocks();
    setWidth(280);
  });

  it("shows pages from left to right, in a right-to-left book too", () => {
    const preloadedState = comic(5);
    preloadedState.reader.readingDirection = "rtl";
    renderWithProviders(<ImageEntriesViewer />, { preloadedState });

    expect(rows().map(namesIn)).toEqual([
      ["Page 1, 001.jpg", "Page 2, 002.jpg"],
      ["Page 3, 003.jpg", "Page 4, 004.jpg"],
      ["Page 5, 005.jpg"],
    ]);
    expect(screen.getAllByTestId("picture")).toHaveLength(5);
  });

  it.each([
    [0, 2],
    [SCROLLBAR + 200, 2],
    [SCROLLBAR + 359, 2],
    [SCROLLBAR + 360, 3],
    [SCROLLBAR + 480, 4],
  ])("is %i px wide with %i columns", (width, columns) => {
    setWidth(width);
    renderWithProviders(<ImageEntriesViewer />, { preloadedState: comic(12) });

    expect(namesIn(rows()[0])).toHaveLength(columns);
  });

  it.each(["/books/a.pdf", "/books/A.PDF"])("shows no names for the pages of %s", (path) => {
    const preloadedState = comic(2, 0, path);
    preloadedState.reader.entries = ["0000", "0001"];
    renderWithProviders(<ImageEntriesViewer />, { preloadedState });

    expect(namesIn(rows()[0])).toEqual(["Page 1", "Page 2"]);
    expect(screen.queryByText("0000")).not.toBeInTheDocument();
    expect(screen.getByRole("listbox")).toHaveAttribute("data-row-height", "170");
  });

  it("keeps its columns while the pane is hidden and has no width", () => {
    setWidth(SCROLLBAR + 360);
    const { rerender } = renderWithProviders(<ImageEntriesViewer />, { preloadedState: comic(12) });
    setWidth(0);
    rerender(<ImageEntriesViewer />);

    expect(namesIn(rows()[0])).toHaveLength(3);
  });

  it("shows the names in a folder that is called like a PDF", () => {
    const preloadedState = comic(2, 0, "/books/a.pdf");
    preloadedState.reader.isDirectory = true;
    renderWithProviders(<ImageEntriesViewer />, { preloadedState });

    expect(namesIn(rows()[0])).toEqual(["Page 1, 001.jpg", "Page 2, 002.jpg"]);
    expect(screen.getByRole("listbox")).toHaveAttribute("data-row-height", "185");
  });

  it("lists a novel's sections as text", () => {
    const preloadedState = comic(0, 0, "/books/n.epub");
    preloadedState.reader.isNovel = true;
    preloadedState.reader.entries = ["Chapter 1", "Chapter 2"];
    renderWithProviders(<ImageEntriesViewer />, { preloadedState });

    expect(screen.getAllByRole("option").map((row) => row.textContent)).toEqual([
      "Chapter 1",
      "Chapter 2",
    ]);
    expect(rows()).toHaveLength(2);
    expect(screen.queryByTestId("picture")).not.toBeInTheDocument();
    expect(screen.getByRole("listbox")).toHaveAttribute("data-row-height", "36");
  });

  it("marks both pages of a spread, in two rows too", () => {
    const preloadedState = comic(6, 1);
    preloadedState.reader.isSpreadDisplayed = true;
    renderWithProviders(<ImageEntriesViewer />, { preloadedState });

    expect(screen.getAllByRole("option", { selected: true }).map((cell) => cell.ariaLabel)).toEqual(
      ["Page 2, 002.jpg", "Page 3, 003.jpg"],
    );
  });

  it("starts with the row of the current page and follows it", () => {
    const { store } = renderWithProviders(<ImageEntriesViewer />, {
      preloadedState: comic(100, 41),
    });
    // Row 20 of 185 px, centred in 740 px.
    expect(screen.getByRole("listbox")).toHaveAttribute("data-default-scroll-offset", "3422.5");
    mockScrollToRow.mockClear();

    act(() => {
      store.dispatch(setImageIndex(61));
    });

    expect(mockScrollToRow).toHaveBeenCalledWith({
      align: "smart",
      behavior: "instant",
      index: 30,
    });
  });

  it.each([
    ["a book opens", { isLoading: true }],
    ["the last book is looked up", { isRestoringLastBook: true }],
    ["a novel's sections are still to come", { isNovel: true }],
  ])("shows that it is loading while %s", (_label, reader) => {
    const preloadedState = comic(0);
    Object.assign(preloadedState.reader, reader);
    renderWithProviders(<ImageEntriesViewer />, { preloadedState });

    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    expect(screen.queryByText("No pages.")).not.toBeInTheDocument();
  });

  it("says that there are no pages once no book is loading", () => {
    renderWithProviders(<ImageEntriesViewer />, { preloadedState: comic(0) });

    expect(screen.getByText("No pages.")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("goes to a clicked page", async () => {
    const { store } = renderWithProviders(<ImageEntriesViewer />, { preloadedState: comic(6) });

    await user.click(screen.getByRole("option", { name: "Page 4, 004.jpg" }));

    expect(store.getState().reader.index).toBe(3);
  });

  describe("keyboard", () => {
    /** Renders the panel inside the side pane, next to a reader that records its page turns. */
    const renderInPane = (preloadedState = comic(100, 2)) => {
      const actions = createReaderActionSpies();
      const view = renderWithProviders(
        <ReaderInputProvider>
          <TestReader actions={actions} />
          <div data-side-pane="">
            <ImageEntriesViewer />
          </div>
        </ReaderInputProvider>,
        { preloadedState },
      );
      return { ...view, actions };
    };

    it("moves in both directions and opens with Enter", async () => {
      const { store, actions } = renderInPane();

      await user.keyboard("{F6}");
      expect(isActive("Page 3, 003.jpg")).toBe(true);
      await user.keyboard("{ArrowDown}");
      expect(isActive("Page 5, 005.jpg")).toBe(true);
      await user.keyboard("{ArrowRight}");
      expect(isActive("Page 6, 006.jpg")).toBe(true);
      expect(mockScrollToRow).toHaveBeenLastCalledWith({
        align: "smart",
        behavior: "instant",
        index: 2,
      });

      await user.keyboard("{Enter}");
      expect(store.getState().reader.index).toBe(5);
      expect(actions.nextPage).not.toHaveBeenCalled();
      await user.keyboard("{ArrowDown}");
      expect(actions.nextPage).toHaveBeenCalledTimes(1);
    });

    it("moves by the rows that fit with Page Down", async () => {
      renderInPane();
      await user.keyboard("{F6}");
      vi.spyOn(screen.getByRole("listbox"), "clientHeight", "get").mockReturnValue(740);

      await user.keyboard("{PageDown}");

      expect(isActive("Page 11, 011.jpg")).toBe(true);
    });

    /** Opens a book whose load the test finishes. */
    const open = async (
      store: ReturnType<typeof renderInPane>["store"],
      path: string,
      isNovel = false,
      lastReadPageIndex = 0,
    ) => {
      const load = deferred<Awaited<ReturnType<typeof api.openBook>>>();
      vi.mocked(api.openBook).mockReturnValueOnce(load.promise);
      let opening: unknown;
      await act(async () => {
        opening = store.dispatch(openBook({ path, origin: null }));
      });
      return {
        finish: (entries: string[]) =>
          act(async () => {
            load.resolve({
              entries,
              isDirectory: false,
              isNovel,
              hasPreviews: false,
              book: createMockBookWithState({ filePath: path, lastReadPageIndex }),
              recordError: null,
              historyEpoch: 0,
            });
            await opening;
          }),
        fail: () =>
          act(async () => {
            load.reject(new Error("broken"));
            await opening;
          }),
      };
    };
    const panel = () => screen.getByText("Pages").closest('[tabindex="-1"]');

    it("lands on the current page when the pages arrive after the pane was entered", async () => {
      const { store } = renderInPane(createBasePreloadedState());
      const load = await open(store, "/books/b.zip");
      await user.keyboard("{F6}");
      await load.finish(names(5));

      expect(screen.getByRole("listbox")).toHaveFocus();
      await user.keyboard("{ArrowRight}");
      expect(isActive("Page 2, 002.jpg")).toBe(true);
    });

    it("lands on the current page when a list key was pressed before the pages arrived", async () => {
      const { store } = renderInPane(createBasePreloadedState());
      const load = await open(store, "/books/b.zip", false, 3);
      await user.keyboard("{F6}{ArrowDown}");
      await load.finish(names(5));

      expect(screen.getByRole("listbox")).toHaveFocus();
      expect(isActive("Page 4, 004.jpg")).toBe(true);
    });

    it("lands on a novel's section once the sections arrive", async () => {
      const { store } = renderInPane(createBasePreloadedState());
      const load = await open(store, "/books/n.epub", true);
      await user.keyboard("{F6}");
      await load.finish(["image.jpg"]);
      expect(screen.queryByRole("listbox")).not.toBeInTheDocument();

      act(() => {
        store.dispatch(setEntries(["Chapter 1", "Chapter 2"]));
      });

      expect(screen.getByRole("listbox")).toHaveFocus();
    });

    it("goes on in the next book's pages when it opens while the list is in use", async () => {
      const { store } = renderInPane();
      await user.keyboard("{F6}{ArrowDown}");
      const load = await open(store, "/books/b.zip");
      await load.finish(names(5));

      expect(screen.getByRole("listbox")).toHaveFocus();
      await user.keyboard("{ArrowRight}");
      expect(isActive("Page 2, 002.jpg")).toBe(true);
    });

    it("focuses the panel when the book cannot be opened", async () => {
      const { store } = renderInPane(createBasePreloadedState());
      const load = await open(store, "/books/b.zip");
      await user.keyboard("{F6}");
      expect(panel()).not.toHaveFocus();
      await load.fail();

      expect(panel()).toHaveFocus();
    });

    it("focuses the panel when a novel's text cannot be loaded", async () => {
      const preloadedState = comic(0, 0, "/books/n.epub");
      preloadedState.reader.isNovel = true;
      const { store } = renderInPane(preloadedState);
      await user.keyboard("{F6}");
      expect(panel()).not.toHaveFocus();

      act(() => {
        store.dispatch(novelLoadFailed("/books/n.epub"));
      });

      expect(panel()).toHaveFocus();
    });
  });
});
