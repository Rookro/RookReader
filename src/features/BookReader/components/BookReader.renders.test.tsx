import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import type { ComponentType } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../bindings/api";
import { getImage } from "../../../bindings/binaryApi";
import { createMockBookmark, createMockBookWithState } from "../../../test/factories";
import { createBasePreloadedState, renderWithProviders } from "../../../test/utils";
import { fullscreenChanged } from "../../MainView/slice";
import { setImageIndex, setSpreadDisplayed } from "../slice";
import BookReader from "./BookReader";

// Counts how often each part of the reader renders while pages turn. `vi.mock` is hoisted above
// the imports, so everything its factories use is built here.
const { record, count, resetCounts, profiled } = vi.hoisted(() => {
  const commits = new Map<string, number>();
  const record = (id: string) => commits.set(id, (commits.get(id) ?? 0) + 1);
  return {
    record,
    count: (id: string) => commits.get(id) ?? 0,
    resetCounts: () => commits.clear(),
    /** Wraps a module's default component in a Profiler that records its commits. */
    profiled: async (actual: { default: ComponentType<object> }, id: string) => {
      const { Profiler, createElement } = await import("react");
      return {
        ...actual,
        default: (props: object) =>
          createElement(
            Profiler,
            { id, onRender: () => record(id) },
            createElement(actual.default, props),
          ),
      };
    },
  };
});

vi.mock("./ComicReader", async (importOriginal) => profiled(await importOriginal(), "comic"));
vi.mock("./ControlSlider", async (importOriginal) => profiled(await importOriginal(), "slider"));
// Beside the slider and follows the spread flag; the slider's counter would count it too.
vi.mock("./PageIndicator", () => ({ default: () => null }));
vi.mock("./BookmarkToggleButton", async (importOriginal) =>
  profiled(await importOriginal(), "bookmarkButton"),
);
vi.mock("./FileNavigator/FileNavigator", async (importOriginal) =>
  profiled(await importOriginal(), "files"),
);
vi.mock("./BookmarkViewer/BookmarkViewer", async (importOriginal) =>
  profiled(await importOriginal(), "bookmarks"),
);
// A non-memo child that only BookReader re-renders, so it renders exactly when BookReader does.
vi.mock("../../SidePane/components/SideTabs", () => ({
  default: () => {
    record("bookReader");
    return <div data-testid="side-tabs" />;
  },
}));
// Only ReaderToolbar renders this icon inside the reader, so it renders when the toolbar does.
vi.mock("../../../components/ui/ReadingDirectionIcon", async (importOriginal) => {
  const actual = await importOriginal<{ default: ComponentType<object> }>();
  const { createElement } = await import("react");
  return {
    ...actual,
    default: (props: object) => {
      record("toolbar");
      return createElement(actual.default, props);
    },
  };
});
// Only ReaderInputProvider calls this hook, so it runs when the provider renders.
vi.mock("../input/useCommonReaderActions", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../input/useCommonReaderActions")>();
  return {
    ...actual,
    useCommonReaderActions: () => {
      record("inputProvider");
      return actual.useCommonReaderActions();
    },
  };
});
vi.mock("../../../hooks/useDragDropEvent", () => ({ useDragDropEvent: vi.fn() }));

const PAGES = 10;
const bookmarkOnPage5 = () => createMockBookmark({ id: 1, bookId: 42, pageIndex: 5, cfi: null });

/** A comic of ten single pages, open on its first page with its bookmark list loaded. */
const comicOpen = (tabIndex: number) => {
  const state = createBasePreloadedState();
  state.reader.history = ["/books/a.zip"];
  state.reader.historyIndex = 0;
  state.reader.entries = Array.from({ length: PAGES }, (_, i) => `p${i + 1}`);
  // Known landscape bits keep the dimension scan and its pairing wait out of the test.
  state.reader.book = createMockBookWithState({ id: 42, landscapeBits: "0".repeat(PAGES) });
  state.settings.reader.comic.enableSpread = false;
  state.settings.layout.sidePane.tabIndex = tabIndex;
  state.bookmark = {
    bookId: 42,
    bookmarks: [bookmarkOnPage5()],
    status: "succeeded",
    pendingAdds: [],
    changeCount: 0,
  };
  return state;
};

/** A page as the backend sends it: a 100 x 200 header and one byte of data. */
const pageBuffer = () => {
  const buffer = new ArrayBuffer(9);
  const view = new DataView(buffer);
  view.setUint32(0, 100);
  view.setUint32(4, 200);
  return buffer;
};

