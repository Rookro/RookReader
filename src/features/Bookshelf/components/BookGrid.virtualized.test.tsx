import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { useElementSize } from "../../../hooks/useElementSize";
import type { RootState } from "../../../store/store";
import { createMockBookWithState } from "../../../test/factories";
import { testTheme } from "../../../test/theme";
import { createBasePreloadedState, renderWithProviders } from "../../../test/utils";
import { setSettings } from "../../Settings/slice";
import {
  type BookshelfKeyboardApi,
  BookshelfKeyboardProvider,
  useBookshelfKeyboard,
} from "../BookshelfKeyboardContext";
import { fetchBooksInSelectedCollection, setSelectedCollection } from "../slice";
import BookGrid from "./BookGrid";
import { focusRingShadow } from "./focusRing";

// The real react-window, so cells scrolled out of view unmount and overscan rows stay mounted.
vi.unmock("react-window");
vi.mock("../../../hooks/useElementSize");
vi.mock("./BookshelfToolbar", () => ({ default: () => null }));

/** The element's box-shadow, with the separators emotion drops normalized away. */
const shadowOf = (element: HTMLElement) =>
  getComputedStyle(element).boxShadow.replace(/,\s*/g, ",");
const ring = focusRingShadow(testTheme, null, null).replace(/,\s*/g, ",");

// 200 books, 5 columns of 190 x 300 at 1000 x 800: 40 rows, 2 or 3 visible, 2 overscan rows.
const books = Array.from({ length: 200 }, (_, i) =>
  createMockBookWithState({
    id: i + 1,
    displayName: `B${String(i).padStart(3, "0")}`,
    seriesId: null,
    tagIds: [],
  }),
);
const ROW_HEIGHT = 300;

let keyboard: BookshelfKeyboardApi | null = null;
/** Hands the bookshelf's keyboard API to the test. */
const Probe = () => {
  keyboard = useBookshelfKeyboard();
  return null;
};

const renderGrid = () => {
  const state: RootState = createBasePreloadedState();
  state.collection = { ...state.collection, books, status: "succeeded" };
  state.settings = {
    ...state.settings,
    bookshelf: { ...state.settings.bookshelf, sortOrder: "name_asc" },
  };
  state.view = { ...state.view, activeView: "bookshelf" };
  const utils = renderWithProviders(
    <BookshelfKeyboardProvider isActive>
      <Probe />
      <BookGrid />
    </BookshelfKeyboardProvider>,
    { preloadedState: state },
  );
  const grid = screen.getByTestId("book-grid-container");
  const scroller = grid.querySelector<HTMLElement>('[role="presentation"]');
  return { ...utils, grid, scroller };
};

/** Scrolls the react-window element to `rows` rows down. */
const scrollToRow = (scroller: HTMLElement, rows: number) => {
  act(() => {
    scroller.scrollTop = rows * ROW_HEIGHT;
    fireEvent.scroll(scroller);
  });
};

