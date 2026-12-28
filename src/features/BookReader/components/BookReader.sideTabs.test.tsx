import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../bindings/api";
import type { BookWithState } from "../../../domain/entities";
import { booksDeleted, booksSeriesUpdated } from "../../../store/actions";
import { createMockBookWithState } from "../../../test/factories";
import {
  createBasePreloadedState,
  deferred,
  mockSettingsCommands,
  type RootState,
  renderWithProviders,
} from "../../../test/utils";
import { CommandError, ErrorCode } from "../../../types/Error";
import { removeSeries } from "../../Bookshelf/seriesSlice";
import { setSettings } from "../../Settings/slice";
import { openBook, restoreLastBook } from "../slice";
import BookReader from "./BookReader";

vi.mock("./ControlSlider", () => ({ default: () => <div /> }));
vi.mock("./ReaderToolbar", () => ({ default: () => <div /> }));
vi.mock("./ComicReader", () => ({ default: () => <div /> }));
const filesMounted = vi.hoisted(() => vi.fn());
vi.mock("./FileNavigator/FileNavigator", async () => {
  const { useEffect } = await import("react");
  return {
    default: function FilesPanel() {
      useEffect(() => {
        filesMounted();
      }, []);
      return <div>files panel</div>;
    },
  };
});
vi.mock("./ImageEntriesViewer/ImageEntriesViewer", () => ({
  default: () => <div>pages panel</div>,
}));
vi.mock("./HistoryViewer/HistoryViewer", () => ({ default: () => <div>history panel</div> }));
vi.mock("./BookmarkViewer/BookmarkViewer", () => ({ default: () => <div>bookmarks panel</div> }));
vi.mock("./SeriesViewer/SeriesViewer", () => ({ default: () => <div>series panel</div> }));
vi.mock("../../../hooks/useDragDropEvent", () => ({ useDragDropEvent: vi.fn() }));

const setup = ({ recordsHistory, tabIndex }: { recordsHistory: boolean; tabIndex: number }) => {
  const preloadedState = createBasePreloadedState();
  preloadedState.settings.history.recordReadingHistory = recordsHistory;
  preloadedState.settings.layout.sidePane = { isHidden: false, tabIndex };
  mockSettingsCommands(preloadedState.settings, { stateful: true });
  const { store } = renderWithProviders(<BookReader />, { preloadedState, view: "reader" });
  return {
    store,
    /** Changes the setting as the settings window does: this window receives the new settings. */
    recordHistory: (recordReadingHistory: boolean) => {
      const settings = { ...store.getState().settings, history: { recordReadingHistory } };
      mockSettingsCommands(settings, { stateful: true });
      act(() => {
        store.dispatch(setSettings(settings));
      });
    },
  };
};

const shownPanel = () => screen.getByText(/ panel$/).textContent;
const selectedTab = () => screen.getByRole("tab", { selected: true }).getAttribute("aria-label");

