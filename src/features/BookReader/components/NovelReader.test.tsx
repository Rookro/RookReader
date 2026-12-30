import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import type { Mock } from "vitest";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { api } from "../../../bindings/api";
import { createMockBookWithState } from "../../../test/factories";
import { mockLog } from "../../../test/mocks/tauri";
import { createBasePreloadedState, renderWithProviders } from "../../../test/utils";
import { CommandError, ErrorCode } from "../../../types/Error";
import { useRegisterReaderActions } from "../input/ReaderInputContext";
import type { ReaderActions } from "../input/types";
import * as ReadReducer from "../slice";
import { wheelGesture } from "../utils/wheelGesture";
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

import type { Book, View } from "foliate-js/view.js";

const mockBook = {
  toc: [{ label: "Chapter 1", href: "ch1.html" }],
  sections: [{ id: "section0" }],
  resolveHref: vi.fn().mockImplementation((href) => {
    if (href === "ch1.html") return { index: 0, anchor: vi.fn() };
    return null;
  }),
  destroy: vi.fn(),
  transformTarget: new EventTarget(),
} as unknown as Book;

const mockPageNavHandlers = {
  handleClicked: vi.fn(),
  handleContextMenu: vi.fn(),
  handleWheeled: vi.fn(),
};

vi.mock("../hooks/usePageNavigation", () => ({
  usePageNavigation: vi.fn(() => mockPageNavHandlers),
}));

const mockDispatchInput = vi.fn();

vi.mock("../input/ReaderInputContext", () => ({
  useReaderInput: () => ({ dispatchInput: mockDispatchInput }),
  useRegisterReaderActions: vi.fn(),
}));

vi.mock("../slice", async () => {
  const actual = await vi.importActual("../slice");
  return {
    ...actual,
    setEntries: vi.fn((payload: string[]) => ({ type: "reader/setEntries", payload })),
    novelRelocated: vi.fn((payload: unknown) => ({ type: "reader/novelRelocated", payload })),
  };
});

