import { act } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useElementSize } from "../../../hooks/useElementSize";
import { readingProgressChanged } from "../../../store/actions";
import { createMockBookWithState } from "../../../test/factories";
import { createBasePreloadedState, renderWithProviders } from "../../../test/utils";
import BookGrid from "./BookGrid";

// The grid re-renders while it mounts (once measured, once its handle arrives) and on every
// library event. The parts around it take stable props and must not render along.
const { count, resetCounts, counted } = vi.hoisted(() => {
  const renders = new Map<string, number>();
  const record = (id: string) => renders.set(id, (renders.get(id) ?? 0) + 1);
  type Memo = { $$typeof: symbol; type: (props: object) => unknown };
  return {
    record,
    count: (id: string) => renders.get(id) ?? 0,
    resetCounts: () => renders.clear(),
    /**
     * Counts each time React renders the module's default component. A `memo` wrapper is kept,
     * so a render it skips is not counted.
     */
    counted: async (actual: { default: unknown }, id: string) => {
      const { createElement } = await import("react");
      const component = actual.default as Memo | ((props: object) => unknown);
      if (typeof component === "function") {
        return {
          ...actual,
          default: (props: object) => {
            record(id);
            return createElement(component as (props: object) => null, props);
          },
        };
      }
      return {
        ...actual,
        default: {
          ...component,
          type: (props: object) => {
            record(id);
            return component.type(props);
          },
        },
      };
    },
  };
});

vi.mock("./BookshelfToolbar", async (importOriginal) => counted(await importOriginal(), "toolbar"));
vi.mock("./GridSizeControl", async (importOriginal) =>
  counted(await importOriginal(), "sizeControl"),
);
vi.mock("./SelectionActionBar", async (importOriginal) =>
  counted(await importOriginal(), "selectionBar"),
);
vi.mock("./Dialog/BookshelfDialogs", async (importOriginal) =>
  counted(await importOriginal(), "dialogs"),
);
vi.mock("../../../hooks/useElementSize");
// Collects each `onCellsRendered` the grid is given: react-window reports the cells again for a new
// one.
const { cellsRenderedCallbacks } = vi.hoisted(() => ({ cellsRenderedCallbacks: new Set() }));
vi.mock("react-window", async () => {
  const { useState } = await import("react");
  return {
    Grid: ({ onCellsRendered }: { onCellsRendered: unknown }) => {
      cellsRenderedCallbacks.add(onCellsRendered);
      return null;
    },
    useGridCallbackRef: (initial: unknown) => useState(initial),
  };
});

const books = [1, 2, 3].map((id) =>
  createMockBookWithState({ id, displayName: `Book ${id}`, filePath: `/b/${id}.zip` }),
);

describe("BookGrid's surrounding parts", () => {
  beforeEach(() => {
    resetCounts();
    cellsRenderedCallbacks.clear();
    vi.mocked(useElementSize).mockReturnValue({ width: 1000, height: 800 });
  });

  it("do not render again when only the grid's items change", () => {
    const state = createBasePreloadedState();
    state.view.activeView = "bookshelf";
    state.collection = { ...state.collection, books, status: "succeeded" };
    const { store } = renderWithProviders(<BookGrid />, { preloadedState: state });
    expect(count("toolbar")).toBeGreaterThan(0);
    resetCounts();

    act(() => {
      store.dispatch(
        readingProgressChanged({
          bookId: 2,
          lastReadPageIndex: 5,
          cfi: null,
          progress: null,
          lastOpenedAt: null,
        }),
      );
    });

    expect(count("toolbar")).toBe(0);
    expect(count("sizeControl")).toBe(0);
    expect(count("selectionBar")).toBe(0);
    expect(count("dialogs")).toBe(0);
  });

  it("react-window gets the same onCellsRendered when only the items change", () => {
    const state = createBasePreloadedState();
    state.view.activeView = "bookshelf";
    state.collection = { ...state.collection, books, status: "succeeded" };
    const { store } = renderWithProviders(<BookGrid />, { preloadedState: state });

    act(() => {
      store.dispatch(
        readingProgressChanged({
          bookId: 2,
          lastReadPageIndex: 5,
          cfi: null,
          progress: null,
          lastOpenedAt: null,
        }),
      );
    });

    expect(cellsRenderedCallbacks.size).toBe(1);
  });
});
