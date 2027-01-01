import { debug, error } from "@tauri-apps/plugin-log";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Profiler, useEffect } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useElementSize } from "../../../../hooks/useElementSize";
import { useAppSelector } from "../../../../store/store";
import { mockScrollToRow } from "../../../../test/mocks/components";
import { createReaderActionSpies, TestReader } from "../../../../test/readerInput";
import { createBasePreloadedState, renderWithProviders } from "../../../../test/utils";
import { setActiveView } from "../../../MainView/slice";
import { ReaderInputProvider } from "../../input/ReaderInputContext";
import * as ReadReducer from "../../slice";
import ImageEntriesViewer from "./ImageEntriesViewer";

// Mock SidePanelHeader
vi.mock("../../../SidePane/components/SidePanelHeader", () => ({
  default: ({ title }: { title: string }) => <div data-testid="side-panel-header">{title}</div>,
}));

// jsdom has no layout.
vi.mock("../../../../hooks/useElementSize");

// Mock actions
vi.mock("../../slice", async () => {
  const actual = await vi.importActual("../../slice");
  return {
    ...actual,
    setImageIndex: vi.fn((payload: number) => ({ type: "reader/setImageIndex", payload })),
  };
});

const pages = (count: number) => Array.from({ length: count }, (_, i) => `p${i + 1}.jpg`);

/** Calls `onPageEffect` from a passive effect whenever the current page changes. */
function PageEffectProbe({ onPageEffect }: { onPageEffect: (index: number) => void }) {
  const index = useAppSelector((state) => state.reader.index);
  useEffect(() => {
    onPageEffect(index);
  }, [index, onPageEffect]);
  return null;
}