describe("BookReader's side tabs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("stays on Bookmarks when the reading history is turned off and on", async () => {
    const { recordHistory } = setup({ recordsHistory: true, tabIndex: 0 });
    await userEvent.click(screen.getByRole("tab", { name: "Bookmarks" }));
    expect(shownPanel()).toBe("bookmarks panel");

    recordHistory(false);
    expect(shownPanel()).toBe("bookmarks panel");
    expect(selectedTab()).toBe("Bookmarks");

    recordHistory(true);
    expect(shownPanel()).toBe("bookmarks panel");
  });

  it("stays on Bookmarks, opened without the history, when the history is turned on", async () => {
    const { recordHistory } = setup({ recordsHistory: false, tabIndex: 0 });
    await userEvent.click(screen.getByRole("tab", { name: "Bookmarks" }));

    recordHistory(true);

    expect(shownPanel()).toBe("bookmarks panel");
    expect(selectedTab()).toBe("Bookmarks");
  });

  it("shows Files while the History tab it was on is gone, and History once it is back", async () => {
    const { recordHistory } = setup({ recordsHistory: true, tabIndex: 0 });
    await userEvent.click(screen.getByRole("tab", { name: "History" }));
    expect(shownPanel()).toBe("history panel");

    recordHistory(false);
    expect(shownPanel()).toBe("files panel");

    recordHistory(true);
    expect(shownPanel()).toBe("history panel");
  });

  it("switches panels by key past the missing History tab", async () => {
    setup({ recordsHistory: false, tabIndex: 1 });
    act(() => screen.getByRole("tab", { name: "Pages" }).focus());

    await userEvent.keyboard("{Control>}{Tab}{/Control}");
    expect(shownPanel()).toBe("bookmarks panel");

    await userEvent.keyboard("{Control>}{Tab}{/Control}");
    expect(shownPanel()).toBe("files panel");
  });

  it("shows Files for a saved tab that does not exist", () => {
    setup({ recordsHistory: true, tabIndex: 50 });

    expect(shownPanel()).toBe("files panel");
    expect(selectedTab()).toBe("File Navigator");
  });
});

