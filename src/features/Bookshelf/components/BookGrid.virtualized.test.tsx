import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useElementSize } from "../../../hooks/useElementSize";
import type { RootState } from "../../../store/store";
import { createMockBookWithState } from "../../../test/factories";
import { testTheme } from "../../../test/theme";
import { createBasePreloadedState, renderWithProviders } from "../../../test/utils";
import { BookshelfKeyboardProvider } from "../BookshelfKeyboardContext";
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
    fireEvent.keyDown(grid, { key: "ArrowRight" }); // B000, row 0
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
    fireEvent.keyDown(grid, { key: "ArrowRight" });
    expect(grid).toHaveAttribute("aria-activedescendant");

    scrollToRow(scroller as HTMLElement, 20);

    expect(screen.queryByAltText("B000")).toBeNull();
    expect(grid).not.toHaveAttribute("aria-activedescendant");
  });
});
