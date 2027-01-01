import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../../bindings/api";
import { getEntriesInDir } from "../../../../bindings/binaryApi";
import type { DirEntry, DirListing } from "../../../../domain/entities";
import { useElementSize } from "../../../../hooks/useElementSize";
import { TooltipShownContext } from "../../../../hooks/useViewShown";
import { useAppSelector } from "../../../../store/store";
import { listingBytes } from "../../../../test/factories";
import { mockScrollToRow } from "../../../../test/mocks/components";
import { createReaderActionSpies, TestReader } from "../../../../test/readerInput";
import { createBasePreloadedState, deferred, renderWithProviders } from "../../../../test/utils";
import { CommandError, ErrorCode } from "../../../../types/Error";
import { selectIsSidePaneHidden } from "../../../SidePane/selectors";
import { loadDirectory } from "../../fileNavigatorSlice";
import { ReaderInputProvider } from "../../input/ReaderInputContext";
import FileNavigator from "./FileNavigator";

// The File Navigator with the real slices; only the commands are mocked. `FileNavigator.test.tsx`
// mocks `loadDirectory`, which hides how a folder that was looked into comes on screen.

// jsdom has no layout.
vi.mock("../../../../hooks/useElementSize");

const file = (name: string): DirEntry => ({ name, isDirectory: false, lastModified: 0 });
const folder = (name: string): DirEntry => ({ name, isDirectory: true, lastModified: 0 });
/** `a01.zip` … `a20.zip`. */
const files = Array.from({ length: 20 }, (_, i) => file(`a${String(i + 1).padStart(2, "0")}.zip`));

/** What lies on the disk; the `z-` folders come last in `/dir`. */
const disk: Record<string, DirListing> = {
  "/dir": {
    hasPages: false,
    entries: [...files, folder("z-empty"), folder("z-images"), folder("z-sub")],
  },
  "/dir/z-sub": { hasPages: false, entries: files },
  "/dir/z-empty": { hasPages: false, entries: [] },
  "/dir/z-images": { hasPages: true, entries: [] },
};

/** The panel in its pane, which tells it whether it is shown, as `SidePanels` does. */
function Pane() {
  const isHidden = useAppSelector(selectIsSidePaneHidden);
  return (
    <div data-side-pane="">
      <TooltipShownContext value={!isHidden}>
        <FileNavigator />
      </TooltipShownContext>
    </div>
  );
}

