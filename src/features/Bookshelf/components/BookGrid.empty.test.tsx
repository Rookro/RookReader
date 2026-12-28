import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../bindings/api";
import { useElementSize } from "../../../hooks/useElementSize";
import type { RootState } from "../../../store/store";
import { createMockBookWithState } from "../../../test/factories";
import {
  createBasePreloadedState,
  mockSettingsCommands,
  renderWithProviders,
} from "../../../test/utils";
import { BookshelfKeyboardProvider } from "../BookshelfKeyboardContext";
import { fetchBooksInSelectedCollection, setSelectedCollection } from "../slice";
import BookGrid from "./BookGrid";

vi.mock("../../../hooks/useElementSize");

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

const books = [1, 2].map((id) =>
  createMockBookWithState({
    id,
    displayName: `Book ${id}`,
    filePath: `/b/${id}.zip`,
    seriesId: null,
    tagIds: [],
  }),
);

/** The bookshelf's grid and its real toolbar, with the books of All Books loaded. */
const renderGrid = (adjust: (state: RootState) => void = () => {}) => {
  const state = createBasePreloadedState();
  state.view.activeView = "bookshelf";
  state.collection.status = "succeeded";
  state.collection.booksCollection = { id: null };
  adjust(state);
  const utils = renderWithProviders(
    <BookshelfKeyboardProvider isActive>
      <BookGrid />
    </BookshelfKeyboardProvider>,
    { preloadedState: state },
  );
  return { ...utils, grid: screen.getByTestId("book-grid-container") };
};

const emptySentence = () => screen.queryByText(/^(There are no|No) (books|results)/);
const ringedName = () => {
  const id = screen.getByTestId("book-grid-container").getAttribute("aria-activedescendant");
  return id ? document.getElementById(id)?.getAttribute("aria-label") : null;
};
/** The button inside the grid; the toolbar has an Add books of its own. */
const gridButton = () =>
  screen.getByTestId("book-grid-container").querySelector("button") as HTMLButtonElement;

describe("BookGrid without books", () => {
  const user = userEvent.setup();
  beforeEach(() => {
    vi.clearAllMocks();
    mockSettingsCommands();
    vi.mocked(useElementSize).mockReturnValue({ width: 1000, height: 800 });
  });

  it("claims nothing until the books of the chosen collection are loaded", () => {
    const { store } = renderGrid((state) => {
      state.collection.status = "idle";
      state.collection.booksCollection = null;
    });
    expect(emptySentence()).not.toBeInTheDocument();

    const load = (id: number | null) =>
      act(() => {
        store.dispatch(fetchBooksInSelectedCollection.pending("r", id));
        store.dispatch(fetchBooksInSelectedCollection.fulfilled([], "r", id));
      });
    load(null);
    expect(emptySentence()).toBeInTheDocument();

    // The fetch follows only with the next effects.
    act(() => {
      store.dispatch(setSelectedCollection(1));
    });
    expect(emptySentence()).not.toBeInTheDocument();
    load(1);
    expect(emptySentence()).toHaveTextContent("No books in this collection.");
  });

  it("claims nothing when the books could not be loaded", () => {
    renderGrid((state) => {
      state.collection.status = "failed";
      state.collection.booksCollection = null;
    });
    expect(emptySentence()).not.toBeInTheDocument();
  });

  it("is reached with Tab at its button, and as before when there are books", () => {
    const { grid } = renderGrid();
    expect(grid).toHaveAttribute("tabindex", "-1");
    expect(gridButton()).toHaveTextContent("Add books");
  });

  it("is a Tab stop itself with books", () => {
    const { grid } = renderGrid((state) => {
      state.collection.books = books;
    });
    expect(grid).toHaveAttribute("tabindex", "0");
  });

  it("still takes the focus with F6, and from its button with Esc", () => {
    const { grid } = renderGrid();
    act(() => screen.getByRole("searchbox").focus());
    fireEvent.keyDown(document.activeElement as Element, { key: "F6" });
    expect(grid).toHaveFocus();

    act(() => gridButton().focus());
    // fireEvent answers false for a prevented event.
    expect(fireEvent.keyDown(gridButton(), { key: "Escape", shiftKey: true })).toBe(true);
    expect(gridButton()).toHaveFocus();
    act(() => {
      expect(fireEvent.keyDown(gridButton(), { key: "Escape" })).toBe(false);
    });
    expect(grid).toHaveFocus();
  });

  it.each<[string, (state: RootState) => void]>([
    [
      "Clear search",
      (state) => {
        state.collection.searchText = "zzz";
      },
    ],
    [
      "Clear filter",
      (state) => {
        state.tag.selectedId = 7;
      },
    ],
  ])("%s brings the books back, with the first one ringed", async (name, adjust) => {
    const { grid } = renderGrid((state) => {
      state.collection.books = books;
      adjust(state);
    });
    act(() => screen.getByRole("button", { name }).focus());

    await user.keyboard("{Enter}");

    expect(screen.getByRole("gridcell", { name: /Book 2/ })).toBeInTheDocument();
    expect(grid).toHaveFocus();
    expect(ringedName()).toMatch(/Book 1/);
  });

  it("leaves a focus elsewhere alone when the books come", () => {
    const { store } = renderGrid();
    const search = screen.getByRole("searchbox");
    act(() => search.focus());

    act(() => {
      store.dispatch(fetchBooksInSelectedCollection.pending("r", null));
      store.dispatch(fetchBooksInSelectedCollection.fulfilled(books, "r", null));
    });

    expect(screen.getByRole("gridcell", { name: /Book 1/ })).toBeInTheDocument();
    expect(search).toHaveFocus();
  });

  it("Add books opens the toolbar's dialog, which takes a drop alone", async () => {
    renderGrid();
    await user.click(gridButton());
    expect(await screen.findByRole("dialog", { name: "Add books" })).toBeInTheDocument();

    act(() => {
      for (const { onDrop } of listeners) {
        onDrop?.(["/b/new.zip"]);
      }
    });
    expect(screen.getByText("/b/new.zip")).toBeInTheDocument();
    expect(api.registerBooks).not.toHaveBeenCalled();
  });

  it("goes on with the first book after books were added from it", async () => {
    const { store, grid } = renderGrid();
    await user.click(gridButton());
    await user.click(await screen.findByRole("button", { name: "Cancel" }));
    // The dialog gives the focus back to the button.
    await waitFor(() => expect(gridButton()).toHaveFocus());

    // The same collection is loaded in place: the button stays until the books are there.
    act(() => {
      store.dispatch(fetchBooksInSelectedCollection.pending("r", null));
    });
    expect(gridButton()).toHaveFocus();
    act(() => {
      store.dispatch(fetchBooksInSelectedCollection.fulfilled(books, "r", null));
    });

    expect(grid).toHaveFocus();
    expect(ringedName()).toMatch(/Book 1/);
  });
});