/** Renders the reader and waits until its start-up work is over, then zeroes the counters. */
const renderSettled = async ({ tabIndex }: { tabIndex: number }) => {
  const result = renderWithProviders(<BookReader />, { preloadedState: comicOpen(tabIndex) });
  const { store } = result;
  await screen.findByRole("img");
  await waitFor(() => {
    expect(store.getState().bookmark.status).toBe("succeeded");
    expect(store.getState().bookmark.bookmarks).toHaveLength(1);
  });
  await act(async () => {});
  resetCounts();
  return result;
};

describe("BookReader renders per page turn", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetCounts();
    localStorage.clear();
    // jsdom lays nothing out; the reader measures a zero box and would never load a page.
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: 800,
      bottom: 600,
      width: 800,
      height: 600,
      toJSON: () => ({}),
    });
    vi.mocked(getImage).mockResolvedValue(pageBuffer());
    // The reader fetches the open book's bookmarks on mount.
    vi.mocked(api.getBookmarksByBookId).mockResolvedValue([bookmarkOnPage5()]);
    URL.createObjectURL = vi.fn(() => "blob:page");
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // Tab 0 shows the folder list, tab 3 the bookmarks (the history tab is on by default).
  it.each([
    [0, "files"],
    [3, "bookmarks"],
  ])("a page turn leaves the reader's frame alone (tab %i)", async (tabIndex, panel) => {
    const { store } = await renderSettled({ tabIndex });

    await act(async () => {
      store.dispatch(setImageIndex(1));
    });
    await act(async () => {
      store.dispatch(setImageIndex(2));
    });

    expect(count("bookReader")).toBe(0);
    expect(count(panel)).toBe(0);
    expect(count("slider")).toBe(2);
    expect(count("toolbar")).toBe(0);
    expect(count("inputProvider")).toBe(0);
    expect(count("bookmarkButton")).toBe(0);
  });

  it("only the bookmark button follows a bookmarked page", async () => {
    const { store } = await renderSettled({ tabIndex: 0 });

    await act(async () => {
      store.dispatch(setImageIndex(5));
    });
    expect(count("toolbar")).toBe(0);
    expect(count("bookmarkButton")).toBe(1);
    expect(screen.getByTestId("BookmarkIcon")).toBeInTheDocument();

    resetCounts();
    await act(async () => {
      store.dispatch(setImageIndex(6));
    });
    expect(count("toolbar")).toBe(0);
    expect(count("bookmarkButton")).toBe(1);
    expect(screen.getByTestId("BookmarkBorderIcon")).toBeInTheDocument();
  });

  it("a bar that comes back in full screen re-renders none of the reader's components", async () => {
    const { store } = await renderSettled({ tabIndex: 0 });
    await act(async () => {
      store.dispatch(fullscreenChanged(true));
    });
    resetCounts();

    fireEvent(window, new PointerEvent("pointermove", { clientX: 500, clientY: 0 }));
    await waitFor(() =>
      expect(getComputedStyle(screen.getByTestId("edge-bar-top")).transform).toBe("none"),
    );

    for (const part of ["bookReader", "comic", "slider", "files", "toolbar", "inputProvider"]) {
      expect(count(part), part).toBe(0);
    }
  });

  it("a spread flag change re-renders none of the reader's components", async () => {
    const { store } = await renderSettled({ tabIndex: 0 });

    await act(async () => {
      store.dispatch(setSpreadDisplayed(!store.getState().reader.isSpreadDisplayed));
    });

    expect(count("bookReader")).toBe(0);
    expect(count("comic")).toBe(0);
    expect(count("slider")).toBe(0);
    expect(count("files")).toBe(0);
    expect(count("toolbar")).toBe(0);
    expect(count("inputProvider")).toBe(0);
  });

  it("the toolbar's button and the shortcut switch the same loupe, without the toolbar", async () => {
    const { store } = await renderSettled({ tabIndex: 0 });
    const button = screen.getByRole("button", { name: "Toggle the loupe" });
    const area = screen.getByTestId("comic-reader-area");

    fireEvent.click(button);
    expect(area.querySelector("canvas")).toBeInTheDocument();
    expect(count("toolbar")).toBe(0);

    fireEvent.mouseDown(area, { button: 1 });
    expect(area.querySelector("canvas")).not.toBeInTheDocument();
    expect(button).toHaveAttribute("aria-pressed", "false");

    fireEvent.mouseDown(area, { button: 1 });
    expect(button).toHaveAttribute("aria-pressed", "true");
    await act(async () => {
      store.dispatch(setImageIndex(1));
    });
    expect(button).toHaveAttribute("aria-pressed", "true");
  });
});
