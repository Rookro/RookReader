import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../../bindings/api";
import { getEntriesInDir } from "../../../../bindings/binaryApi";
import type { DirEntry, DirListing } from "../../../../domain/entities";
import { useElementSize } from "../../../../hooks/useElementSize";
import { listingBytes } from "../../../../test/factories";
import { mockScrollToRow } from "../../../../test/mocks/components";
import { createReaderActionSpies, TestReader } from "../../../../test/readerInput";
import { createBasePreloadedState, deferred, renderWithProviders } from "../../../../test/utils";
import { CommandError, ErrorCode } from "../../../../types/Error";
import { loadDirectory } from "../../fileNavigatorSlice";
import { ReaderInputProvider } from "../../input/ReaderInputContext";
import FileNavigator from "./FileNavigator";

// The File Navigator with the real slices; only the commands are mocked. `FileNavigator.test.tsx`
// mocks `loadDirectory`, which hides how a folder that was looked into comes on screen.

// jsdom has no layout.
vi.mock("../../../../hooks/useElementSize");

const file = (name: string): DirEntry => ({ name, isDirectory: false, lastModified: 0 });
const folder = (name: string): DirEntry => ({ name, isDirectory: true, lastModified: 0 });
/** `a01.zip` … `a50.zip`. */
const files = Array.from({ length: 50 }, (_, i) => file(`a${String(i + 1).padStart(2, "0")}.zip`));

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
  const renderIn = (path: string, openBookPath = "/dir/a41.zip") => {
    const preloadedState = createBasePreloadedState();
    preloadedState.fileNavigator.history = [path];
    preloadedState.fileNavigator.historyIndex = 0;
    preloadedState.fileNavigator.loadedPath = path;
    preloadedState.fileNavigator.entries = disk[path].entries;
    preloadedState.fileNavigator.hasPages = disk[path].hasPages;
    preloadedState.reader.history = [openBookPath];
    preloadedState.reader.historyIndex = 0;
    const actions = createReaderActionSpies();
    const view = renderWithProviders(
      <ReaderInputProvider>
        <TestReader actions={actions} testId="reader" />
        <div data-side-pane="">
          <FileNavigator />
        </div>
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
    const { store } = renderIn("/dir", "/dir/z-sub/a41.zip");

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
});