describe("BookGrid with the real react-window", () => {
  beforeEach(() => {
    vi.mocked(useElementSize).mockReturnValue({ width: 1000, height: 800 });
  });

  it("only some rows are rendered", () => {
    renderGrid();
    const rendered = screen.getAllByRole("img").length;
    expect(rendered).toBeGreaterThan(0);
    expect(rendered).toBeLessThan(books.length);
  });

  it("a focused card scrolled into the overscan rows loses its ring and tooltip", async () => {
    const { grid, scroller } = renderGrid();
    act(() => grid.focus());
    fireEvent.keyDown(grid, { key: "Home" }); // B000, row 0
    const card = () => screen.getByAltText("B000").closest(".MuiCard-root") as HTMLElement;
    expect(shadowOf(card())).toBe(ring);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("B000");

    scrollToRow(scroller as HTMLElement, 2);

    expect(screen.getByAltText("B000")).toBeInTheDocument();
    expect(shadowOf(card())).not.toBe(ring);
    await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());
  });

  it("a focused card scrolled out of the DOM leaves no aria-activedescendant", () => {
    const { grid, scroller } = renderGrid();
    fireEvent.keyDown(grid, { key: "Home" });
    expect(grid).toHaveAttribute("aria-activedescendant");

    scrollToRow(scroller as HTMLElement, 20);

    expect(screen.queryByAltText("B000")).toBeNull();
    expect(grid).not.toHaveAttribute("aria-activedescendant");
  });

  it("a request scrolls to its item in the grid that mounts after another collection loaded", () => {
    const { store } = renderGrid();
    const scrolledTo: (number | undefined)[] = [];
    HTMLElement.prototype.scrollTo = function (this: HTMLElement, options?: unknown) {
      scrolledTo.push((options as ScrollToOptions).top);
    } as typeof HTMLElement.prototype.scrollTo;
    onTestFinished(() => {
      Reflect.deleteProperty(HTMLElement.prototype, "scrollTo");
    });
    act(() => {
      store.dispatch(setSelectedCollection(3));
      keyboard?.requestGridFocusOnItem("book:150"); // index 149: row 29
    });
    act(() => {
      store.dispatch(fetchBooksInSelectedCollection.pending("r1", 3));
    });
    scrolledTo.length = 0;
    act(() => {
      store.dispatch(fetchBooksInSelectedCollection.fulfilled(books, "r1", 3));
    });

    // Scrolled so far that row 29 is within the 800 px shown.
    expect(scrolledTo.at(-1)).toBeGreaterThan(29 * ROW_HEIGHT - 800);
  });

  describe("the menu key on a card scrolled out of view", () => {
    /**
     * Focuses B000, then scrolls it out of the DOM with the wheel. Without `scrollTo`, react-window
     * renders a requested cell at once; a browser renders it only on the scroll event that follows.
     */
    const scrolledAway = () => {
      const utils = renderGrid();
      (utils.scroller as HTMLElement).scrollTo = vi.fn();
      act(() => utils.grid.focus());
      fireEvent.keyDown(utils.grid, { key: "Home" });
      scrollToRow(utils.scroller as HTMLElement, 20);
      expect(screen.queryByAltText("B000")).toBeNull();
      return utils;
    };
    /** Gives the first cell a box at (100, 20)-(290, 320). */
    const placeFirstCell = () =>
      vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
        this: HTMLElement,
      ) {
        return (
          this.id.endsWith("-0")
            ? { left: 100, top: 20, right: 290, bottom: 320, width: 190, height: 300 }
            : { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }
        ) as DOMRect;
      });

    it("opens its menu once the card is rendered, at the card", () => {
      const spy = placeFirstCell();
      const { grid, scroller } = scrolledAway();
      fireEvent.keyDown(grid, { key: "ContextMenu" });
      expect(screen.queryByRole("menu")).toBeNull();

      scrollToRow(scroller as HTMLElement, 0);

      const paper = screen.getByRole("menu").closest(".MuiPaper-root") as HTMLElement;
      expect(paper.style.left).toBe("100px");
      expect(paper.style.top).toBe("320px");
      spy.mockRestore();
    });

    it("keeps the waiting menu while the menu key is held", () => {
      const { grid, scroller } = scrolledAway();
      fireEvent.keyDown(grid, { key: "ContextMenu" });
      fireEvent.keyDown(grid, { key: "ContextMenu", repeat: true });
      scrollToRow(scroller as HTMLElement, 0);
      expect(screen.getByRole("menu")).toBeInTheDocument();
    });

    it("drops the waiting menu when the grid loses focus", () => {
      const { grid, scroller } = scrolledAway();
      fireEvent.keyDown(grid, { key: "ContextMenu" });
      act(() => grid.blur());
      scrollToRow(scroller as HTMLElement, 0);
      expect(screen.queryByRole("menu")).toBeNull();
    });

    it("drops the waiting menu on another key or a pointer press", () => {
      const { grid, scroller } = scrolledAway();
      fireEvent.keyDown(grid, { key: "ContextMenu" });
      fireEvent.keyDown(grid, { key: "X" });
      scrollToRow(scroller as HTMLElement, 0);
      expect(screen.queryByRole("menu")).toBeNull();

      scrollToRow(scroller as HTMLElement, 20);
      fireEvent.keyDown(grid, { key: "ContextMenu" });
      fireEvent.pointerDown(grid);
      scrollToRow(scroller as HTMLElement, 0);
      expect(screen.queryByRole("menu")).toBeNull();
    });

    it("drops the waiting menu when another collection loads", () => {
      const { grid, store } = scrolledAway();
      fireEvent.keyDown(grid, { key: "ContextMenu" });
      act(() => {
        store.dispatch(fetchBooksInSelectedCollection.pending("r1", null));
      });
      act(() => {
        store.dispatch(fetchBooksInSelectedCollection.fulfilled(books, "r1", null));
      });
      expect(screen.getByAltText("B000")).toBeInTheDocument();
      expect(screen.queryByRole("menu")).toBeNull();
    });

    it("opens the waiting menu when a new order brings its card into view", () => {
      const { grid, scroller, store } = scrolledAway();
      for (let i = 0; i < 17; i++) {
        fireEvent.keyDown(grid, { key: "ArrowDown" }); // to B085, row 17; row 20 stays shown
      }
      scrollToRow(scroller as HTMLElement, 20);
      expect(screen.queryByAltText("B085")).toBeNull();
      fireEvent.keyDown(grid, { key: "ContextMenu" });
      expect(screen.queryByRole("menu")).toBeNull();

      const { settings } = store.getState();
      act(() => {
        // B085 moves to row 22.
        store.dispatch(
          setSettings({
            ...settings,
            bookshelf: { ...settings.bookshelf, sortOrder: "name_desc" },
          }),
        );
      });
      expect(screen.getByAltText("B085")).toBeInTheDocument();
      expect(screen.getByRole("menu")).toBeInTheDocument();
    });

    it("drops the waiting menu when its item goes", () => {
      const { grid, scroller, store } = scrolledAway();
      fireEvent.keyDown(grid, { key: "ContextMenu" });
      act(() => {
        store.dispatch(fetchBooksInSelectedCollection.pending("r1", null));
        store.dispatch(fetchBooksInSelectedCollection.fulfilled(books.slice(1), "r1", null));
      });
      scrollToRow(scroller as HTMLElement, 0);
      expect(screen.queryByRole("menu")).toBeNull();
    });
  });
});