describe("FileNavigator with the real store", () => {
  const user = userEvent.setup();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useElementSize).mockReturnValue({ width: 300, height: 360 });
    vi.mocked(getEntriesInDir).mockImplementation(async (path) => {
      if (!disk[path]) {
        throw new CommandError(ErrorCode.io, "not found");
      }
      return listingBytes(disk[path].hasPages, disk[path].entries);
    });
    vi.mocked(api.openBook).mockResolvedValue({
      entries: ["1.jpg"],
      isDirectory: true,
      isNovel: false,
      hasPreviews: false,
      book: null,
      recordError: null,
      historyEpoch: 0,
    });
  });

  /** Shows `path` in the pane, beside a reader that records its page turns. */
  const renderIn = (path: string, openBookPath = "/dir/a15.zip", isFullscreen = false) => {
    const preloadedState = createBasePreloadedState();
    preloadedState.fileNavigator.history = [path];
    preloadedState.fileNavigator.historyIndex = 0;
    preloadedState.fileNavigator.loadedPath = path;
    preloadedState.fileNavigator.entries = disk[path].entries;
    preloadedState.fileNavigator.hasPages = disk[path].hasPages;
    preloadedState.reader.history = [openBookPath];
    preloadedState.reader.historyIndex = 0;
    preloadedState.reader.entries = isFullscreen ? ["0.jpg"] : [];
    preloadedState.view.isFullscreen = isFullscreen;
    const actions = createReaderActionSpies();
    const view = renderWithProviders(
      <ReaderInputProvider>
        <TestReader actions={actions} testId="reader" />
        <Pane />
      </ReaderInputProvider>,
      { preloadedState },
    );
    return { ...view, actions };
  };

  const listbox = () => screen.getByRole("listbox", { name: "File Navigator" });
  const activeOption = () =>
    document.getElementById(listbox().getAttribute("aria-activedescendant") ?? "");
  const option = (name: string) => screen.getByRole("option", { name });
  const shows = (store: ReturnType<typeof renderIn>["store"], path: string) =>
    waitFor(() => expect(store.getState().fileNavigator.loadedPath).toBe(path));

  it("puts the keyboard on the first row of a folder entered from far down with Enter", async () => {
    const { store, actions } = renderIn("/dir");

    await user.keyboard("{F6}{End}{Enter}");
    await shows(store, "/dir/z-sub");

    expect(listbox()).toHaveFocus();
    expect(activeOption()).toBe(option("a01.zip"));
    expect(listbox()).toHaveAttribute("data-default-scroll-offset", "0");
    expect(getEntriesInDir).toHaveBeenCalledExactlyOnceWith("/dir/z-sub");
    await user.keyboard("{ArrowDown}");
    expect(activeOption()).toBe(option("a02.zip"));
    expect(actions.nextPage).not.toHaveBeenCalled();

    await user.keyboard("{ArrowLeft}");
    await shows(store, "/dir");
    expect(activeOption()).toBe(option("z-sub"));
  });

  it("shows a folder clicked far down from its top", async () => {
    const { store } = renderIn("/dir");
    const before = listbox();
    expect(before).not.toHaveAttribute("data-default-scroll-offset", "0");

    await user.click(option("z-sub"));
    await shows(store, "/dir/z-sub");

    expect(listbox()).not.toBe(before);
    expect(listbox()).toHaveAttribute("data-default-scroll-offset", "0");
    expect(listbox()).not.toHaveFocus();
    expect(getEntriesInDir).toHaveBeenCalledTimes(1);
  });

  it("does not jump to the open book on Escape after entering its folder", async () => {
    const { store } = renderIn("/dir", "/dir/z-sub/a15.zip");

    await user.keyboard("{F6}{End}{Enter}");
    await shows(store, "/dir/z-sub");
    mockScrollToRow.mockClear();
    await user.keyboard("{Escape}");

    expect(listbox()).not.toHaveFocus();
    expect(mockScrollToRow).not.toHaveBeenCalled();
  });

  it("keeps the keyboard in the panel in an empty folder", async () => {
    const { store } = renderIn("/dir");

    await user.keyboard("{F6}{End}{ArrowUp}{ArrowUp}{Enter}");
    await shows(store, "/dir/z-empty");
    expect(document.activeElement).toContainElement(screen.getByText("No supported files."));
    await user.keyboard("{ArrowLeft}");
    await shows(store, "/dir");

    expect(activeOption()).toBe(option("z-empty"));
  });

  it("opens a folder of images with Enter and returns the keys to the reader", async () => {
    const { store, actions } = renderIn("/dir");

    await user.keyboard("{F6}{End}{ArrowUp}{Enter}");
    await waitFor(() => expect(store.getState().reader.entries).toEqual(["1.jpg"]));

    expect(api.openBook).toHaveBeenCalledExactlyOnceWith("/dir/z-images");
    expect(store.getState().fileNavigator.loadedPath).toBe("/dir");
    expect(option("z-images")).toHaveAttribute("aria-selected", "true");
    expect(listbox()).not.toHaveFocus();
    await user.keyboard(" ");
    expect(actions.nextPage).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["Enter", "{F6}{Home}{Enter}", "/dir/a01.zip"],
    ["the menu", "{F6}{End}{ArrowUp}{ContextMenu}{ArrowDown}{Enter}", "/dir/z-images"],
  ])("opens a book with %s in full screen, which closes the panel", async (_, keys, path) => {
    const { store } = renderIn("/dir", "/dir/a15.zip", true);

    await user.keyboard(keys);
    await waitFor(() => expect(store.getState().reader.entries).toEqual(["1.jpg"]));

    expect(api.openBook).toHaveBeenCalledExactlyOnceWith(path);
    expect(store.getState().view.isOverlayPanelOpen).toBe(false);
  });

  it("is not changed by an older read that answers after a folder was entered", async () => {
    const { store } = renderIn("/dir");
    const older = deferred<ArrayBuffer>();
    vi.mocked(getEntriesInDir).mockReturnValueOnce(older.promise);
    act(() => {
      store.dispatch(loadDirectory({ dirPath: "/dir", background: true }));
    });

    await user.click(option("z-sub"));
    await shows(store, "/dir/z-sub");
    await act(async () => older.resolve(listingBytes(true, [file("late.zip")])));

    expect(store.getState().fileNavigator).toMatchObject({ hasPages: false, entries: files });
  });

  describe("the menu opened by key", () => {
    it("returns to the row on Escape", async () => {
      renderIn("/dir");

      await user.keyboard("{F6}{End}{ContextMenu}");
      expect(screen.getByRole("menuitem", { name: "Open folder" })).toHaveFocus();
      await user.keyboard("{ArrowDown}{Escape}");

      await waitFor(() => expect(listbox()).toHaveFocus());
      expect(activeOption()).toBe(option("z-sub"));
    });

    it("puts the keyboard on the first row of the folder it opens", async () => {
      const { store, actions } = renderIn("/dir");

      await user.keyboard("{F6}{End}{ContextMenu}{Enter}");
      await shows(store, "/dir/z-sub");

      await waitFor(() => expect(listbox()).toHaveFocus());
      expect(activeOption()).toBe(option("a01.zip"));
      await user.keyboard("{ArrowDown}");
      expect(activeOption()).toBe(option("a02.zip"));
      expect(actions.nextPage).not.toHaveBeenCalled();
    });

    it("opens a folder of images as a book and returns the keys to the reader", async () => {
      const { store, actions } = renderIn("/dir");

      await user.keyboard("{F6}{End}{ArrowUp}{ContextMenu}{ArrowDown}");
      expect(screen.getByRole("menuitem", { name: "Open as book" })).toHaveFocus();
      await user.keyboard("{Enter}");
      await waitFor(() => expect(store.getState().reader.entries).toEqual(["1.jpg"]));
      await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());

      expect(option("z-images")).toHaveAttribute("aria-selected", "true");
      await user.keyboard(" ");
      expect(actions.nextPage).toHaveBeenCalledTimes(1);
    });

    it.each([
      ["a folder without images", "{End}{ContextMenu}{ArrowDown}{Enter}", "/dir/z-sub"],
      ["an archive without pages of its own", "{Home}{ContextMenu}{Enter}", "/dir/a01.zip"],
    ])("shows the error for %s opened as a book", async (_, keys, path) => {
      vi.mocked(api.openBook).mockRejectedValue(
        new CommandError(ErrorCode.emptyContainer, "Empty Container Error"),
      );
      vi.mocked(getEntriesInDir).mockResolvedValue(listingBytes(false, [folder("v1")]));
      const { store } = renderIn("/dir");

      await user.keyboard(`{F6}${keys}`);
      await shows(store, path);

      expect(store.getState().errorNotification.pending).toEqual([
        { context: "open-container", code: ErrorCode.emptyContainer },
      ]);
    });
  });

  it("returns the keys to the reader after a right click's menu, also from the search box", async () => {
    const { actions } = renderIn("/dir");

    await user.type(screen.getByRole("searchbox"), "z-im");
    // Where the menu opens on the press, as on Linux, the search box still has the focus.
    fireEvent.contextMenu(option("z-images"));
    await user.click(screen.getByRole("menuitem", { name: "Open as book" }));
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());

    expect(screen.getByRole("searchbox")).not.toHaveFocus();
    await user.keyboard(" ");
    expect(actions.nextPage).toHaveBeenCalledTimes(1);
  });

  it("enters an archive that holds only folders without an error when its row was clicked", async () => {
    vi.mocked(api.openBook).mockRejectedValue(
      new CommandError(ErrorCode.emptyContainer, "Empty Container Error"),
    );
    vi.mocked(getEntriesInDir).mockResolvedValue(listingBytes(false, [folder("v1")]));
    const { store } = renderIn("/dir");

    await user.click(option("a01.zip"));
    await shows(store, "/dir/a01.zip");

    expect(option("v1")).toBeInTheDocument();
    expect(store.getState().errorNotification.pending).toEqual([]);
  });

  describe("the line in a folder of images, by key", () => {
    const line = () => screen.getByRole("button", { name: "Open this folder as a book" });

    it("takes the keyboard and opens the folder with Enter", async () => {
      const { store, actions } = renderIn("/dir");

      await user.keyboard("{F6}{End}{ArrowUp}{ArrowRight}");
      await shows(store, "/dir/z-images");
      expect(line()).toHaveFocus();
      expect(api.openBook).not.toHaveBeenCalled();

      await user.keyboard("{Enter}");
      await shows(store, "/dir");
      expect(api.openBook).toHaveBeenCalledExactlyOnceWith("/dir/z-images");
      expect(option("z-images")).toHaveAttribute("aria-selected", "true");
      expect(listbox()).not.toHaveFocus();
      await user.keyboard(" ");
      expect(actions.nextPage).toHaveBeenCalledTimes(1);
      expect(api.openBook).toHaveBeenCalledTimes(1);
    });

    it("goes back to the folder's row with Left", async () => {
      const { store } = renderIn("/dir");

      await user.keyboard("{F6}{End}{ArrowUp}{ArrowRight}");
      await shows(store, "/dir/z-images");
      await user.keyboard("{ArrowLeft}");
      await shows(store, "/dir");

      expect(listbox()).toHaveFocus();
      expect(activeOption()).toBe(option("z-images"));
    });
  });
});
