import { watchImmediate } from "@tauri-apps/plugin-fs";
import { error } from "@tauri-apps/plugin-log";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { api } from "../../../bindings/api";
import * as dragDrop from "../../../hooks/useDragDropEvent";
import { createMockBookWithState } from "../../../test/factories";
import { createReaderActionSpies } from "../../../test/readerInput";
import {
  createBasePreloadedState,
  mockSettingsCommands,
  renderWithProviders,
} from "../../../test/utils";
import * as readRed from "../slice";
import { wheelGesture } from "../utils/wheelGesture";
import BookReader from "./BookReader";

// Module-level mocks to bypass lazy loading
vi.mock("../../SidePane/components/SideTabs", () => ({
  default: () => <div data-testid="side-tabs" />,
}));
vi.mock("../../SidePane/components/SidePanels", () => ({
  default: ({ isHidden }: { isHidden: boolean }) => (
    <div data-testid="side-panels" inert={isHidden} />
  ),
}));
vi.mock("./ControlSlider", () => ({ default: () => <div data-testid="control-slider" /> }));
vi.mock("./ReaderToolbar", () => ({ default: () => <div data-testid="reader-toolbar" /> }));
vi.mock("./FileNavigator/FileNavigator", () => ({ default: () => <div /> }));
vi.mock("./ImageEntriesViewer/ImageEntriesViewer", () => ({ default: () => <div /> }));
vi.mock("./HistoryViewer/HistoryViewer", () => ({ default: () => <div /> }));
const comicMoves = createReaderActionSpies();
// What the real reading area does with a right click or the wheel: turn the page.
const readingArea = { onContextMenu: vi.fn(), onWheel: vi.fn() };
// Registers with the reader input like the real one, so routing to it can be checked.
vi.mock("./ComicReader", async () => {
  const { TestReader } = await import("../../../test/readerInput");
  const { Box } = await import("@mui/material");
  return {
    default: () => (
      <Box onContextMenu={readingArea.onContextMenu} onWheel={readingArea.onWheel}>
        <TestReader actions={comicMoves} testId="comic-reader" />
      </Box>
    ),
  };
});
vi.mock("./NovelReader", () => ({ default: () => <div data-testid="novel-reader" /> }));

vi.mock("../../../hooks/useDragDropEvent", () => ({
  useDragDropEvent: vi.fn(),
}));

vi.mock("../slice", async () => {
  const actual = await vi.importActual("../slice");
  return {
    ...actual,
    openBook: vi.fn((p: unknown) => ({ type: "reader/openBook", payload: p })),
  };
});

