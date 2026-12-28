import { act } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createBasePreloadedState, renderWithProviders } from "../../../../test/utils";
import { setImageIndex, setSpreadDisplayed } from "../../slice";
import ImageEntriesViewer from "./ImageEntriesViewer";

// Real react-window: its row memo is what decides which cells render on a turn.
vi.mock("react-window", async (importOriginal) => importOriginal());
// jsdom has no layout.
vi.mock("../../../../hooks/useElementSize", () => ({
  useElementSize: () => ({ width: 300, height: 740 }),
}));

const { rendered, resetRendered, record } = vi.hoisted(() => {
  const indices = new Set<number>();
  return {
    record: (index: number) => indices.add(index),
    rendered: () => [...indices].sort((a, b) => a - b),
    resetRendered: () => indices.clear(),
  };
});

// Counts the cells React renders; `memo` is kept, so a skipped cell is not counted.
vi.mock("./PageCell", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./PageCell")>();
  const memoised = actual.PageCell as unknown as { type: (props: { index: number }) => unknown };
  return {
    ...actual,
    PageCell: {
      ...memoised,
      type: (props: { index: number }) => {
        record(props.index);
        return memoised.type(props);
      },
    },
  };
});

const renderPages = (index: number, isSpreadDisplayed: boolean) => {
  const preloadedState = createBasePreloadedState();
  preloadedState.reader.entries = Array.from({ length: 30 }, (_, i) => `p${i + 1}.jpg`);
  preloadedState.reader.index = index;
  preloadedState.reader.isSpreadDisplayed = isSpreadDisplayed;
  const view = renderWithProviders(<ImageEntriesViewer />, { preloadedState });
  resetRendered();
  return view;
};

describe("ImageEntriesViewer cells", () => {
  it("renders only the old and new page's cells on a page turn", () => {
    const { store } = renderPages(1, false);

    act(() => {
      store.dispatch(setImageIndex(2));
    });

    expect(rendered()).toEqual([1, 2]);
  });

  it("renders only the old and new pairs on a spread turn", () => {
    const { store } = renderPages(2, true);

    act(() => {
      store.dispatch(setImageIndex(4));
    });

    expect(rendered()).toEqual([2, 3, 4, 5]);
  });

  it("renders only the paired cell when the spread ends", () => {
    const { store } = renderPages(2, true);

    act(() => {
      store.dispatch(setSpreadDisplayed(false));
    });

    expect(rendered()).toEqual([3]);
  });
});
