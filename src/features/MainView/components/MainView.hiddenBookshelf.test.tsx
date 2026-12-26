import { getCurrentWindow } from "@tauri-apps/api/window";
import { act, screen, waitFor } from "@testing-library/react";
import type { ComponentType } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../bindings/api";
import { bookOpened, bookThumbnailUpdated, readingProgressChanged } from "../../../store/actions";
import { createMockBookWithState } from "../../../test/factories";
import { createBasePreloadedState, renderWithProviders } from "../../../test/utils";
import { setActiveView } from "../slice";
import MainContent from "./MainView";

// Counts BookGrid's commits; `vi.mock` is hoisted above the imports.
const grid = vi.hoisted(() => ({ commits: 0 }));

vi.mock("../../Bookshelf/components/BookGrid", async (importOriginal) => {
  const actual = await importOriginal<{ default: ComponentType<object> }>();
  const { Profiler, createElement } = await import("react");
  return {
    ...actual,
    default: (props: object) =>
      createElement(
        Profiler,
        {
          id: "grid",
          onRender: () => {
            grid.commits += 1;
          },
        },
        createElement(actual.default, props),
      ),
  };
});
// The reader is not under test, and it holds the window's drop listener while shown.
vi.mock("../../BookReader/components/BookReader", () => ({
  default: () => <div data-testid="book-reader" />,
}));

const books = [1, 2, 3].map((id) =>
  createMockBookWithState({ id, displayName: `Book ${id}`, filePath: `/b/${id}.zip` }),
);

/** The reader shown, with three books on the bookshelf. */
const reading = () => {
  const state = createBasePreloadedState();
  state.view.activeView = "reader";
  state.collection = { ...state.collection, books, status: "succeeded" };
  return state;
};

describe("the hidden bookshelf", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    grid.commits = 0;
    // The library refetches on mount; it finds the same books.
    vi.mocked(api.getAllBooksWithState).mockResolvedValue(books);
  });

  /** Renders the main view and waits for the start-up refetch. */
  const renderSettled = async () => {
    const result = renderWithProviders(<MainContent />, { preloadedState: reading() });
    await waitFor(() => expect(api.getAllBooksWithState).toHaveBeenCalled());
    await act(async () => {});
    return result;
  };

  it("mounts no grid while the reader is shown, and library events do not render one", async () => {
    const { store } = await renderSettled();
    expect(screen.queryByTestId("book-grid-container")).not.toBeInTheDocument();

    act(() => {
      store.dispatch(
        readingProgressChanged({
          bookId: 1,
          lastReadPageIndex: 5,
          cfi: null,
          progress: null,
          lastOpenedAt: null,
        }),
      );
      store.dispatch(bookOpened({ book: books[1], updateHistory: true }));
      store.dispatch(bookThumbnailUpdated({ bookId: 1, thumbnailPath: "/t.png" }));
    });

    expect(grid.commits).toBe(0);
  });

  // The toolbar used to guard its own listener; now it is simply not mounted.
  it("listens to no window drops for the bookshelf while the reader is shown", async () => {
    await renderSettled();

    for (const result of vi.mocked(getCurrentWindow).mock.results) {
      expect(result.value.onDragDropEvent).not.toHaveBeenCalled();
    }
  });

  it("mounts the grid on switching to the bookshelf", async () => {
    const { store } = await renderSettled();
    expect(screen.queryByTestId("book-grid-container")).not.toBeInTheDocument();

    act(() => {
      store.dispatch(setActiveView("bookshelf"));
    });

    expect(screen.getByTestId("book-grid-container")).toBeInTheDocument();
  });
});