describe("BookReader", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("should render main sub-components", async () => {
    renderWithProviders(<BookReader />, { preloadedState: createBasePreloadedState() });
    await waitFor(() => expect(screen.getByTestId("reader-toolbar")).toBeInTheDocument());
    expect(screen.getByTestId("control-slider")).toBeInTheDocument();
  });

  // The dialog renders through a portal, but React events bubble along the component tree:
  // inside the reading area, a right click or the wheel on it would turn the page behind it.
  it("shows the adjacent-book dialog without turning the page behind it", async () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.adjacentBook.pendingConfirm = {
      book: { filePath: "/dir/book2.zip", displayName: "Book 2" },
      direction: "next",
      fromSeries: false,
    };
    renderWithProviders(<BookReader />, { preloadedState });

    const dialog = await screen.findByRole("dialog", { name: "Open next book" });
    fireEvent.contextMenu(dialog);
    fireEvent.wheel(dialog, { deltaY: 10 });

    expect(readingArea.onContextMenu).not.toHaveBeenCalled();
    expect(readingArea.onWheel).not.toHaveBeenCalled();
  });

  it("should show CircularProgress when loading", async () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.isLoading = true;

    renderWithProviders(<BookReader />, { preloadedState });
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
  });

  // A book usually loads for longer than a gesture's pause, so the spinner has to continue
  // the gesture that opened it, or the rest of a spin would turn pages in the new book.
  it("continues a wheel gesture over the loading spinner", () => {
    const hold = vi.spyOn(wheelGesture, "hold");
    onTestFinished(() => {
      hold.mockRestore();
      wheelGesture.reset();
    });
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.isLoading = true;
    renderWithProviders(<BookReader />, { preloadedState });

    fireEvent.wheel(screen.getByRole("progressbar"), { deltaY: 100 });

    expect(hold).toHaveBeenCalledTimes(1);
  });

  it("routes a key press to the open reader", async () => {
    renderWithProviders(<BookReader />, { preloadedState: createBasePreloadedState() });
    await screen.findByTestId("comic-reader");

    fireEvent.keyDown(document.body, { key: "ArrowLeft" });

    // Right to left by default, so the left arrow moves forward.
    expect(comicMoves.nextPage).toHaveBeenCalledTimes(1);
  });

  it("shows a hidden side pane with F6", async () => {
    mockSettingsCommands();
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.layout.sidePane.isHidden = true;
    const { store } = renderWithProviders(<BookReader />, { preloadedState });
    await screen.findByTestId("comic-reader");
    expect(screen.getByTestId("side-panels")).toHaveAttribute("inert");

    await userEvent.setup().keyboard("{F6}");

    expect(store.getState().settings.layout.sidePane.isHidden).toBe(false);
    expect(screen.getByTestId("side-panels")).not.toHaveAttribute("inert");
  });

  it("does not look up the last book itself", async () => {
    const state = createBasePreloadedState();
    state.settings.startup.restoreLastBook = true;

    renderWithProviders(<BookReader />, { preloadedState: state });
    await act(async () => {});

    expect(api.getLatestReadBook).not.toHaveBeenCalled();
  });

  it("watches the navigator folder even while FileNavigator is not mounted", async () => {
    const state = createBasePreloadedState();
    state.settings.fileNavigator.watchDirectoryChanges = true;
    state.fileNavigator.history = ["/a"];
    state.fileNavigator.historyIndex = 0;

    renderWithProviders(<BookReader />, { preloadedState: state });

    await waitFor(() => expect(watchImmediate).toHaveBeenCalledWith("/a", expect.any(Function)));
  });

  it("should update container when a file is dropped", async () => {
    renderWithProviders(<BookReader />, { preloadedState: createBasePreloadedState() });

    await waitFor(() => expect(dragDrop.useDragDropEvent).toHaveBeenCalled());
    const dropHandler = (
      vi.mocked(dragDrop.useDragDropEvent).mock.calls[0][0] as { onDrop: (paths: string[]) => void }
    ).onDrop;

    act(() => {
      dropHandler?.(["/dropped/file.zip"]);
    });
    await waitFor(() => {
      expect(readRed.openBook).toHaveBeenCalledWith({
        path: "/dropped/file.zip",
        origin: { kind: "dragDrop" },
      });
    });
  });

  it("should re-open when the same file is dropped again", async () => {
    renderWithProviders(<BookReader />, { preloadedState: createBasePreloadedState() });

    await waitFor(() => expect(dragDrop.useDragDropEvent).toHaveBeenCalled());
    const dropHandler = (
      vi.mocked(dragDrop.useDragDropEvent).mock.calls[0][0] as { onDrop: (paths: string[]) => void }
    ).onDrop;

    // Drop the same path twice: each drop opens it, even though the second is a no-op.
    act(() => {
      dropHandler?.(["/same/file.zip"]);
    });
    await waitFor(() => {
      expect(readRed.openBook).toHaveBeenCalledWith(
        expect.objectContaining({ path: "/same/file.zip" }),
      );
    });

    act(() => {
      dropHandler?.(["/same/file.zip"]);
    });
    await waitFor(() => {
      const sameFileCalls = vi
        .mocked(readRed.openBook)
        .mock.calls.filter((c) => (c[0] as { path: string }).path === "/same/file.zip");
      expect(sameFileCalls).toHaveLength(2);
    });
  });

  it("should save pane sizes to localStorage on change", async () => {
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");
    renderWithProviders(<BookReader />, { preloadedState: createBasePreloadedState() });

    await waitFor(
      () => {
        expect(setItemSpy).toHaveBeenCalledWith(
          "book-reader-left-pane-sizes",
          JSON.stringify([100, 900]),
        );
      },
      { timeout: 2000 },
    );
  });

  it("should handle malformed localStorage data", () => {
    localStorage.setItem("book-reader-left-pane-sizes", "invalid-json");
    renderWithProviders(<BookReader />, { preloadedState: createBasePreloadedState() });
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining("Failed to parse book-reader-left-pane-sizes"),
    );
  });

  it("should ignore non-array or non-number array in localStorage", () => {
    localStorage.setItem("book-reader-left-pane-sizes", JSON.stringify({ not: "array" }));
    renderWithProviders(<BookReader />, { preloadedState: createBasePreloadedState() });

    localStorage.setItem("book-reader-left-pane-sizes", JSON.stringify(["not", "numbers"]));
    renderWithProviders(<BookReader />, { preloadedState: createBasePreloadedState() });
  });

  it("should NOT save pane sizes to localStorage when hidden", async () => {
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.layout.sidePane.isHidden = true;

    renderWithProviders(<BookReader />, { preloadedState });

    await new Promise((resolve) => setTimeout(resolve, 1000));

    expect(setItemSpy).not.toHaveBeenCalledWith("book-reader-left-pane-sizes", expect.any(String));
  });

  describe("guidance while no book is open", () => {
    const guidance = () => screen.queryByRole("button", { name: "Open file" });
    const renderWith = (reader: Partial<readRed.ReaderState>) => {
      const preloadedState = createBasePreloadedState();
      Object.assign(preloadedState.reader, reader);
      return renderWithProviders(<BookReader />, { preloadedState });
    };
    const openPath = { history: ["/books/a.zip"], historyIndex: 0 };

    it("offers to open one, over the mounted comic reader", async () => {
      renderWith({});
      await waitFor(() => expect(guidance()).toBeInTheDocument());
      expect(screen.getByTestId("comic-reader")).toBeInTheDocument();
    });

    it("offers it also after a book could not be opened", async () => {
      renderWith({ ...openPath, loadFailed: true });
      await waitFor(() => expect(guidance()).toBeInTheDocument());
    });

    it.each<[string, Partial<readRed.ReaderState>]>([
      ["a book is open", { ...openPath, entries: ["1"], book: createMockBookWithState({ id: 1 }) }],
      ["a comic that could not be recorded is open", { ...openPath, entries: ["1"] }],
      ["a novel that could not be recorded is open", { ...openPath, isNovel: true }],
      [
        "the text of a novel could not be loaded",
        { ...openPath, isNovel: true, loadFailed: true, book: createMockBookWithState({ id: 1 }) },
      ],
      ["a book is loading", { ...openPath, isLoading: true }],
    ])("does not while %s", async (_, reader) => {
      renderWith(reader);
      await act(async () => {});
      expect(guidance()).not.toBeInTheDocument();
    });

    it("waits for the last book to be restored", async () => {
      const preloadedState = createBasePreloadedState();
      preloadedState.reader.isRestoringLastBook = true;
      const { store } = renderWithProviders(<BookReader />, { preloadedState });

      await act(async () => {});
      expect(guidance()).not.toBeInTheDocument();

      act(() => {
        store.dispatch(readRed.restoreLastBook.fulfilled(undefined, "restore", undefined));
      });
      expect(guidance()).toBeInTheDocument();
    });
  });

  describe("drop indicator", () => {
    const lastHandlers = () => {
      const last = vi.mocked(dragDrop.useDragDropEvent).mock.lastCall?.[0];
      if (!last) {
        throw new Error("useDragDropEvent was not called");
      }
      return last;
    };

    it("shows that a drop opens the book", async () => {
      renderWithProviders(<BookReader />, { preloadedState: createBasePreloadedState() });

      act(() => lastHandlers().onDrag?.());
      expect(screen.getByText("Drop to open in the reader")).toBeInTheDocument();

      act(() => lastHandlers().onLeave?.());
      expect(screen.queryByText("Drop to open in the reader")).not.toBeInTheDocument();
    });

    it("shows nothing over the reader while the bookshelf is shown", () => {
      const preloadedState = createBasePreloadedState();
      preloadedState.view.activeView = "bookshelf";
      renderWithProviders(<BookReader />, { preloadedState, view: "reader" });

      act(() => lastHandlers().onDrag?.());

      expect(screen.queryByText("Drop to open in the reader")).not.toBeInTheDocument();
      expect(lastHandlers().enabled).toBe(false);
    });
  });
});
