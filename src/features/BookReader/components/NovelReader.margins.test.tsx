import { fireEvent, screen, waitFor } from "@testing-library/react";
import type { Book, View } from "foliate-js/view.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createBasePreloadedState, renderWithProviders } from "../../../test/utils";
import type { CommandError } from "../../../types/Error";
import { ReaderInputProvider } from "../input/ReaderInputContext";
import NovelReader from "./NovelReader";

// Kept: the real module would define <foliate-view> before the tests register their own.
vi.mock("foliate-js/view.js", () => ({}));
const novel = vi.hoisted(() => ({
  open: vi.fn<() => Promise<Book>>(),
  paths: [] as string[],
  loaders: [] as Array<{
    onReadError: (error: CommandError) => void;
    dispose: ReturnType<typeof vi.fn>;
    lastError: CommandError | null;
  }>,
}));
vi.mock("../utils/novelLoader", () => ({
  NovelEntryLoader: class {
    lastError: CommandError | null = null;
    dispose = vi.fn();
    onReadError: (error: CommandError) => void;
    constructor(path: string, onReadError: (error: CommandError) => void) {
      novel.paths.push(path);
      this.onReadError = onReadError;
      novel.loaders.push(this);
    }
    open() {
      return novel.open();
    }
  },
}));

const filePath = "/path/to/novel.epub";

/** The reader inside the input provider that BookReader mounts around it. */
const renderReader = () => {
  const preloadedState = createBasePreloadedState();
  preloadedState.reader = { ...preloadedState.reader, history: [filePath], isNovel: true };
  return renderWithProviders(
    <ReaderInputProvider>
      <NovelReader filePath={filePath} />
    </ReaderInputProvider>,
    { preloadedState },
  );
};

/** The foliate-view element inside the viewer box, where margin clicks start. */
const foliateView = (): Element => {
  const view = screen.getByTestId("novel-viewer").querySelector("foliate-view");
  expect(view).not.toBeNull();
  return view as Element;
};

// Clicks on foliate-js's margins bubble out of its shadow roots to the viewer box.
describe("BookReader/NovelReader margins", () => {
  let mockView: Partial<View> & { [key: string]: unknown };
  const originalCreateElement = document.createElement;

  beforeEach(() => {
    vi.clearAllMocks();
    novel.paths.length = 0;
    novel.loaders.length = 0;
    novel.open.mockResolvedValue({
      sections: [],
      toc: [],
      destroy: vi.fn(),
      transformTarget: new EventTarget(),
    } as unknown as Book);

    mockView = {
      open: vi.fn(() => Promise.resolve()),
      init: vi.fn(() => Promise.resolve()),
      close: vi.fn(),
      remove: vi.fn(),
      next: vi.fn(() => Promise.resolve()),
      prev: vi.fn(() => Promise.resolve()),
      lastLocation: { cfi: "initial", section: { current: 0, total: 1 } },
    };

    vi.spyOn(document, "createElement").mockImplementation(function (
      this: Document,
      tagName: string,
      options?: ElementCreationOptions,
    ) {
      const el = originalCreateElement.call(this, tagName, options);
      if (tagName === "foliate-view") {
        Object.assign(el, mockView);
      }
      return el;
    });
  });

  it("turns the page on a click on the margins", async () => {
    renderReader();
    await waitFor(() => expect(mockView.init).toHaveBeenCalled());

    fireEvent.click(foliateView(), { clientX: 10 });

    expect(mockView.next).toHaveBeenCalledTimes(1);
  });

  it("goes back on a right-click on the margins", async () => {
    renderReader();
    await waitFor(() => expect(mockView.init).toHaveBeenCalled());

    fireEvent.mouseDown(foliateView(), { button: 2 });
    const notPrevented = fireEvent.contextMenu(foliateView(), { button: 2 });

    expect(mockView.prev).toHaveBeenCalledTimes(1);
    expect(notPrevented).toBe(false);
  });

  it("turns nothing on a context menu without the right button on the margins", async () => {
    renderReader();
    await waitFor(() => expect(mockView.init).toHaveBeenCalled());

    const notPrevented = fireEvent.contextMenu(foliateView(), { button: 0 });

    expect(mockView.prev).not.toHaveBeenCalled();
    expect(mockView.next).not.toHaveBeenCalled();
    expect(notPrevented).toBe(false);
  });

  it("ignores a margin click while the book is loading", async () => {
    mockView.lastLocation = undefined;
    mockView.init = vi.fn(() => new Promise<void>(() => {}));
    renderReader();
    await waitFor(() => expect(mockView.init).toHaveBeenCalled());

    fireEvent.click(foliateView(), { clientX: 10 });

    expect(mockView.next).not.toHaveBeenCalled();
  });
});
