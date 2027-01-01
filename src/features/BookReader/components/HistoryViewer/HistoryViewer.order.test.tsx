import { act, fireEvent, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useElementSize } from "../../../../hooks/useElementSize";
import { ViewShownContext } from "../../../../hooks/useViewShown";
import { bookOpened } from "../../../../store/actions";
import { createMockBookWithState } from "../../../../test/factories";
import { mockScrollToRow } from "../../../../test/mocks/components";
import { createBasePreloadedState, renderWithProviders } from "../../../../test/utils";
import { setSidePane } from "../../../Settings/slice";
import HistoryViewer from "./HistoryViewer";

// jsdom has no layout.
vi.mock("../../../../hooks/useElementSize");

const book = (id: number, day: number) =>
  createMockBookWithState({
    id,
    filePath: `/${id}.zip`,
    displayName: `Book ${id}`,
    lastOpenedAt: new Date(2026, 0, day).toISOString(),
  });

// Unlike in HistoryViewer.test.tsx, `openBook` is the real one, which the order depends on.
describe("HistoryViewer, a book opened from the list", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useElementSize).mockReturnValue({ width: 300, height: 360 });
  });

  const rows = () => screen.getAllByRole("option").map((row) => row.textContent?.slice(0, 6));

  /** Renders the panel and opens the third of three books from it. */
  const openThird = async () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.history.recentlyReadBooks = [book(1, 9), book(2, 8), book(3, 7)];
    const ui = (isShown: boolean) => (
      <ViewShownContext value={isShown}>
        <HistoryViewer />
      </ViewShownContext>
    );
    const view = renderWithProviders(ui(true), { preloadedState });
    await act(async () => {
      fireEvent.click(screen.getByRole("option", { name: /^Book 3,/ }));
    });
    act(() => {
      view.store.dispatch(bookOpened({ book: book(3, 10), updateHistory: true }));
    });
    const ids = () => view.store.getState().history.recentlyReadBooks.map((b) => b.id);
    return { ...view, ids, showView: (isShown: boolean) => view.rerender(ui(isShown)) };
  };

  it("stays in its place, selected and with its new date", async () => {
    await openThird();
    expect(rows()).toEqual(["Book 1", "Book 2", "Book 3"]);
    const third = screen.getByRole("option", { name: /^Book 3,/ });
    expect(third).toHaveAttribute("aria-selected", "true");
    expect(third).toHaveAccessibleName(/1\/10\/2026/);
  });

  it("is at the top once the panel was closed", async () => {
    const { ids, unmount } = await openThird();
    unmount();
    expect(ids()).toEqual([3, 1, 2]);
  });

  it("is at the top after the bookshelf was shown", async () => {
    const { ids, showView } = await openThird();
    showView(false);
    expect(ids()).toEqual([3, 1, 2]);
  });

  it("is at the top and in view after the side pane was hidden", async () => {
    const { store } = await openThird();
    const setHidden = (isHidden: boolean) =>
      act(() => {
        store.dispatch(setSidePane({ isHidden, tabIndex: 2 }));
      });

    setHidden(true);
    // A hidden list cannot be scrolled, so what it was told meanwhile does not count.
    mockScrollToRow.mockClear();
    setHidden(false);

    expect(rows()).toEqual(["Book 3", "Book 1", "Book 2"]);
    expect(mockScrollToRow).toHaveBeenCalledWith({ align: "smart", behavior: "instant", index: 0 });
  });
});