describe("ImageEntriesViewer", () => {
  const user = userEvent.setup();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useElementSize).mockReturnValue({ width: 300, height: 360 });
  });

  it("should render SidePanelHeader", () => {
    renderWithProviders(<ImageEntriesViewer />, { preloadedState: createBasePreloadedState() });
    expect(screen.getByTestId("side-panel-header")).toBeInTheDocument();
  });

  it("should show 'no pages' message when entries is empty", () => {
    renderWithProviders(<ImageEntriesViewer />, { preloadedState: createBasePreloadedState() });
    expect(screen.getByText("No pages.")).toBeInTheDocument();
  });

  it("should render list items when entries are present", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.entries = ["p1.jpg", "p2.jpg"];

    renderWithProviders(<ImageEntriesViewer />, { preloadedState });
    expect(screen.getByText("p1.jpg")).toBeInTheDocument();
    expect(screen.getByText("p2.jpg")).toBeInTheDocument();
  });

  it("should select only the current page when a single page is displayed", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.entries = ["p1.jpg", "p2.jpg", "p3.jpg"];
    preloadedState.reader.index = 1;
    preloadedState.reader.isSpreadDisplayed = false;

    renderWithProviders(<ImageEntriesViewer />, { preloadedState });

    const buttons = screen.getAllByRole("option");
    expect(buttons[0]).not.toHaveClass("Mui-selected");
    expect(buttons[1]).toHaveClass("Mui-selected");
    expect(buttons[2]).not.toHaveClass("Mui-selected");
  });

  it("should select both displayed pages when a spread is displayed", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.entries = ["p1.jpg", "p2.jpg", "p3.jpg"];
    preloadedState.reader.index = 1;
    preloadedState.reader.isSpreadDisplayed = true;

    renderWithProviders(<ImageEntriesViewer />, { preloadedState });

    const buttons = screen.getAllByRole("option");
    expect(buttons[0]).not.toHaveClass("Mui-selected");
    expect(buttons[1]).toHaveClass("Mui-selected");
    expect(buttons[2]).toHaveClass("Mui-selected");
  });

  it("should not select a page past the end of the list on the last spread", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.entries = ["p1.jpg", "p2.jpg"];
    preloadedState.reader.index = 1;
    preloadedState.reader.isSpreadDisplayed = true;

    renderWithProviders(<ImageEntriesViewer />, { preloadedState });

    const buttons = screen.getAllByRole("option");
    expect(buttons).toHaveLength(2);
    expect(buttons[1]).toHaveClass("Mui-selected");
  });

  it("should dispatch setImageIndex when an item is clicked", async () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.entries = ["p1.jpg", "p2.jpg"];

    renderWithProviders(<ImageEntriesViewer />, { preloadedState });

    // The mock renders all items
    const rowButton = screen.getAllByRole("option")[1]; // Click second item
    await user.click(rowButton);

    expect(ReadReducer.setImageIndex).toHaveBeenCalledWith(1);
  });

  it("returns Space to the reader after a row is clicked", async () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.entries = ["p1.jpg", "p2.jpg", "p3.jpg"];
    const actions = createReaderActionSpies();
    const { store } = renderWithProviders(
      <ReaderInputProvider>
        <TestReader actions={actions} />
        <ImageEntriesViewer />
      </ReaderInputProvider>,
      { preloadedState },
    );

    await user.click(screen.getAllByRole("option")[2]);
    expect(document.activeElement).toBe(document.body);
    // As if the page had turned since.
    act(() => {
      store.dispatch(ReadReducer.setImageIndex(0));
    });
    await user.keyboard(" ");

    expect(actions.nextPage).toHaveBeenCalledTimes(1);
    // The row was not clicked again.
    expect(store.getState().reader.index).toBe(0);
  });

  it("scrolls to the current row without logging", async () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.entries = ["p1.jpg", "p2.jpg", "p3.jpg"];
    preloadedState.reader.index = 2;
    preloadedState.reader.isNovel = true;

    renderWithProviders(<ImageEntriesViewer />, { preloadedState });

    await waitFor(() => {
      expect(mockScrollToRow).toHaveBeenCalledWith({
        align: "smart",
        behavior: "instant",
        index: 2,
      });
    });
    expect(debug).not.toHaveBeenCalled();
  });

  describe("keyboard", () => {
    const threePages = () => {
      const preloadedState = createBasePreloadedState();
      preloadedState.reader.isNovel = true;
      preloadedState.reader.entries = ["p1.jpg", "p2.jpg", "p3.jpg"];
      preloadedState.reader.index = 1;
      return preloadedState;
    };

    /** Renders the panel inside the side pane, next to a reader that records its page turns. */
    const renderInPane = (preloadedState = threePages()) => {
      const actions = createReaderActionSpies();
      const view = renderWithProviders(
        <ReaderInputProvider>
          <TestReader actions={actions} />
          <div data-side-pane="">
            <ImageEntriesViewer />
          </div>
        </ReaderInputProvider>,
        { preloadedState },
      );
      return { ...view, actions };
    };

    it("lands on the current page when the pane is entered", async () => {
      renderInPane();

      await user.keyboard("{F6}");

      const listbox = screen.getByRole("listbox", { name: "Pages" });
      expect(listbox).toHaveFocus();
      expect(listbox).toHaveAttribute(
        "aria-activedescendant",
        screen.getByRole("option", { name: "p2.jpg" }).id,
      );
    });

    it("moves with the arrow keys without turning the page", async () => {
      const { actions } = renderInPane();

      await user.keyboard("{F6}{ArrowDown}");

      expect(screen.getByRole("listbox")).toHaveAttribute(
        "aria-activedescendant",
        screen.getByRole("option", { name: "p3.jpg" }).id,
      );
      expect(actions.nextPage).not.toHaveBeenCalled();
    });

    it("scrolls to the current page when the pane is entered before the panel mounts", async () => {
      const preloadedState = createBasePreloadedState();
      preloadedState.reader.isNovel = true;
      preloadedState.reader.entries = pages(50);
      preloadedState.reader.index = 40;
      const actions = createReaderActionSpies();
      const ui = (showPanel: boolean) => (
        <ReaderInputProvider>
          <TestReader actions={actions} />
          <div data-side-pane="">{showPanel && <ImageEntriesViewer />}</div>
        </ReaderInputProvider>
      );
      // As with Ctrl+Tab, the request waits for the panel to mount.
      const { rerender } = renderWithProviders(ui(false), { preloadedState });
      await user.keyboard("{F6}");
      rerender(ui(true));

      expect(screen.getByRole("listbox")).toHaveFocus();
      expect(mockScrollToRow).toHaveBeenCalledWith({
        align: "smart",
        behavior: "instant",
        index: 40,
      });
    });

    it("keeps the active page, not the current one, in view while the list has focus", async () => {
      renderInPane();

      await user.keyboard("{F6}{ArrowDown}");

      expect(mockScrollToRow).toHaveBeenLastCalledWith({
        align: "smart",
        behavior: "instant",
        index: 2,
      });
    });

    it("does not follow a page turn while the keyboard is in the list", async () => {
      const { store } = renderInPane();
      await user.keyboard("{F6}{ArrowDown}");
      mockScrollToRow.mockClear();

      act(() => {
        store.dispatch(ReadReducer.setImageIndex(0));
      });

      expect(mockScrollToRow).not.toHaveBeenCalled();
    });

    it("focuses the list once it mounts when the pane is entered before its height is known", async () => {
      vi.mocked(useElementSize).mockReturnValue({ width: 0, height: 0 });
      const actions = createReaderActionSpies();
      const ui = () => (
        <ReaderInputProvider>
          <TestReader actions={actions} />
          <div data-side-pane="">
            <ImageEntriesViewer />
          </div>
        </ReaderInputProvider>
      );
      const { rerender } = renderWithProviders(ui(), { preloadedState: threePages() });
      await user.keyboard("{F6}");

      vi.mocked(useElementSize).mockReturnValue({ width: 300, height: 360 });
      rerender(ui());

      expect(screen.getByRole("listbox")).toHaveFocus();
    });

    it("jumps to the active page with Enter and returns the keys to the reader", async () => {
      const { store, actions } = renderInPane();

      await user.keyboard("{F6}{ArrowDown}{Enter}");
      expect(store.getState().reader.index).toBe(2);

      await user.keyboard("{ArrowDown}");
      expect(actions.nextPage).toHaveBeenCalledTimes(1);
    });

    it("makes a clicked page the active row", async () => {
      renderInPane();

      await user.click(screen.getByRole("option", { name: "p3.jpg" }));

      expect(screen.getByRole("listbox")).toHaveAttribute(
        "aria-activedescendant",
        screen.getByRole("option", { name: "p3.jpg" }).id,
      );
    });

    it("keeps the page turning after a right-click on a row", async () => {
      const { actions } = renderInPane();

      await user.pointer({
        keys: "[MouseRight]",
        target: screen.getByRole("option", { name: "p2.jpg" }),
      });
      await user.keyboard("{ArrowDown}");

      expect(actions.nextPage).toHaveBeenCalledTimes(1);
    });

    it("keeps the page turning after a click on the list's empty area", async () => {
      const { actions } = renderInPane();

      await user.click(screen.getByRole("listbox"));
      await user.keyboard("{ArrowDown}");

      expect(actions.nextPage).toHaveBeenCalledTimes(1);
    });

    it("keeps the page turning after a click on the panel's title", async () => {
      const { actions } = renderInPane();

      await user.click(screen.getByTestId("side-panel-header"));
      await user.keyboard("{ArrowDown}");

      expect(actions.nextPage).toHaveBeenCalledTimes(1);
    });

    it("keeps the page turning after a click on the 'no pages' message", async () => {
      const { actions } = renderInPane(createBasePreloadedState());

      await user.click(screen.getByText("No pages."));
      await user.keyboard("{ArrowDown}");

      expect(actions.nextPage).toHaveBeenCalledTimes(1);
    });

    it("keeps the page turning after a click on the panel's title while the list has focus", async () => {
      const { actions } = renderInPane();

      await user.keyboard("{F6}");
      await user.click(screen.getByTestId("side-panel-header"));
      await user.keyboard("{ArrowDown}");

      expect(actions.nextPage).toHaveBeenCalledTimes(1);
    });

    it("logs a failed keyboard scroll", async () => {
      renderInPane();
      await waitFor(() => expect(mockScrollToRow).toHaveBeenCalled());
      mockScrollToRow.mockImplementationOnce(() => {
        throw new Error("Scroll failed");
      });

      await user.keyboard("{F6}");

      expect(error).toHaveBeenCalledWith(expect.stringContaining("Failed to scroll to row 1"));
    });

    it("focuses the panel when there are no pages", async () => {
      const { actions } = renderInPane(createBasePreloadedState());

      await user.keyboard("{F6}");
      expect(document.activeElement).toBe(screen.getByTestId("side-panel-header").parentElement);

      await user.keyboard("{ArrowDown}");
      expect(actions.nextPage).not.toHaveBeenCalled();
    });
  });

  it("should log error if scrollToRow fails", async () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.entries = ["p1.jpg"];
    preloadedState.reader.index = 0;

    mockScrollToRow.mockImplementationOnce(() => {
      throw new Error("Scroll failed");
    });

    renderWithProviders(<ImageEntriesViewer />, { preloadedState });

    await waitFor(() => {
      expect(error).toHaveBeenCalledWith(expect.stringContaining("Failed to scroll to row 0"));
    });
  });

  it("measures the list's box by its height only, even while there are no pages", () => {
    renderWithProviders(<ImageEntriesViewer />, { preloadedState: createBasePreloadedState() });

    const [ref, , , requires] = vi.mocked(useElementSize).mock.calls[0];
    expect(ref.current).toBeInstanceOf(HTMLElement);
    expect(requires).toBe("height");
  });

  it("waits for the list's height before mounting the list", () => {
    vi.mocked(useElementSize).mockReturnValue({ width: 0, height: 0 });
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.entries = pages(3);
    const { rerender } = renderWithProviders(<ImageEntriesViewer />, { preloadedState });
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();

    vi.mocked(useElementSize).mockReturnValue({ width: 300, height: 360 });
    rerender(<ImageEntriesViewer />);

    expect(screen.getByRole("listbox")).toHaveAttribute("data-default-height", "360");
  });

  it("mounts the list in a pane whose width is 0", () => {
    vi.mocked(useElementSize).mockReturnValue({ width: 0, height: 360 });
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.entries = pages(3);

    renderWithProviders(<ImageEntriesViewer />, { preloadedState });

    expect(screen.getByRole("listbox")).toBeInTheDocument();
  });

  it.each([
    ["centred when it is below the first screen", 40, "1278"],
    ["at the top when it is on the first screen", 3, "0"],
  ])("starts the list at the current page, %s", (_label, index, offset) => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.isNovel = true;
    preloadedState.reader.entries = pages(50);
    preloadedState.reader.index = index;

    renderWithProviders(<ImageEntriesViewer />, { preloadedState });

    expect(screen.getByRole("listbox")).toHaveAttribute("data-default-scroll-offset", offset);
  });

  it("starts a book loaded with the tab open at its page", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.isNovel = true;
    const { store } = renderWithProviders(<ImageEntriesViewer />, { preloadedState });

    act(() => {
      store.dispatch(ReadReducer.setEntries(pages(50)));
      store.dispatch(ReadReducer.setImageIndex(40));
    });

    expect(screen.getByRole("listbox")).toHaveAttribute("data-default-scroll-offset", "1278");
  });

  it("scrolls to a turned-to page without waiting on a timer", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.isNovel = true;
    preloadedState.reader.entries = pages(50);
    const { store } = renderWithProviders(<ImageEntriesViewer />, { preloadedState });
    mockScrollToRow.mockClear();

    act(() => {
      store.dispatch(ReadReducer.setImageIndex(30));
    });

    // No timers advanced, nothing awaited.
    expect(mockScrollToRow).toHaveBeenCalledWith({
      align: "smart",
      behavior: "instant",
      index: 30,
    });
  });

  it("scrolls in the commit's layout phase, before passive effects", () => {
    // Rendered before the panel: its passive effect runs after every layout effect of the
    // commit, but before the panel's own passive effects.
    const callsAtPassive: number[] = [];
    const recordCalls = () => {
      callsAtPassive.push(mockScrollToRow.mock.calls.length);
    };
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.isNovel = true;
    preloadedState.reader.entries = pages(50);
    const { store } = renderWithProviders(
      <>
        <PageEffectProbe onPageEffect={recordCalls} />
        <ImageEntriesViewer />
      </>,
      { preloadedState },
    );
    mockScrollToRow.mockClear();
    callsAtPassive.length = 0;

    act(() => {
      store.dispatch(ReadReducer.setImageIndex(30));
    });

    expect(callsAtPassive).toEqual([1]);
  });

  it("measures the list's box afresh when the reader is shown again", () => {
    // Like the real hook: nothing is measured while disabled.
    vi.mocked(useElementSize).mockImplementation((_ref, _debounce, enabled) =>
      enabled ? { width: 300, height: 360 } : { width: 0, height: 0 },
    );
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.isNovel = true;
    preloadedState.reader.entries = pages(50);
    const { store } = renderWithProviders(<ImageEntriesViewer />, {
      preloadedState,
      view: "reader",
    });

    act(() => {
      store.dispatch(setActiveView("bookshelf"));
    });
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();

    act(() => {
      store.dispatch(ReadReducer.setImageIndex(40));
      store.dispatch(setActiveView("reader"));
    });
    expect(screen.getByRole("listbox")).toHaveAttribute("data-default-scroll-offset", "1278");
  });

  it("marks the current page on its first commit", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.entries = ["p1.jpg", "p2.jpg", "p3.jpg"];
    preloadedState.reader.index = 2;
    const selectedAtMount: boolean[] = [];
    renderWithProviders(
      <Profiler
        id="pages"
        onRender={(_id, phase) => {
          if (phase === "mount") {
            selectedAtMount.push(
              screen.getAllByRole("option")[2].classList.contains("Mui-selected"),
            );
          }
        }}
      >
        <ImageEntriesViewer />
      </Profiler>,
      { preloadedState },
    );
    expect(selectedAtMount).toEqual([true]);
  });

  it("commits once per page turn", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.entries = ["p1.jpg", "p2.jpg", "p3.jpg"];
    const onRender = vi.fn();
    const { store } = renderWithProviders(
      <Profiler id="pages" onRender={onRender}>
        <ImageEntriesViewer />
      </Profiler>,
      { preloadedState },
    );
    onRender.mockClear();
    act(() => {
      store.dispatch({ type: "reader/setImageIndex", payload: 2 });
    });
    expect(onRender).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole("option")[2]).toHaveClass("Mui-selected");
  });

  it("selects nothing when the book has no pages", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.entries = [];
    preloadedState.reader.index = 0;
    renderWithProviders(<ImageEntriesViewer />, { preloadedState });
    expect(screen.queryByRole("option", { selected: true })).not.toBeInTheDocument();
  });
});