describe("BookReader/NovelReader", () => {
  const mockFilePath = "/path/to/novel.epub";
  const defaultPreloadedState = createBasePreloadedState();
  defaultPreloadedState.reader = {
    ...defaultPreloadedState.reader,
    history: [mockFilePath],
    historyIndex: 0,
    index: 0,
    cfi: null,
    isNovel: true,
  };

  let mockView: Partial<View> & { [key: string]: unknown };

  const spyOnHold = () => {
    const hold = vi.spyOn(wheelGesture, "hold");
    onTestFinished(() => {
      hold.mockRestore();
      wheelGesture.reset();
    });
    return hold;
  };
  const originalCreateElement = document.createElement;

  beforeEach(() => {
    vi.clearAllMocks();
    novel.paths.length = 0;
    novel.loaders.length = 0;
    novel.open.mockResolvedValue(mockBook);

    mockView = {
      style: {} as CSSStyleDeclaration,
      open: vi.fn(() => Promise.resolve()),
      init: vi.fn(() => Promise.resolve()),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      close: vi.fn(),
      remove: vi.fn(),
      resolveNavigation: vi.fn(() => ({ index: 0 })),
      goTo: vi.fn(() => Promise.resolve()),
      next: vi.fn(() => Promise.resolve()),
      prev: vi.fn(() => Promise.resolve()),
      goToFraction: vi.fn(() => Promise.resolve()),
      lastLocation: { index: -1, cfi: "initial" },
      renderer: { setStyles: vi.fn(), addEventListener: vi.fn() } as unknown as HTMLElement,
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

  it("should load the EPUB file and initialize foliate-js", async () => {
    renderWithProviders(<NovelReader filePath={mockFilePath} />, {
      preloadedState: defaultPreloadedState,
    });
    expect(novel.paths).toContain(mockFilePath);
    await waitFor(() => expect(mockView.open).toHaveBeenCalledWith(mockBook));
    // The toolbar tells that novels are a beta feature; here it would cover the text.
    expect(screen.queryByText("Beta")).not.toBeInTheDocument();
  });

  it("fills the reading area and positions what is laid over it", () => {
    renderWithProviders(<NovelReader filePath={mockFilePath} />, {
      preloadedState: defaultPreloadedState,
    });
    expect(screen.getByTestId("novel-viewer").parentElement).toHaveStyle({
      position: "relative",
      width: "100%",
      height: "100%",
    });
  });

  // Until foliate-js adds the book's iframe, wheel events land on the empty viewer.
  it("continues a wheel gesture over the viewer while the book loads", async () => {
    const hold = spyOnHold();
    renderWithProviders(<NovelReader filePath={mockFilePath} />, {
      preloadedState: defaultPreloadedState,
    });

    fireEvent.wheel(screen.getByTestId("novel-viewer"), { deltaY: 100 });

    expect(hold).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(mockView.open).toHaveBeenCalled());
  });

  // foliate-js shows the first section only after the book and its font load.
  it("continues a wheel gesture over the book until a section is shown", async () => {
    const hold = spyOnHold();
    mockView.lastLocation = undefined;
    mockView.init = vi.fn(() => new Promise<void>(() => {}));
    renderWithProviders(<NovelReader filePath={mockFilePath} />, {
      preloadedState: defaultPreloadedState,
    });
    await waitFor(() => expect(mockView.init).toHaveBeenCalled());

    const view = screen.getByTestId("novel-viewer").querySelector("foliate-view");
    expect(view).not.toBeNull();
    fireEvent.wheel(view as Element, { deltaY: 100 });

    expect(hold).toHaveBeenCalledTimes(1);
  });

  it("shows a spinner over the viewer while the novel loads", async () => {
    let resolveInit: (() => void) | undefined;
    mockView.init = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveInit = resolve;
        }),
    );
    renderWithProviders(<NovelReader filePath={mockFilePath} />, {
      preloadedState: defaultPreloadedState,
    });
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    await waitFor(() => expect(mockView.init).toHaveBeenCalled());

    await act(async () => {
      resolveInit?.();
    });

    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  // jsdom does no hit-testing, so only the style says clicks pass through the spinner.
  it("lets clicks through the spinner", async () => {
    mockView.init = vi.fn(() => new Promise<void>(() => {}));
    renderWithProviders(<NovelReader filePath={mockFilePath} />, {
      preloadedState: defaultPreloadedState,
    });

    const spinner = screen.getByRole("progressbar");
    expect(spinner.parentElement).toHaveStyle({ pointerEvents: "none" });
  });

  // The book's margins are outside its iframe; a notch there must not stop the gesture.
  it("leaves wheel events over the book's margins alone once a section is shown", async () => {
    const hold = spyOnHold();
    renderWithProviders(<NovelReader filePath={mockFilePath} />, {
      preloadedState: defaultPreloadedState,
    });
    await waitFor(() => expect(mockView.init).toHaveBeenCalled());

    const view = screen.getByTestId("novel-viewer").querySelector("foliate-view");
    expect(view).not.toBeNull();
    fireEvent.wheel(view as Element, { deltaY: 100 });

    expect(hold).not.toHaveBeenCalled();
  });

  it("should handle cleanup when filePath changes", async () => {
    const { rerender } = renderWithProviders(<NovelReader filePath={mockFilePath} />, {
      preloadedState: defaultPreloadedState,
    });
    await waitFor(() => expect(novel.open).toHaveBeenCalled());

    rerender(<NovelReader filePath="/new/path.epub" />);
    expect(mockView.close).toHaveBeenCalled();
    expect(mockView.remove).toHaveBeenCalled();
  });

  it("should dispatch entries when book is loaded", async () => {
    renderWithProviders(<NovelReader filePath={mockFilePath} />, {
      preloadedState: defaultPreloadedState,
    });
    await waitFor(() => expect(ReadReducer.setEntries).toHaveBeenCalledWith(["Chapter 1"]));
  });

  it("should log error when reading the novel fails", async () => {
    novel.open.mockRejectedValue(new Error("Disk error"));
    renderWithProviders(<NovelReader filePath={mockFilePath} />, {
      preloadedState: defaultPreloadedState,
    });
    await waitFor(() =>
      expect(mockLog.error).toHaveBeenCalledWith(
        expect.stringContaining("Error loading EPUB file: Error: Disk error"),
      ),
    );
  });

  // Verify the reader is told why the text is missing, instead of facing an empty page
  it("shows why the book's text could not be loaded", async () => {
    novel.open.mockRejectedValue(new CommandError(ErrorCode.pathNotFound, "File read error"));

    renderWithProviders(<NovelReader filePath={mockFilePath} />, {
      preloadedState: defaultPreloadedState,
    });

    expect(
      await screen.findByText("Failed to load the book's text. The file or folder was not found."),
    ).toBeInTheDocument();
  });

  it("lets the same book be opened again after its text could not be loaded", async () => {
    novel.open.mockRejectedValue(new CommandError(ErrorCode.io, "Network share lost"));
    const { store } = renderWithProviders(<NovelReader filePath={mockFilePath} />, {
      preloadedState: {
        ...defaultPreloadedState,
        reader: { ...defaultPreloadedState.reader, book: createMockBookWithState({ id: 1 }) },
      },
    });
    await screen.findByText(/Failed to load the book's text/);

    await act(async () => {
      await store.dispatch(ReadReducer.openBook({ path: mockFilePath, origin: null }));
    });

    expect(api.openBook).toHaveBeenCalledExactlyOnceWith(mockFilePath);
  });

  it("should handle relocate events", async () => {
    // Copied to the element as it is created.
    mockView.lastLocation = {
      section: { current: 5, total: 10 },
      cfi: "epubcfi(5)",
      fraction: 0.5,
    };
    renderWithProviders(<NovelReader filePath={mockFilePath} />, {
      preloadedState: defaultPreloadedState,
    });
    await waitFor(() => expect(novel.open).toHaveBeenCalled());

    const { renderer } = mockView;
    const handlers: ((e: CustomEvent) => void)[] = vi
      .mocked(renderer?.addEventListener as Mock)
      .mock.calls.flatMap(([type, handler]) => (type === "relocate" ? [handler] : []));
    act(() => {
      for (const handler of handlers) {
        handler(new CustomEvent("relocate", { detail: { reason: "page" } }));
      }
    });

    expect(ReadReducer.novelRelocated).toHaveBeenCalledWith({
      index: 5,
      cfi: "epubcfi(5)",
      progress: 0.5,
      isSaved: true,
      isTooLong: false,
    });
  });

  it("should display specific cfi if provided in state", async () => {
    const cfiState = {
      ...defaultPreloadedState,
      reader: { ...defaultPreloadedState.reader, cfi: "epubcfi(target)" },
    };

    renderWithProviders(<NovelReader filePath={mockFilePath} />, { preloadedState: cfiState });
    await waitFor(() => expect(novel.open).toHaveBeenCalled());

    // Initially init should be called with the cfi
    await waitFor(() =>
      expect(mockView.init).toHaveBeenCalledWith({ lastLocation: "epubcfi(target)" }),
    );
  });

  it("should register content load hooks and handle events", async () => {
    renderWithProviders(<NovelReader filePath={mockFilePath} />, {
      preloadedState: defaultPreloadedState,
    });
    await waitFor(() => expect(novel.open).toHaveBeenCalled());

    const loadCall = (mockView.addEventListener as Mock).mock.calls.find(
      (call: unknown[]) => call[0] === "load",
    );
    const loadHandler = loadCall?.[1];

    if (typeof loadHandler === "function") {
      const mockDoc = {
        addEventListener: vi.fn(),
        createElement: originalCreateElement,
        head: { appendChild: vi.fn() },
        body: {},
      } as unknown as Document;

      Object.defineProperty(mockDoc, "defaultView", {
        value: {
          getComputedStyle: vi.fn(() => ({
            writingMode: "horizontal-tb",
            includes: (val: string) => "horizontal-tb".includes(val),
          })),
        },
      });

      loadHandler({ detail: { doc: mockDoc } });

      expect(mockDoc.addEventListener).toHaveBeenCalledWith("click", expect.any(Function));
      expect(mockDoc.addEventListener).toHaveBeenCalledWith("contextmenu", expect.any(Function));
      expect(mockDoc.addEventListener).toHaveBeenCalledWith("wheel", expect.any(Function));
      expect(mockDoc.addEventListener).toHaveBeenCalledWith("keydown", expect.any(Function));

      // Test click event
      const clickCall = (mockDoc.addEventListener as Mock).mock.calls.find(
        (call) => call[0] === "click",
      );
      const clickHandler = clickCall?.[1];
      if (typeof clickHandler === "function") {
        const mockEvent = { target: document.createElement("div") } as unknown as MouseEvent;
        clickHandler(mockEvent);
        expect(mockPageNavHandlers.handleClicked).toHaveBeenCalledWith(mockEvent, undefined);
      }

      // Test contextmenu
      const contextCall = (mockDoc.addEventListener as Mock).mock.calls.find(
        (call) => call[0] === "contextmenu" && !call[2],
      );
      const contextHandler = contextCall?.[1];
      if (typeof contextHandler === "function") {
        const mockEvent = { preventDefault: vi.fn() } as unknown as MouseEvent;
        contextHandler(mockEvent);
        expect(mockPageNavHandlers.handleContextMenu).toHaveBeenCalledWith(
          mockEvent,
          undefined,
          false,
        );
      }

      // Test wheel
      const wheelCall = (mockDoc.addEventListener as Mock).mock.calls.find(
        (call) => call[0] === "wheel",
      );
      const wheelHandler = wheelCall?.[1];
      if (typeof wheelHandler === "function") {
        const mockEvent = { deltaY: 100 } as WheelEvent;
        wheelHandler(mockEvent);
        expect(mockPageNavHandlers.handleWheeled).toHaveBeenCalledWith(mockEvent);
      }

      // Test keydown
      // The bubbling listener, not the right-click tracker's capturing one.
      const keydownCall = (mockDoc.addEventListener as Mock).mock.calls.find(
        (call) => call[0] === "keydown" && !call[2],
      );
      const keydownHandler = keydownCall?.[1];
      if (typeof keydownHandler === "function") {
        const mockEvent = { key: "ArrowRight" } as KeyboardEvent;
        keydownHandler(mockEvent);
        expect(mockDispatchInput).toHaveBeenCalledWith({ kind: "key", event: mockEvent });
      }
    }
  });

  it("should move forward and backward", async () => {
    renderWithProviders(<NovelReader filePath={mockFilePath} />, {
      preloadedState: defaultPreloadedState,
    });
    await waitFor(() => expect(novel.open).toHaveBeenCalled());

    const actions = vi.mocked(useRegisterReaderActions).mock.calls[0][0] as ReaderActions;

    actions.nextPage();
    expect(mockView.next).toHaveBeenCalled();
    await act(async () => {});

    actions.previousPage();
    expect(mockView.prev).toHaveBeenCalled();
  });
});
