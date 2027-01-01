import { act, screen } from "@testing-library/react";
import { type ReactNode, useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ViewShownContext } from "../../../hooks/useViewShown";
import { createMockBookWithState } from "../../../test/factories";
import { createBasePreloadedState, renderWithProviders } from "../../../test/utils";
import Bookshelf from "./Bookshelf";

// The bookshelf with the real BookGrid and the real measuring.

// Allotment with its latest `onChange` reachable, so the test decides when the panes are laid out.
const allotment = vi.hoisted(() => ({ onChange: null as null | ((sizes: number[]) => void) }));
vi.mock("allotment", () => {
  const Allotment = ({
    children,
    onChange,
  }: {
    children: ReactNode;
    onChange?: (sizes: number[]) => void;
  }) => {
    allotment.onChange = onChange ?? null;
    useEffect(() => {
      onChange?.([200, 1000]);
    }, [onChange]);
    return <div>{children}</div>;
  };
  const Pane = ({ children }: { children: ReactNode }) => <div>{children}</div>;
  return { Allotment: Object.assign(Allotment, { Pane }) };
});
vi.mock("./BookshelfToolbar", () => ({ default: () => null }));
vi.mock("./MenuList", () => ({ default: () => null }));

/** The bookshelf in a view that is shown or hidden, as `MainView` renders it. */
const inView = (shown: boolean) => (
  <ViewShownContext value={shown}>
    <Bookshelf />
  </ViewShownContext>
);

/** Makes the bookshelf and the grid's container measure these widths. */
const layOutAt = (widths: { bookshelf: number; grid: number }) =>
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement,
  ) {
    const width =
      this.dataset.testid === "bookshelf"
        ? widths.bookshelf
        : this.dataset.testid === "book-grid-container"
          ? widths.grid
          : 0;
    return { width, height: 800 } as DOMRect;
  });

describe("Bookshelf resized while hidden", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("lays the grid out at the new width after the window changed while hidden", () => {
    layOutAt({ bookshelf: 1200, grid: 1000 });
    const state = createBasePreloadedState();
    state.view = { ...state.view, activeView: "bookshelf" };
    state.collection = {
      ...state.collection,
      books: [createMockBookWithState({ id: 1 })],
      status: "succeeded",
    };
    const { rerender } = renderWithProviders(inView(true), { preloadedState: state });
    // The width without the scrollbar's 10 px.
    expect(screen.getByTestId("virtualized-grid")).toHaveAttribute("data-default-width", "990");

    rerender(inView(false));
    // The window is narrower; Allotment has not laid the panes out again yet.
    layOutAt({ bookshelf: 900, grid: 1000 });
    rerender(inView(true));
    expect(screen.queryByTestId("virtualized-grid")).toBeNull();

    layOutAt({ bookshelf: 900, grid: 700 });
    act(() => allotment.onChange?.([200, 700]));
    expect(screen.getByTestId("virtualized-grid")).toHaveAttribute("data-default-width", "690");
  });
});