describe("BookReader's Series tab", () => {
  const SERIES_TAB = 4;
  const volume = (id: number, seriesId: number | null = 5) =>
    createMockBookWithState({ id, filePath: `/${id}.zip`, seriesId, seriesOrder: id });
  const opened = (book: BookWithState) => ({
    entries: ["1.jpg"],
    isDirectory: false,
    isNovel: false,
    hasPreviews: false,
    book,
    recordError: null,
    historyEpoch: 0,
  });
  const missing = () => new CommandError(ErrorCode.entryNotFound, "no such file");

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    vi.mocked(api.getBooksBySeries).mockResolvedValue([volume(1), volume(2), volume(3)]);
  });

  const tabNames = () => screen.getAllByRole("tab").map((tab) => tab.getAttribute("aria-label"));

  /** The reader with `book` open (none for null) and the volumes of series 5 loaded. */
  const setupWith = async (
    book: BookWithState | null,
    {
      tabIndex = SERIES_TAB,
      recordsHistory = true,
      reader = {},
    }: {
      tabIndex?: number;
      recordsHistory?: boolean;
      reader?: Partial<RootState["reader"]>;
    } = {},
  ) => {
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.history.recordReadingHistory = recordsHistory;
    preloadedState.settings.layout.sidePane = { isHidden: false, tabIndex };
    preloadedState.reader = {
      ...preloadedState.reader,
      ...(book && { history: [book.filePath], originHistory: [null], historyIndex: 0, book }),
      ...reader,
    };
    mockSettingsCommands(preloadedState.settings, { stateful: true });
    const { store } = renderWithProviders(<BookReader />, { preloadedState, view: "reader" });
    // The list of the series arrives.
    await act(async () => {});

    /** Starts to open a book; the returned functions settle its load. */
    const open = async (path: string) => {
      const load = deferred<ReturnType<typeof opened>>();
      vi.mocked(api.openBook).mockReturnValueOnce(load.promise);
      let opening: Promise<unknown> = Promise.resolve();
      await act(async () => {
        opening = store.dispatch(openBook({ path, origin: null }));
      });
      const settle = (settleLoad: () => void) =>
        act(async () => {
          settleLoad();
          await opening;
        });
      return {
        succeed: (result: BookWithState) => settle(() => load.resolve(opened(result))),
        fail: () => settle(() => load.reject(missing())),
      };
    };
    return { store, open };
  };

  it("is the last tab, only while the open book is in a series", async () => {
    const { open } = await setupWith(volume(9, null), { tabIndex: 0 });
    const others = ["File Navigator", "Pages", "History", "Bookmarks"];
    expect(tabNames()).toEqual(others);

    await (await open("/1.zip")).succeed(volume(1));
    expect(tabNames()).toEqual([...others, "Series"]);
    expect(shownPanel()).toBe("files panel");
  });

  it("is there while the history is off", async () => {
    await setupWith(volume(1), { recordsHistory: false });
    expect(shownPanel()).toBe("series panel");
  });

  it("stays while other volumes load, whichever answers first", async () => {
    const { open } = await setupWith(volume(1));

    const second = await open("/2.zip");
    expect(shownPanel()).toBe("series panel");
    const third = await open("/3.zip");
    await third.succeed(volume(3));
    expect(shownPanel()).toBe("series panel");
    await second.succeed(volume(2));
    expect(shownPanel()).toBe("series panel");

    expect(filesMounted).not.toHaveBeenCalled();
  });

  it("stays when a volume cannot be opened, so that another one can be picked", async () => {
    const { open } = await setupWith(volume(1));

    await (await open("/2.zip")).fail();
    expect(shownPanel()).toBe("series panel");
    // The same one again, then another one.
    await (await open("/2.zip")).fail();
    expect(shownPanel()).toBe("series panel");
    await (await open("/3.zip")).succeed(volume(3));
    expect(shownPanel()).toBe("series panel");

    expect(filesMounted).not.toHaveBeenCalled();
  });

  it("gives way to Files when a book outside the series cannot be opened", async () => {
    const { open } = await setupWith(volume(1));
    await (await open("/other.zip")).fail();
    expect(shownPanel()).toBe("files panel");
    expect(tabNames()).not.toContain("Series");
  });

  it("is selected again after a book without a series", async () => {
    const { open } = await setupWith(volume(1));

    await (await open("/9.zip")).succeed(volume(9, null));
    expect(shownPanel()).toBe("files panel");
    expect(selectedTab()).toBe("File Navigator");

    await (await open("/2.zip")).succeed(volume(2));
    expect(shownPanel()).toBe("series panel");
  });

  it.each([
    { change: "its series is ungrouped", action: removeSeries.fulfilled(undefined, "", 5) },
    {
      change: "it leaves its series",
      action: booksSeriesUpdated({ bookIds: [1], seriesId: null }),
    },
    { change: "it is deleted", action: booksDeleted([1]) },
  ])("goes away when the book is open and $change", async ({ action }) => {
    const { store } = await setupWith(volume(1));
    expect(shownPanel()).toBe("series panel");
    act(() => {
      store.dispatch(action);
    });
    expect(shownPanel()).toBe("files panel");
    expect(tabNames()).not.toContain("Series");
  });

  describe("while the last book is restored", () => {
    const restoring = { isRestoringLastBook: true };
    const settleRestore = (store: Awaited<ReturnType<typeof setupWith>>["store"]) =>
      act(() => {
        store.dispatch(restoreLastBook.fulfilled(undefined, "", undefined));
      });

    it("is shown if it was the chosen tab, without Files in between", async () => {
      const { store, open } = await setupWith(null, { reader: restoring });
      expect(shownPanel()).toBe("series panel");

      const load = await open("/1.zip");
      expect(shownPanel()).toBe("series panel");
      await load.succeed(volume(1));
      settleRestore(store);

      expect(shownPanel()).toBe("series panel");
      expect(filesMounted).not.toHaveBeenCalled();
    });

    it("gives way to Files once the book turns out to have no series", async () => {
      const { store, open } = await setupWith(null, { reader: restoring });
      await (await open("/9.zip")).succeed(volume(9, null));
      settleRestore(store);
      expect(shownPanel()).toBe("files panel");
      expect(tabNames()).not.toContain("Series");
    });

    it("gives way to Files when no book is restored", async () => {
      const { store } = await setupWith(null, { reader: restoring });
      settleRestore(store);
      expect(shownPanel()).toBe("files panel");
    });

    it("is not shown if another tab was chosen", async () => {
      await setupWith(null, { reader: restoring, tabIndex: 0 });
      expect(tabNames()).not.toContain("Series");
    });
  });
});
