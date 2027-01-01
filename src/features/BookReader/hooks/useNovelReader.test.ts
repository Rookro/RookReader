import { createTheme, ThemeProvider } from "@mui/material";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  act,
  renderHook as baseRenderHook,
  type RenderHookOptions,
  waitFor,
} from "@testing-library/react";
import { Paginator } from "foliate-js/paginator.js";
import type { Book, View, ViewLocation } from "foliate-js/view.js";
import { createElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import BundledNotoSerifJP from "../../../assets/fonts/NotoSerifJP-VariableFont_wght.woff2";
import { windowMouseReleaseGuard } from "../../../input/mouseReleaseGuard";
import { errorReported } from "../../../store/errorNotificationSlice";
import { type RootState, useAppDispatch, useAppSelector } from "../../../store/store";
import { CommandError, ErrorCode } from "../../../types/Error";
import * as focusVisibleShim from "../../../utils/focusVisibleShim";
import { adjacentBookRequested } from "../adjacentBook/adjacentBookSlice";
import { useRegisterReaderActions } from "../input/ReaderInputContext";
import type { ReaderActions } from "../input/types";
import { novelRelocated, setEntries, setNovelDirection } from "../slice";
import { blockSectionScripts } from "../utils/epubContentPolicy";
import { STUCK_MOVE_MS } from "../utils/novelMoves";
import { wheelGesture } from "../utils/wheelGesture";
import { useNovelReader } from "./useNovelReader";

// Mocks
vi.mock("../../../store/store");
// The dispatcher is tested on its own; here only what the hook hands it is.
const dispatchInput = vi.hoisted(() => vi.fn());
vi.mock("../input/ReaderInputContext", () => ({
  useReaderInput: () => ({ dispatchInput }),
  useRegisterReaderActions: vi.fn(),
}));
const releaseKeyboard = vi.hoisted(() => vi.fn());
vi.mock("../../SidePane/SidePaneFocusContext", () => ({
  useSidePaneFocus: () => ({ releaseKeyboard }),
}));
vi.mock("@tauri-apps/plugin-log");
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
const edgeBars = vi.hoisted(() => ({ reportPointer: vi.fn(), reportPress: vi.fn() }));
vi.mock("../EdgeBarsContext", () => ({ useEdgeBarsReport: () => edgeBars }));
// The policy itself is tested in epubContentPolicy.test.ts; here only its wiring is.
vi.mock("../utils/epubContentPolicy", () => ({
  blockSectionScripts: vi.fn(),
}));
vi.mock("foliate-js/paginator.js", () => {
  class Paginator extends EventTarget {
    page = 1;
    pages = 5;
    atStart = false;
    atEnd = false;
    getContents = () => [{ index: 0 }];
    setStyles = vi.fn();
    setAttribute = vi.fn();
    removeAttribute = vi.fn();
  }
  return { Paginator };
});
vi.mock("../slice", () => ({
  novelLoadFailed: vi.fn((path: string) => ({ type: "novelLoadFailed", payload: path })),
  setEntries: vi.fn((entries: string[]) => ({ type: "setEntries", payload: entries })),
  setNovelDirection: vi.fn((direction: string) => ({
    type: "setNovelDirection",
    payload: direction,
  })),
  novelRelocated: vi.fn((report: unknown) => ({ type: "novelRelocated", payload: report })),
  default: vi.fn(),
}));

interface ExtendedView extends View {
  renderer: Paginator;
  lastLocation: ViewLocation | null;
}

let onCreateView: ((view: MockView) => void) | null = null;

const createDeferred = <T = void>() => {
  let resolve!: (value: T | PromiseLike<T>) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
};

// Mock foliate-view custom element
class MockView extends HTMLElement implements Partial<ExtendedView> {
  constructor() {
    super();
    onCreateView?.(this);
  }
  open = vi.fn<(book: Book) => Promise<void>>().mockResolvedValue(undefined);
  close = vi.fn<() => void>();
  remove = vi.fn<() => void>();
  init = vi.fn<View["init"]>().mockResolvedValue(undefined);
  resolveNavigation = vi.fn<View["resolveNavigation"]>().mockReturnValue({ index: 0 });
  goTo = vi.fn<(location: string | number) => Promise<void>>().mockResolvedValue(undefined);
  next = vi.fn<(distance?: number) => Promise<void>>().mockResolvedValue(undefined);
  prev = vi.fn<(distance?: number) => Promise<void>>().mockResolvedValue(undefined);
  goToFraction = vi.fn<(frac: number) => Promise<void>>().mockResolvedValue(undefined);
  renderer = new Paginator();
  // Mirrors foliate-js: `lastLocation` carries the section index under
  // `section.current` and has no `index` of its own.
  lastLocation: ExtendedView["lastLocation"] = {
    cfi: "epubcfi(/6/4[chap01]!/4/2/2[p1])",
    section: { current: 0, total: 2 },
  };
}

/** Reports a new place as foliate-js does: the view knows it before the renderer's listeners. */
const relocate = (view: MockView, location: ViewLocation, reason: string | null = "page") => {
  view.lastLocation = { ...location };
  view.renderer.dispatchEvent(new CustomEvent("relocate", { detail: { reason } }));
};

if (!customElements.get("foliate-view")) {
  customElements.define("foliate-view", MockView);
}

/** The text on a screen. */
const TEXT_CFI = "epubcfi(/6/12!/4,/10/1:0,/14/1:20)";

const mockTheme = createTheme({
  palette: {
    mode: "light",
    text: { primary: "#000", secondary: "#555" },
    primary: { main: "#1976d2" },
  },
});

/** Renders the hook under `mockTheme`, the theme it styles the book with. */
const renderHook = <Result, Props>(
  render: (props: Props) => Result,
  options?: RenderHookOptions<Props>,
) =>
  baseRenderHook(render, {
    wrapper: ({ children }: { children: ReactNode }) =>
      createElement(ThemeProvider, { theme: mockTheme }, children),
    ...options,
  });

describe("useNovelReader", () => {
  const mockDispatch = vi.fn();

  const defaultState = {
    reader: {
      index: 0,
      cfi: null as string | null,
      isNovel: true,
      novelStart: null as "first" | "last" | null,
      novelDirection: null as "ltr" | "rtl" | null,
    },
    settings: {
      reader: {
        comic: {
          readingDirection: "rtl" as const,
        },
        novel: {
          fontFamily: "default-font",
          fontSize: 16,
        },
      },
    },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    onCreateView = null;
    vi.mocked(useAppDispatch).mockReturnValue(mockDispatch);
    vi.mocked(useAppSelector).mockImplementation(<T>(selector: (state: RootState) => T): T => {
      return selector(defaultState as RootState);
    });
    novel.paths.length = 0;
    novel.loaders.length = 0;
  });

  afterEach(() => {
    onCreateView = null;
    vi.restoreAllMocks();
  });

  const setupHook = (initialPath = "test.epub") => {
    const { result, rerender, unmount } = renderHook(
      ({ filePath }) => useNovelReader({ filePath }),
      {
        initialProps: { filePath: "" },
      },
    );
    result.current.viewerRef.current = document.createElement("div");
    if (initialPath) {
      rerender({ filePath: initialPath });
    }
    return { result, rerender, unmount };
  };

  it("should load an EPUB book and initialize the view", async () => {
    const mockBook = {
      sections: [{ id: "sec1" }, { id: "sec2" }],
      toc: [{ href: "sec1.xhtml", label: "Chapter 1" }],
      resolveHref: vi.fn().mockReturnValue({ index: 0 }),
      destroy: vi.fn(),
    } as Book;
    novel.open.mockResolvedValue(mockBook);

    const { result } = setupHook();

    await waitFor(() => {
      expect(novel.paths).toContain("test.epub");
      expect(novel.open).toHaveBeenCalled();
      expect(mockDispatch).toHaveBeenCalledWith(setEntries(["Chapter 1", "sec2"]));
    });

    const viewerElement = result.current.viewerRef.current;
    expect(viewerElement).not.toBeNull();
    const viewElement = viewerElement?.querySelector("foliate-view") as MockView;
    expect(viewElement).not.toBeNull();
    expect(viewElement.open).toHaveBeenCalledWith(mockBook);
    expect(viewElement.init).toHaveBeenCalled();
  });

  // Verify that a book's sections are made script-free before the view renders any of them
  it("blocks scripts in the opened book before the view opens it", async () => {
    const mockBook = { sections: [], toc: [], destroy: vi.fn() } as Book;
    novel.open.mockResolvedValue(mockBook);

    const { result } = setupHook();

    await waitFor(() => {
      expect(blockSectionScripts).toHaveBeenCalledWith(mockBook);
    });
    const viewElement = result.current.viewerRef.current?.querySelector("foliate-view") as MockView;
    await waitFor(() => expect(viewElement.open).toHaveBeenCalled());
    expect(vi.mocked(blockSectionScripts).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(viewElement.open).mock.invocationCallOrder[0],
    );
  });

  it("should not load when the container is not a novel (per isNovel state)", async () => {
    // Gate on the backend's isNovel contract, not the extension: even a .epub path
    // is skipped when the slice says the container is not a novel.
    vi.mocked(useAppSelector).mockImplementation(<T>(selector: (state: RootState) => T): T => {
      const nonNovelState = {
        ...defaultState,
        reader: { ...defaultState.reader, isNovel: false },
      };
      return selector(nonNovelState as RootState);
    });

    setupHook("test.epub");

    await waitFor(() => {
      expect(novel.paths).toHaveLength(0);
      expect(novel.open).not.toHaveBeenCalled();
    });
  });

  it("should apply theme styles to the view", async () => {
    const mockBook = {
      sections: [],
      toc: [],
      destroy: vi.fn(),
    } as Book;
    novel.open.mockResolvedValue(mockBook);

    const { result } = setupHook();

    await waitFor(() => {
      const viewElement = result.current.viewerRef.current?.querySelector(
        "foliate-view",
      ) as MockView;
      expect(viewElement).not.toBeNull();
      expect(viewElement.renderer.setStyles).toHaveBeenCalled();
      const cssArgument = vi.mocked(viewElement.renderer.setStyles).mock.calls[0][0];
      expect(cssArgument).toContain("color: #000");
      expect(cssArgument).toContain("font-size: 16px");
    });
  });

  it("resolves the bundled default font to an absolute quoted URL for blob iframes", async () => {
    const mockBook = { sections: [], toc: [], destroy: vi.fn() } as Book;
    novel.open.mockResolvedValue(mockBook);

    const { result } = setupHook();

    await waitFor(() => {
      const viewElement = result.current.viewerRef.current?.querySelector(
        "foliate-view",
      ) as MockView;
      expect(viewElement?.renderer.setStyles).toHaveBeenCalled();
    });

    const viewElement = result.current.viewerRef.current?.querySelector("foliate-view") as MockView;
    const cssArgument = vi.mocked(viewElement.renderer.setStyles).mock.calls[0][0];
    const expectedUrl = new URL(BundledNotoSerifJP, window.location.href).href;
    expect(expectedUrl).toMatch(/^https?:\/\//);
    expect(cssArgument).toContain(`src: url(${JSON.stringify(expectedUrl)}) format('woff2');`);
  });

  it("escapes quotes and backslashes in custom novel font family names", async () => {
    const customFont = 'Custom "Serif" \\ } body { color: red';
    vi.mocked(useAppSelector).mockImplementation(
      <T>(selector: (state: RootState) => T): T =>
        selector({
          ...defaultState,
          settings: {
            ...defaultState.settings,
            reader: {
              ...defaultState.settings.reader,
              novel: { fontFamily: customFont, fontSize: 16 },
            },
          },
        } as RootState),
    );

    const mockBook = { sections: [], toc: [], destroy: vi.fn() } as Book;
    novel.open.mockResolvedValue(mockBook);

    const { result } = setupHook();

    await waitFor(() => {
      const viewElement = result.current.viewerRef.current?.querySelector(
        "foliate-view",
      ) as MockView;
      expect(viewElement?.renderer.setStyles).toHaveBeenCalled();
    });

    const viewElement = result.current.viewerRef.current?.querySelector("foliate-view") as MockView;
    const cssArgument = vi.mocked(viewElement.renderer.setStyles).mock.calls[0][0];
    const expectedDecl = `font-family: ${JSON.stringify(customFont)} !important;`;
    expect(cssArgument.split(expectedDecl).length - 1).toBe(2);
    expect(cssArgument).not.toContain('font-family: "Custom "Serif"');
  });

  /** A section document (the event target) shown in an iframe at `frameRect`. */
  const sectionDoc = (
    frameRect: Pick<DOMRect, "left" | "top">,
    selection?: Pick<Selection, "isCollapsed">,
  ) => {
    const doc = document.createElement("div");
    Object.defineProperty(doc, "defaultView", {
      value: {
        frameElement: { getBoundingClientRect: () => frameRect },
        getComputedStyle: () => ({ writingMode: "horizontal-tb" }),
        ...(selection && { getSelection: () => selection }),
      },
    });
    return doc;
  };

  /** Opens a book and shows `doc` as its section. */
  const loadSection = async (doc: HTMLElement) => {
    novel.open.mockResolvedValue({ sections: [], toc: [], destroy: vi.fn() } as Book);
    const { result } = setupHook();
    await waitFor(() => {
      expect(result.current.viewerRef.current?.querySelector("foliate-view")).not.toBeNull();
    });
    const viewElement = result.current.viewerRef.current?.querySelector("foliate-view") as MockView;
    viewElement.dispatchEvent(new CustomEvent("load", { detail: { doc } }));
  };

  // The Menu key itself reaches the dispatcher, as a key.
  const expectNoClick = () =>
    expect(dispatchInput).not.toHaveBeenCalledWith(expect.objectContaining({ kind: "click" }));

  it("converts a click in the text to the reader's coordinates", async () => {
    const doc = sectionDoc({ left: -500, top: 40 });
    await loadSection(doc);

    const event = new MouseEvent("click", { bubbles: true, clientX: 700, clientY: 10 });
    doc.dispatchEvent(event);

    expect(dispatchInput).toHaveBeenCalledWith({
      kind: "click",
      button: "left",
      event,
      at: { clientX: 200, clientY: 50 },
    });
  });

  // The book's pointer events never reach the window, where the edge bars listen for them.
  it("reports the pointer over the text to the edge bars in the reader's coordinates", async () => {
    const doc = sectionDoc({ left: -500, top: 40 });
    await loadSection(doc);

    for (const type of ["pointermove", "pointerup"]) {
      const event = new PointerEvent(type, { clientX: 700, clientY: 10 });
      doc.dispatchEvent(event);
      expect(edgeBars.reportPointer).toHaveBeenLastCalledWith(event, { clientX: 200, clientY: 50 });
    }
    expect(edgeBars.reportPointer).toHaveBeenCalledTimes(2);

    expect(edgeBars.reportPress).not.toHaveBeenCalled();
    const press = new PointerEvent("pointerdown", { clientX: 700, clientY: 10 });
    doc.dispatchEvent(press);
    expect(edgeBars.reportPress).toHaveBeenCalledExactlyOnceWith(press, {
      clientX: 200,
      clientY: 50,
    });
  });

  it("converts a right-click in the text to the reader's coordinates", async () => {
    const doc = sectionDoc({ left: -500, top: 40 });
    await loadSection(doc);

    doc.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 2 }));
    const event = new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      button: 2,
      clientX: 700,
      clientY: 10,
    });
    doc.dispatchEvent(event);

    expect(dispatchInput).toHaveBeenCalledWith({
      kind: "click",
      button: "right",
      event,
      at: { clientX: 200, clientY: 50 },
    });
    expect(event.defaultPrevented).toBe(true);
  });

  it.each([
    { name: "a context menu without the right button", button: 0, key: false },
    { name: "the Menu key after a right press (WebKitGTK)", button: 2, key: true },
  ])("turns nothing on $name in the text, and still prevents the menu", async ({ button, key }) => {
    const doc = sectionDoc({ left: 0, top: 0 });
    await loadSection(doc);

    doc.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 2 }));
    if (key) {
      doc.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "ContextMenu" }));
    }
    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button });
    doc.dispatchEvent(event);

    expectNoClick();
    expect(event.defaultPrevented).toBe(true);
  });

  it("turns nothing on a click that leaves a selection in the text", async () => {
    const doc = sectionDoc({ left: 0, top: 0 }, { isCollapsed: false });
    await loadSection(doc);

    doc.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    expectNoClick();
  });

  it("turns nothing on a click on text inside a link", async () => {
    const doc = sectionDoc({ left: 0, top: 0 });
    const span = document.createElement("span");
    doc.appendChild(document.createElement("a")).appendChild(span);
    await loadSection(doc);

    span.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    expectNoClick();
  });

  it("reports the place with different location formats", async () => {
    const mockBook = {
      sections: [],
      toc: [],
      destroy: vi.fn(),
    } as Book;
    novel.open.mockResolvedValue(mockBook);

    const { result } = setupHook();

    await waitFor(() => {
      const viewElement = result.current.viewerRef.current?.querySelector(
        "foliate-view",
      ) as MockView;
      expect(viewElement).not.toBeNull();
    });

    const viewElement = result.current.viewerRef.current?.querySelector("foliate-view") as MockView;

    // Case 1: section.current
    relocate(viewElement, { section: { current: 1, total: 9 }, cfi: "cfi1" });
    expect(mockDispatch).toHaveBeenCalledWith(
      novelRelocated({ index: 1, cfi: "cfi1", progress: null, isSaved: true, isTooLong: false }),
    );

    // Case 2: detail.index
    relocate(viewElement, { index: 2, cfi: "cfi2" });
    expect(mockDispatch).toHaveBeenCalledWith(
      novelRelocated({ index: 2, cfi: "cfi2", progress: null, isSaved: true, isTooLong: false }),
    );

    // Case 4: section exists but current is missing, fallback to index
    relocate(viewElement, { section: undefined, index: 3, cfi: "cfi3" });
    expect(mockDispatch).toHaveBeenCalledWith(
      novelRelocated({ index: 3, cfi: "cfi3", progress: null, isSaved: true, isTooLong: false }),
    );

    // Case 5: fallback to 0 and empty string
    relocate(viewElement, {});
    expect(mockDispatch).toHaveBeenCalledWith(
      novelRelocated({ index: 0, cfi: "", progress: null, isSaved: true, isTooLong: false }),
    );
  });

  it("reports nothing after unmount", async () => {
    const mockBook = {
      sections: [],
      toc: [],
      destroy: vi.fn(),
    } as Book;
    novel.open.mockResolvedValue(mockBook);

    const { result, unmount } = setupHook();

    await waitFor(() => {
      const viewElement = result.current.viewerRef.current?.querySelector(
        "foliate-view",
      ) as MockView;
      expect(viewElement).not.toBeNull();
    });

    const viewElement = result.current.viewerRef.current?.querySelector("foliate-view") as MockView;

    unmount();

    relocate(viewElement, { index: 1, cfi: "cfi1" });
    expect(mockDispatch).not.toHaveBeenCalledWith(novelRelocated(expect.anything()));
  });

  it("captures the initial relocate emitted during view.init without re-navigating", async () => {
    const initialLocation = {
      cfi: "epubcfi(/6/2!/4/2)",
      section: { current: 0, total: 2 },
    };
    onCreateView = (view) => {
      view.init.mockImplementation(async () => {
        relocate(view, initialLocation, "navigation");
      });
    };
    novel.open.mockResolvedValue({ sections: [], toc: [], destroy: vi.fn() } as Book);

    const { rerender, result } = renderHook(
      ({ index, cfi, filePath }) => {
        vi.mocked(useAppSelector).mockImplementation(
          <T>(selector: (state: RootState) => T): T =>
            selector({
              ...defaultState,
              reader: { ...defaultState.reader, index, cfi, isNovel: true },
            } as RootState),
        );
        return useNovelReader({ filePath });
      },
      { initialProps: { index: 0, cfi: null as string | null, filePath: "" } },
    );

    result.current.viewerRef.current = document.createElement("div");
    rerender({ index: 0, cfi: null, filePath: "test.epub" });

    await waitFor(() => {
      expect(mockDispatch).toHaveBeenCalledWith(
        novelRelocated({
          index: 0,
          cfi: initialLocation.cfi,
          progress: null,
          isSaved: true,
          isTooLong: false,
        }),
      );
    });

    const viewElement = result.current.viewerRef.current?.querySelector("foliate-view") as MockView;
    rerender({ index: 0, cfi: initialLocation.cfi, filePath: "test.epub" });
    expect(viewElement.goTo).not.toHaveBeenCalled();
  });

  it("ignores an initial relocate emitted during view.init after unmount", async () => {
    const initDeferred = createDeferred();
    onCreateView = (view) => {
      view.init.mockReturnValue(initDeferred.promise);
    };
    novel.open.mockResolvedValue({ sections: [], toc: [], destroy: vi.fn() } as Book);

    const { result, unmount } = setupHook();
    await waitFor(() => {
      const view = result.current.viewerRef.current?.querySelector("foliate-view") as MockView;
      expect(view?.init).toHaveBeenCalled();
    });
    const viewElement = result.current.viewerRef.current?.querySelector("foliate-view") as MockView;

    unmount();
    relocate(viewElement, { section: { current: 0, total: 2 }, cfi: "epubcfi(/6/2!/4/2)" });
    initDeferred.resolve();
    await initDeferred.promise;

    expect(mockDispatch).not.toHaveBeenCalledWith(novelRelocated(expect.anything()));
  });

  it("should handle vertical and horizontal layouts in load event", async () => {
    const mockBook = {
      sections: [],
      toc: [],
      destroy: vi.fn(),
    } as Book;
    novel.open.mockResolvedValue(mockBook);

    const { result } = setupHook();

    await waitFor(() => {
      const viewElement = result.current.viewerRef.current?.querySelector(
        "foliate-view",
      ) as MockView;
      expect(viewElement).not.toBeNull();
    });

    const viewElement = result.current.viewerRef.current?.querySelector("foliate-view") as MockView;

    // Simulate vertical layout
    const mockDocVertical = {
      defaultView: {
        getComputedStyle: vi.fn().mockReturnValue({ writingMode: "vertical-rl" }),
      },
      body: {},
      addEventListener: vi.fn(),
    };
    viewElement.dispatchEvent(new CustomEvent("load", { detail: { doc: mockDocVertical } }));
    expect(viewElement.renderer.setAttribute).toHaveBeenCalledWith("max-inline-size", "10000px");

    // Simulate horizontal layout
    const mockDocHorizontal = {
      defaultView: {
        getComputedStyle: vi.fn().mockReturnValue({ writingMode: "horizontal-tb" }),
      },
      body: {},
      addEventListener: vi.fn(),
    };
    viewElement.dispatchEvent(new CustomEvent("load", { detail: { doc: mockDocHorizontal } }));
    expect(viewElement.renderer.removeAttribute).toHaveBeenCalledWith("max-inline-size");
  });

  describe("page direction", () => {
    /** Builds a section document reporting the given writing mode. */
    const sectionDoc = (writingMode: string) => ({
      defaultView: {
        getComputedStyle: vi.fn().mockReturnValue({ writingMode }),
      },
      body: {},
      addEventListener: vi.fn(),
    });

    /** Loads a book and returns its rendered view element. */
    const loadBook = async (book: Book) => {
      novel.open.mockResolvedValue(book);
      const { result } = setupHook();
      await waitFor(() => {
        expect(result.current.viewerRef.current?.querySelector("foliate-view")).not.toBeNull();
      });
      return result.current.viewerRef.current?.querySelector("foliate-view") as MockView;
    };

    const undeclaredBook = { sections: [], toc: [], destroy: vi.fn() } as Book;

    it.each([
      ["rtl", "vertical-rl"],
      ["ltr", "horizontal-tb"],
    ] as const)(
      "should take the declared %s direction for the whole book, before any section renders",
      async (declared, sectionWritingMode) => {
        const viewElement = await loadBook({
          ...undeclaredBook,
          dir: declared,
        } as Book);

        expect(mockDispatch).toHaveBeenCalledWith(setNovelDirection(declared));
        mockDispatch.mockClear();

        // A section written the other way round must not overrule the book.
        viewElement.dispatchEvent(
          new CustomEvent("load", { detail: { doc: sectionDoc(sectionWritingMode) } }),
        );
        expect(mockDispatch).not.toHaveBeenCalledWith(setNovelDirection("rtl"));
        expect(mockDispatch).not.toHaveBeenCalledWith(setNovelDirection("ltr"));
      },
    );

    it.each([
      ["vertical-rl", "rtl"],
      ["vertical-lr", "ltr"],
      ["horizontal-tb", "ltr"],
    ] as const)(
      "should fall back to the %s writing mode when the book declares no direction",
      async (writingMode, expected) => {
        const viewElement = await loadBook(undeclaredBook);

        viewElement.dispatchEvent(
          new CustomEvent("load", { detail: { doc: sectionDoc(writingMode) } }),
        );

        expect(mockDispatch).toHaveBeenCalledWith(setNovelDirection(expected));
      },
    );

    // The case this exists for: a vertical novel whose table of contents is horizontal.
    it("should keep a vertical book right-to-left once its body text has been seen", async () => {
      const viewElement = await loadBook(undeclaredBook);

      // Opened on the horizontally written table of contents.
      viewElement.dispatchEvent(
        new CustomEvent("load", { detail: { doc: sectionDoc("horizontal-tb") } }),
      );
      expect(mockDispatch).toHaveBeenCalledWith(setNovelDirection("ltr"));

      // Reaching the body text settles the book as right-to-left...
      viewElement.dispatchEvent(
        new CustomEvent("load", { detail: { doc: sectionDoc("vertical-rl") } }),
      );
      expect(mockDispatch).toHaveBeenCalledWith(setNovelDirection("rtl"));
      mockDispatch.mockClear();

      // ...and a later horizontal section no longer turns it back.
      viewElement.dispatchEvent(
        new CustomEvent("load", { detail: { doc: sectionDoc("horizontal-tb") } }),
      );
      expect(mockDispatch).not.toHaveBeenCalledWith(setNovelDirection("ltr"));
    });
  });

  /** Loads a book and returns its rendered view element. */
  const loadView = async () => {
    novel.open.mockResolvedValue({ sections: [], toc: [], destroy: vi.fn() } as Book);
    const { result } = setupHook();
    await waitFor(() => {
      expect(result.current.viewerRef.current?.querySelector("foliate-view")).not.toBeNull();
    });
    return result.current.viewerRef.current?.querySelector("foliate-view") as MockView;
  };

  // Which side is next is the dispatcher's; the reader only turns its view.
  it("registers moves that turn the view's pages", async () => {
    const viewElement = await loadView();

    const calls = vi.mocked(useRegisterReaderActions).mock.calls;
    const actions = calls[calls.length - 1][0] as ReaderActions;

    actions.nextPage();
    expect(viewElement.next).toHaveBeenCalledTimes(1);
    expect(viewElement.prev).not.toHaveBeenCalled();
    await act(async () => {});

    actions.previousPage();
    expect(viewElement.prev).toHaveBeenCalledTimes(1);
  });

  /** The actions the hook registered last. */
  const registeredActions = (): ReaderActions => {
    const calls = vi.mocked(useRegisterReaderActions).mock.calls;
    return calls[calls.length - 1][0];
  };

  it("does not move before a section is shown", async () => {
    const viewElement = await loadView();
    viewElement.lastLocation = null;

    expect(registeredActions().nextPage()).toBe(false);
    expect(registeredActions().previousPage()).toBe(false);

    expect(viewElement.next).not.toHaveBeenCalled();
    expect(viewElement.prev).not.toHaveBeenCalled();
  });

  it("jumps to the start or the end of the book", async () => {
    const viewElement = await loadView();

    registeredActions().firstPage();
    expect(viewElement.goToFraction).toHaveBeenCalledWith(0);
    await act(async () => {});
    registeredActions().lastPage();
    expect(viewElement.goToFraction).toHaveBeenCalledWith(1);
  });

  it("does not jump before the view has a location", async () => {
    const viewElement = await loadView();
    viewElement.lastLocation = null;

    registeredActions().firstPage();
    registeredActions().lastPage();

    expect(viewElement.goToFraction).not.toHaveBeenCalled();
  });

  it("logs a failed jump", async () => {
    const { error } = await import("@tauri-apps/plugin-log");
    const viewElement = await loadView();
    viewElement.goToFraction.mockRejectedValue(new Error("boom"));

    registeredActions().lastPage();

    await waitFor(() => expect(error).toHaveBeenCalledWith(expect.stringContaining("boom")));
  });

  it("hands the book's key presses to the reader input", async () => {
    const viewElement = await loadView();
    const mockDoc = document.createElement("div");
    viewElement.dispatchEvent(new CustomEvent("load", { detail: { doc: mockDoc } }));

    const event = new KeyboardEvent("keydown", { key: "ArrowRight", cancelable: true });
    mockDoc.dispatchEvent(event);

    expect(dispatchInput).toHaveBeenCalledWith({ kind: "key", event });
  });

  it("hands the book's side-button presses to the reader input, as over the reading area", async () => {
    const viewElement = await loadView();
    const mockDoc = document.createElement("div");
    viewElement.dispatchEvent(new CustomEvent("load", { detail: { doc: mockDoc } }));

    const event = new MouseEvent("mousedown", { button: 3, cancelable: true });
    mockDoc.dispatchEvent(event);
    // The left and right buttons arrive as click and contextmenu.
    mockDoc.dispatchEvent(new MouseEvent("mousedown", { button: 0, cancelable: true }));

    expect(dispatchInput).toHaveBeenCalledTimes(1);
    expect(dispatchInput).toHaveBeenCalledWith({ kind: "button", event, inReadingArea: true });
  });

  // The book's pointer events never reach the window, where the side pane listens for them.
  it("returns the keys from the side pane on a pointer press in the book", async () => {
    const viewElement = await loadView();
    const mockDoc = document.createElement("div");
    viewElement.dispatchEvent(new CustomEvent("load", { detail: { doc: mockDoc } }));

    mockDoc.dispatchEvent(new Event("pointerdown"));

    expect(releaseKeyboard).toHaveBeenCalledTimes(1);
  });

  it("bridges iframe keydown (before dispatchInput) and pointerdown into focusVisibleShim", async () => {
    const keySpy = vi.spyOn(focusVisibleShim, "notifyFocusVisibleKeyDown");
    const pointerSpy = vi.spyOn(focusVisibleShim, "notifyFocusVisiblePointerDown");
    const viewElement = await loadView();
    const mockDoc = document.createElement("div");
    viewElement.dispatchEvent(new CustomEvent("load", { detail: { doc: mockDoc } }));

    const keyEvent = new KeyboardEvent("keydown", { key: "F6", cancelable: true });
    mockDoc.dispatchEvent(keyEvent);
    mockDoc.dispatchEvent(new Event("pointerdown"));

    expect(keySpy).toHaveBeenCalledTimes(1);
    expect(keySpy).toHaveBeenCalledWith(keyEvent);
    expect(dispatchInput).toHaveBeenCalledTimes(1);
    expect(keySpy.mock.invocationCallOrder[0]).toBeLessThan(
      dispatchInput.mock.invocationCallOrder[0],
    );
    expect(pointerSpy).toHaveBeenCalledTimes(1);
  });

  it.each(["mouseup", "auxclick"])(
    "prevents the book's %s of a side button, and of no other button",
    async (type) => {
      const viewElement = await loadView();
      const mockDoc = document.createElement("div");
      viewElement.dispatchEvent(new CustomEvent("load", { detail: { doc: mockDoc } }));

      const back = new MouseEvent(type, { button: 3, cancelable: true });
      const forward = new MouseEvent(type, { button: 4, cancelable: true });
      const middle = new MouseEvent(type, { button: 1, cancelable: true });
      for (const event of [back, forward, middle]) {
        mockDoc.dispatchEvent(event);
      }

      expect(back.defaultPrevented).toBe(true);
      expect(forward.defaultPrevented).toBe(true);
      expect(middle.defaultPrevented).toBe(false);
      expect(dispatchInput).not.toHaveBeenCalled();
    },
  );

  it("a handled middle-button mousedown in the EPUB iframe prevents its mouseup and auxclick; an unhandled one leaves them alone", async () => {
    const viewElement = await loadView();
    const mockDoc = document.createElement("div");
    viewElement.dispatchEvent(new CustomEvent("load", { detail: { doc: mockDoc } }));
    const press = () => {
      mockDoc.dispatchEvent(new MouseEvent("mousedown", { button: 1, cancelable: true }));
      const up = new MouseEvent("mouseup", { button: 1, cancelable: true });
      const aux = new MouseEvent("auxclick", { button: 1, cancelable: true });
      mockDoc.dispatchEvent(up);
      mockDoc.dispatchEvent(aux);
      return [up.defaultPrevented, aux.defaultPrevented];
    };

    dispatchInput.mockReturnValueOnce(true);
    expect(press()).toEqual([true, true]);

    dispatchInput.mockReturnValueOnce(false);
    expect(press()).toEqual([false, false]);
  });

  it("a handled middle press in the book also prevents its release outside the book", async () => {
    onTestFinished(windowMouseReleaseGuard.hold());
    const viewElement = await loadView();
    const mockDoc = document.createElement("div");
    viewElement.dispatchEvent(new CustomEvent("load", { detail: { doc: mockDoc } }));

    dispatchInput.mockReturnValueOnce(true);
    mockDoc.dispatchEvent(new MouseEvent("mousedown", { button: 1, cancelable: true }));
    const up = new MouseEvent("mouseup", { button: 1, cancelable: true });
    window.dispatchEvent(up);

    expect(up.defaultPrevented).toBe(true);
  });

  it("should handle navigation failures and log errors", async () => {
    const { error } = await import("@tauri-apps/plugin-log");
    const mockBook = {
      sections: [],
      toc: [],
      destroy: vi.fn(),
    } as Book;
    novel.open.mockResolvedValue(mockBook);

    const { rerender, result } = renderHook(
      ({ cfi, filePath }) => {
        vi.mocked(useAppSelector).mockImplementation(<T>(selector: (state: RootState) => T): T => {
          return selector({
            ...defaultState,
            reader: { index: 0, cfi, isNovel: true, novelStart: null },
          } as RootState);
        });
        return useNovelReader({ filePath });
      },
      { initialProps: { cfi: null as string | null, filePath: "" } },
    );

    result.current.viewerRef.current = document.createElement("div");
    rerender({ cfi: null, filePath: "test.epub" });

    await waitFor(() => {
      const viewElement = result.current.viewerRef.current?.querySelector(
        "foliate-view",
      ) as MockView;
      expect(viewElement).not.toBeNull();
    });

    const viewElement = result.current.viewerRef.current?.querySelector("foliate-view") as MockView;
    vi.mocked(viewElement.goTo).mockRejectedValue(new Error("Navigation failed"));

    // Change CFI to trigger goTo
    rerender({ cfi: "bad-cfi", filePath: "test.epub" });

    await waitFor(() => {
      expect(error).toHaveBeenCalledWith(
        expect.stringContaining("Failed to navigate to CFI(bad-cfi)"),
      );
    });
  });

  it("should log an error if navigation to index fails", async () => {
    const { error } = await import("@tauri-apps/plugin-log");
    const mockBook = { sections: [], toc: [], destroy: vi.fn() } as Book;
    novel.open.mockResolvedValue(mockBook);

    const { rerender, result } = renderHook(
      ({ index, filePath }) => {
        vi.mocked(useAppSelector).mockImplementation(<T>(selector: (state: RootState) => T): T => {
          return selector({
            ...defaultState,
            reader: { index, cfi: null, isNovel: true, novelStart: null },
          } as RootState);
        });
        return useNovelReader({ filePath });
      },
      { initialProps: { index: 0, filePath: "" } },
    );

    result.current.viewerRef.current = document.createElement("div");
    rerender({ index: 0, filePath: "test.epub" });

    await waitFor(() => {
      const viewElement = result.current.viewerRef.current?.querySelector(
        "foliate-view",
      ) as MockView;
      expect(viewElement).not.toBeNull();
    });

    const viewElement = result.current.viewerRef.current?.querySelector("foliate-view") as MockView;
    vi.mocked(viewElement.goTo).mockRejectedValue(new Error("Index navigation failed"));

    // Change index
    rerender({ index: 5, filePath: "test.epub" });

    await waitFor(() => {
      expect(error).toHaveBeenCalledWith(expect.stringContaining("Failed to navigate to index(5)"));
    });
  });

  it("should build TOC map with nested items and handle missing href/label", async () => {
    const mockBook = {
      sections: [{ id: "sec1" }, { id: "sec2" }, { id: "sec3" }],
      toc: [
        {
          href: "sec1.xhtml",
          label: "Chapter 1",
          subitems: [
            { href: "sec2.xhtml", label: "Sub-chapter 1.1" },
            { href: "missing.xhtml", label: "Missing" },
          ],
        },
        { href: "sec3.xhtml", label: "Chapter 2" },
      ],
      resolveHref: vi.fn((href) => {
        if (href === "sec1.xhtml") return { index: 0 };
        if (href === "sec2.xhtml") return { index: 1 };
        if (href === "sec3.xhtml") return { index: 2 };
        return null;
      }),
      destroy: vi.fn(),
    } as unknown as Book;
    novel.open.mockResolvedValue(mockBook);

    setupHook();

    await waitFor(() => {
      expect(mockDispatch).toHaveBeenCalledWith(
        setEntries(["Chapter 1", "Sub-chapter 1.1", "Chapter 2"]),
      );
    });
  });

  it("should destroy previous book instance when filePath changes", async () => {
    const mockBook1 = { sections: [], toc: [], destroy: vi.fn() } as unknown as Book;
    const mockBook2 = { sections: [], toc: [], destroy: vi.fn() } as unknown as Book;
    novel.open.mockResolvedValueOnce(mockBook1).mockResolvedValueOnce(mockBook2);

    const { rerender } = setupHook("book1.epub");

    await waitFor(() => {
      expect(novel.open).toHaveBeenCalledTimes(1);
    });

    rerender({ filePath: "book2.epub" });

    await waitFor(() => {
      expect(mockBook1.destroy).toHaveBeenCalled();
      expect(novel.open).toHaveBeenCalledTimes(2);
    });
  });

  it("should handle book with no sections", async () => {
    const mockBook = {
      sections: null,
      toc: [],
      destroy: vi.fn(),
    } as unknown as Book;
    novel.open.mockResolvedValue(mockBook);

    setupHook();

    await waitFor(() => {
      expect(novel.open).toHaveBeenCalled();
    });
    expect(mockDispatch).not.toHaveBeenCalledWith(setEntries(expect.anything()));
  });

  it("should handle cleanup when viewRef and bookRef are null", async () => {
    const { unmount } = renderHook(({ filePath }) => useNovelReader({ filePath }), {
      initialProps: { filePath: "" },
    });
    // Unmount before anything is loaded
    unmount();
    // No error should occur
  });

  it("should apply custom font and handle Linux specific styles", async () => {
    vi.mocked(useAppSelector).mockImplementation(<T>(selector: (state: RootState) => T): T => {
      const state = {
        ...defaultState,
        settings: {
          ...defaultState.settings,
          reader: {
            ...defaultState.settings.reader,
            novel: { fontFamily: "CustomFont", fontSize: 20 },
          },
        },
      };
      return selector(state as RootState);
    });

    const originalUserAgent = navigator.userAgent;
    Object.defineProperty(navigator, "userAgent", {
      value: "Linux",
      configurable: true,
    });

    const mockBook = { sections: [], toc: [], destroy: vi.fn() } as Book;
    novel.open.mockResolvedValue(mockBook);

    const { result } = setupHook();

    await waitFor(() => {
      const viewElement = result.current.viewerRef.current?.querySelector(
        "foliate-view",
      ) as MockView;
      expect(viewElement).not.toBeNull();
      const cssArgument = vi.mocked(viewElement.renderer.setStyles).mock.calls[0][0];
      expect(cssArgument).toContain('font-family: "CustomFont" !important;');
      expect(cssArgument).toContain("font-size: 20px !important;");
      expect(cssArgument).toContain('.vrtl { font-feature-settings: "vert"; }');
    });

    Object.defineProperty(navigator, "userAgent", {
      value: originalUserAgent,
      configurable: true,
    });
  });

  it("should handle load event when defaultView is missing", async () => {
    const mockBook = { sections: [], toc: [], destroy: vi.fn() } as Book;
    novel.open.mockResolvedValue(mockBook);

    const { result } = setupHook();

    await waitFor(() => {
      const viewElement = result.current.viewerRef.current?.querySelector(
        "foliate-view",
      ) as MockView;
      expect(viewElement).not.toBeNull();
    });

    const viewElement = result.current.viewerRef.current?.querySelector("foliate-view") as MockView;

    const mockDoc = {
      body: {},
      addEventListener: vi.fn(),
    };
    viewElement.dispatchEvent(new CustomEvent("load", { detail: { doc: mockDoc } }));
    expect(viewElement.renderer.removeAttribute).toHaveBeenCalledWith("max-inline-size");
  });

  it("should not navigate when clicking on a link", async () => {
    const mockBook = { sections: [], toc: [], destroy: vi.fn() } as Book;
    novel.open.mockResolvedValue(mockBook);

    const { result } = setupHook();

    await waitFor(() => {
      const viewElement = result.current.viewerRef.current?.querySelector(
        "foliate-view",
      ) as MockView;
      expect(viewElement).not.toBeNull();
    });

    const viewElement = result.current.viewerRef.current?.querySelector("foliate-view") as MockView;

    const mockDoc = document.createElement("div");
    const link = document.createElement("a");
    mockDoc.appendChild(link);

    viewElement.dispatchEvent(new CustomEvent("load", { detail: { doc: mockDoc } }));

    link.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(viewElement.next).not.toHaveBeenCalled();
  });

  it("should initialize with CFI if available, otherwise with index", async () => {
    vi.mocked(useAppSelector).mockImplementation(<T>(selector: (state: RootState) => T): T => {
      const state = {
        ...defaultState,
        reader: { index: 5, cfi: "saved-cfi", isNovel: true, novelStart: null },
      };
      return selector(state as RootState);
    });

    const mockBook = { sections: [], toc: [], destroy: vi.fn() } as Book;
    novel.open.mockResolvedValue(mockBook);

    const { result } = setupHook();

    await waitFor(() => {
      const viewElement = result.current.viewerRef.current?.querySelector(
        "foliate-view",
      ) as MockView;
      expect(viewElement).not.toBeNull();
      expect(viewElement.init).toHaveBeenCalledWith({ lastLocation: "saved-cfi" });
    });
  });

  it("should not re-navigate to the section start once relocate syncs the restored position", async () => {
    const mockBook = { sections: [], toc: [], destroy: vi.fn() } as Book;
    novel.open.mockResolvedValue(mockBook);

    const { rerender, result } = renderHook(
      ({ index, cfi, filePath }) => {
        vi.mocked(useAppSelector).mockImplementation(<T>(selector: (state: RootState) => T): T => {
          return selector({
            ...defaultState,
            reader: { index, cfi, isNovel: true, novelStart: null },
          } as RootState);
        });
        return useNovelReader({ filePath });
      },
      { initialProps: { index: 3, cfi: "restored-cfi" as string | null, filePath: "" } },
    );

    result.current.viewerRef.current = document.createElement("div");
    rerender({ index: 3, cfi: "restored-cfi", filePath: "test.epub" });

    await waitFor(() => {
      const viewElement = result.current.viewerRef.current?.querySelector(
        "foliate-view",
      ) as MockView;
      expect(viewElement).not.toBeNull();
      expect(viewElement.init).toHaveBeenCalledWith({ lastLocation: "restored-cfi" });
    });

    const viewElement = result.current.viewerRef.current?.querySelector("foliate-view") as MockView;

    // The view settled on the restored position and its relocate listener pushed
    // that exact location into the store. Syncing back must not move the view.
    viewElement.lastLocation = { cfi: "settled-cfi", section: { current: 3, total: 10 } };
    rerender({ index: 3, cfi: "settled-cfi", filePath: "test.epub" });

    expect(viewElement.goTo).not.toHaveBeenCalled();
  });

  it("should destroy book if unmounted during loading", async () => {
    let resolveBook: ((value: Book) => void) | undefined;
    const bookPromise = new Promise<Book>((resolve) => {
      resolveBook = resolve;
    });
    novel.open.mockReturnValue(bookPromise);

    const mockBook = {
      sections: [],
      toc: [],
      // A declared direction: the unmounted reader must not hand it to the next book.
      dir: "rtl",
      destroy: vi.fn(),
    } as unknown as Book;

    const { unmount, rerender, result } = renderHook(
      ({ filePath }) => useNovelReader({ filePath }),
      { initialProps: { filePath: "" } },
    );
    result.current.viewerRef.current = document.createElement("div");

    // Start loading
    rerender({ filePath: "test.epub" });

    // Ensure the book is being opened
    await waitFor(() => expect(novel.open).toHaveBeenCalled());

    // Unmount while loading (isMounted becomes false)
    unmount();

    // Resolve the book
    resolveBook?.(mockBook);

    await waitFor(() => {
      expect(mockBook.destroy).toHaveBeenCalled();
    });
    expect(mockDispatch).not.toHaveBeenCalledWith(setNovelDirection("rtl"));
  });

  it("should log an error if loading the book fails", async () => {
    const { error } = await import("@tauri-apps/plugin-log");
    novel.open.mockRejectedValue(new Error("File read error"));

    setupHook("error.epub");

    await waitFor(() => {
      expect(error).toHaveBeenCalledWith(
        expect.stringContaining("Error loading EPUB file: Error: File read error"),
      );
    });
  });

  // Verify that a novel whose file is gone says so, rather than leaving an empty viewer
  it("reports a missing EPUB as not found", async () => {
    novel.open.mockRejectedValue(new CommandError(ErrorCode.pathNotFound, "gone"));

    const { result } = setupHook("gone.epub");

    await waitFor(() => {
      expect(result.current.loadError).toEqual({ code: ErrorCode.pathNotFound });
    });
  });

  // Verify that a file which is still there is reported as a read failure, not as missing
  it("reports an unreadable EPUB as an I/O failure", async () => {
    novel.open.mockRejectedValue(new CommandError(ErrorCode.io, "File read error"));

    const { result } = setupHook("locked.epub");

    await waitFor(() => {
      expect(result.current.loadError).toEqual({ code: ErrorCode.io });
    });
  });

  // Verify that a book foliate-js cannot parse is reported as unreadable, not as missing
  it("reports an unparsable EPUB as damaged", async () => {
    novel.open.mockRejectedValue(new Error("bad zip"));

    const { result } = setupHook("broken.epub");

    await waitFor(() => {
      expect(result.current.loadError).toEqual({ code: ErrorCode.epub });
    });
  });

  it("should navigate to index if CFI is missing and index changes", async () => {
    const mockBook = { sections: [], toc: [], destroy: vi.fn() } as Book;
    novel.open.mockResolvedValue(mockBook);

    const { rerender, result } = renderHook(
      ({ index, filePath }) => {
        vi.mocked(useAppSelector).mockImplementation(<T>(selector: (state: RootState) => T): T => {
          return selector({
            ...defaultState,
            reader: { index, cfi: null, isNovel: true, novelStart: null },
          } as RootState);
        });
        return useNovelReader({ filePath });
      },
      { initialProps: { index: 0, filePath: "" } },
    );

    result.current.viewerRef.current = document.createElement("div");
    rerender({ index: 0, filePath: "test.epub" });

    await waitFor(() => {
      const viewElement = result.current.viewerRef.current?.querySelector(
        "foliate-view",
      ) as MockView;
      expect(viewElement).not.toBeNull();
    });

    const viewElement = result.current.viewerRef.current?.querySelector("foliate-view") as MockView;

    // Change index
    rerender({ index: 5, filePath: "test.epub" });

    await waitFor(() => {
      expect(viewElement.goTo).toHaveBeenCalledWith(5);
    });
  });

  it("should perform cleanup when unmounted", async () => {
    const mockBook = { sections: [], toc: [], destroy: vi.fn() } as Book;
    novel.open.mockResolvedValue(mockBook);

    const { unmount, result } = setupHook();

    await waitFor(() => {
      const viewElement = result.current.viewerRef.current?.querySelector(
        "foliate-view",
      ) as MockView;
      expect(viewElement).not.toBeNull();
    });

    const viewElement = result.current.viewerRef.current?.querySelector("foliate-view") as MockView;

    unmount();

    expect(viewElement.close).toHaveBeenCalled();
    expect(viewElement.remove).toHaveBeenCalled();
    expect(mockBook.destroy).toHaveBeenCalled();
  });

  it("closes and removes the view if unmounted while view.open is pending", async () => {
    const openDeferred = createDeferred();
    onCreateView = (view) => {
      view.open.mockReturnValue(openDeferred.promise);
    };
    novel.open.mockResolvedValue({ sections: [], toc: [], destroy: vi.fn() } as Book);

    const { result, unmount } = setupHook();
    await waitFor(() => {
      const view = result.current.viewerRef.current?.querySelector("foliate-view") as MockView;
      expect(view?.open).toHaveBeenCalled();
    });
    const viewElement = result.current.viewerRef.current?.querySelector("foliate-view") as MockView;

    unmount();
    viewElement.close.mockClear();
    viewElement.remove.mockClear();

    openDeferred.resolve();

    await waitFor(() => {
      expect(viewElement.close).toHaveBeenCalledTimes(1);
      expect(viewElement.remove).toHaveBeenCalledTimes(1);
    });
    expect(viewElement.renderer.setStyles).not.toHaveBeenCalled();
    expect(viewElement.init).not.toHaveBeenCalled();
  });

  it("finishes post-open teardown even when foliate-js view.close throws", async () => {
    const { debug, error } = await import("@tauri-apps/plugin-log");
    const openDeferred = createDeferred();
    onCreateView = (view) => {
      view.open.mockReturnValue(openDeferred.promise);
    };
    novel.open.mockResolvedValue({ sections: [], toc: [], destroy: vi.fn() } as Book);

    const { result, unmount } = setupHook();
    await waitFor(() => {
      const view = result.current.viewerRef.current?.querySelector("foliate-view") as MockView;
      expect(view?.open).toHaveBeenCalled();
    });
    const viewElement = result.current.viewerRef.current?.querySelector("foliate-view") as MockView;

    unmount();
    viewElement.remove.mockClear();
    viewElement.close.mockImplementation(() => {
      throw new TypeError("Cannot read properties of undefined (reading 'destroy')");
    });

    openDeferred.resolve();

    await waitFor(() => {
      expect(viewElement.remove).toHaveBeenCalledTimes(1);
    });
    expect(debug).toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });

  it("removes the view and destroys the book on unmount even when view.close throws mid-init", async () => {
    const { debug } = await import("@tauri-apps/plugin-log");
    onCreateView = (view) => {
      view.init.mockReturnValue(new Promise<void>(() => {}));
    };
    const mockBook = { sections: [], toc: [], destroy: vi.fn() } as Book;
    novel.open.mockResolvedValue(mockBook);

    const { result, unmount } = setupHook();
    await waitFor(() => {
      const view = result.current.viewerRef.current?.querySelector("foliate-view") as MockView;
      expect(view?.init).toHaveBeenCalled();
    });
    const viewElement = result.current.viewerRef.current?.querySelector("foliate-view") as MockView;

    viewElement.close.mockImplementation(() => {
      throw new TypeError("Cannot read properties of undefined (reading 'destroy')");
    });

    expect(() => unmount()).not.toThrow();
    expect(viewElement.remove).toHaveBeenCalledTimes(1);
    expect(mockBook.destroy).toHaveBeenCalledTimes(1);
    expect(debug).toHaveBeenCalled();
  });

  /** Opens a book and waits until its view's `init` has settled. */
  const showBook = async (state = defaultState, sections: Book["sections"] = []) => {
    vi.mocked(useAppSelector).mockImplementation(
      <T>(selector: (s: RootState) => T): T => selector(state as RootState),
    );
    const book = { sections, toc: [], destroy: vi.fn() } as Book;
    novel.open.mockResolvedValue(book);
    const hook = setupHook();
    await waitFor(() => {
      const view = hook.result.current.viewerRef.current?.querySelector("foliate-view") as MockView;
      expect(view?.init).toHaveBeenCalled();
    });
    await act(async () => {});
    return { ...hook, book };
  };

  const readError = (code: ErrorCode) => errorReported({ context: "load-novel", code });

  /** The newest view of the hook; the mock's `remove` leaves older ones in place. */
  const currentView = (hook: { result: { current: ReturnType<typeof useNovelReader> } }) => {
    const views = hook.result.current.viewerRef.current?.querySelectorAll("foliate-view");
    return views?.[views.length - 1] as MockView;
  };
  const withReader = (reader: Partial<typeof defaultState.reader>) => ({
    ...defaultState,
    reader: { ...defaultState.reader, ...reader },
  });
  const sections = (count: number) =>
    Array.from({ length: count }, (_, i) => ({ id: `s${i}` })) as Book["sections"];
  const reports = () =>
    vi.mocked(novelRelocated).mock.calls.map(([{ index, isSaved }]) => [index, isSaved]);

  it.each([
    ["its CFI", { index: 5, cfi: TEXT_CFI }, TEXT_CFI],
    [
      "the start of its CFI, when only a picture was on the screen",
      { index: 5, cfi: "epubcfi(/6/12!/4/42,,/2)" },
      "epubcfi(/6/12!/4/42)",
    ],
    [
      "its CFI, once it has one, though it opened at its end",
      { cfi: "cfi", novelStart: "last" },
      "cfi",
    ],
    ["its end", { novelStart: "last" }, { fraction: 1 }],
    ["its beginning", { novelStart: "first" }, 0],
    ["its section without a CFI", { index: 5 }, 5],
    ["its section with an empty CFI", { index: 5, cfi: "" }, 5],
    ["its last section when the stored one is gone", { index: 20 }, 14],
  ] as const)("opens the novel at %s", async (_, reader, lastLocation) => {
    const hook = await showBook(withReader(reader), sections(15));

    expect(currentView(hook).init).toHaveBeenCalledExactlyOnceWith({ lastLocation });
  });

  it("opens a novel at its stored section when the CFI's section is gone", async () => {
    onCreateView = (view) => {
      view.resolveNavigation.mockReturnValue({ index: -1 });
    };

    const hook = await showBook(withReader({ index: 20, cfi: "gone" }), sections(15));

    expect(currentView(hook).init).toHaveBeenCalledExactlyOnceWith({ lastLocation: 14 });
  });

  // The app may start with the bookshelf while the last book opens in the hidden reader.
  it("keeps the CFI of a novel that opens without a layout, and so without a place", async () => {
    onCreateView = (view) => {
      view.lastLocation = null;
    };

    const hook = await showBook(withReader({ index: 5, cfi: "cfi" }), sections(15));

    expect(currentView(hook).init).toHaveBeenCalledExactlyOnceWith({ lastLocation: "cfi" });
    expect(currentView(hook).goTo).not.toHaveBeenCalled();
  });

  it("goes to the section when the CFI's place in it is gone", async () => {
    onCreateView = (view) => {
      view.init.mockRejectedValue(new TypeError("parameter 1 is not of type 'Node'"));
    };

    const hook = await showBook(withReader({ index: 5, cfi: "cfi" }), sections(15));

    expect(currentView(hook).goTo).toHaveBeenCalledExactlyOnceWith(5);
    expect(hook.result.current.loadError).toBeNull();
  });

  it("shows a read error rather than going to the section", async () => {
    onCreateView = (view) => {
      view.init.mockImplementation(async () => {
        novel.loaders[0].lastError = new CommandError(ErrorCode.io);
        throw new TypeError("Cannot read properties of undefined");
      });
    };

    const hook = await showBook(withReader({ index: 5, cfi: "cfi" }), sections(15));

    expect(currentView(hook).goTo).not.toHaveBeenCalled();
    expect(hook.result.current.loadError).toEqual({ code: ErrorCode.io });
  });

  it("saves every place of a novel opened where it was left", async () => {
    onCreateView = (view) => {
      view.init.mockImplementation(async () => relocate(view, { index: 1 }, "navigation"));
    };
    const hook = await showBook();
    relocate(currentView(hook), { index: 2 }, "anchor");

    expect(reports()).toEqual([
      [1, true],
      [2, true],
    ]);
  });

  it.each(["page", "snap", "scroll", "navigation"])(
    "saves nothing of a novel opened at its end until the reader moves (%s)",
    async (reason) => {
      onCreateView = (view) => {
        view.init.mockImplementation(async () => relocate(view, { index: 1 }, "navigation"));
      };
      const hook = await showBook(withReader({ novelStart: "last" }));
      // Fonts and images that finish loading, a resize and a font change.
      relocate(currentView(hook), { index: 2 }, "anchor");
      relocate(currentView(hook), { index: 3 }, reason);
      relocate(currentView(hook), { index: 4 }, "anchor");

      expect(reports()).toEqual([
        [1, false],
        [2, false],
        [3, true],
        [4, true],
      ]);
    },
  );

  it("still saves nothing after a read error reopened the untouched novel", async () => {
    onCreateView = (view) => {
      view.init.mockImplementation(async () => relocate(view, { index: 1 }, "navigation"));
    };
    const hook = await showBook(withReader({ novelStart: "last" }));
    const first = currentView(hook);

    await act(async () => {
      novel.loaders[0].onReadError(new CommandError(ErrorCode.io));
      // foliate-js goes on after the failed read, with the place it showed before.
      first.renderer.dispatchEvent(new CustomEvent("relocate", { detail: { reason: "page" } }));
    });
    await waitFor(() => expect(currentView(hook)).not.toBe(first));
    await waitFor(() => expect(reports()).toHaveLength(2));

    expect(reports()).toEqual([
      [1, false],
      [1, false],
    ]);
  });

  // foliate-js drops the query from the address it gives.
  it.each([
    ["https://a.example/watch?v=1", "https://a.example/watch", ["https://a.example/watch?v=1"]],
    ["javascript:alert(1)", "javascript:alert(1)", []],
  ])("follows an external link to %s only if it may", async (written, href, opened) => {
    const hook = await showBook();
    const a = document.createElement("a");
    a.setAttribute("href", written);
    const event = new CustomEvent("external-link", { detail: { a, href }, cancelable: true });

    currentView(hook).dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(vi.mocked(openUrl).mock.calls).toEqual(opened.map((url) => [url]));
  });

  it.each([
    ["the blank page before a section", 0, 5, false],
    ["the first page of the text", 1, 5, true],
    ["the last page of the text", 3, 5, true],
    ["the blank page behind a section", 4, 5, false],
    ["the only page of the text", 1, 3, true],
  ])("handles a report on %s (%i of %i): %s", async (_, page, pages, isReported) => {
    const hook = await showBook(withReader({ novelStart: "last" }));
    Object.assign(currentView(hook).renderer, { page, pages });

    relocate(currentView(hook), { index: 2 });

    expect(reports()).toEqual(isReported ? [[2, true]] : []);
  });

  it("does not take a blank page for the reader's move", async () => {
    const hook = await showBook(withReader({ novelStart: "last" }));
    Object.assign(currentView(hook).renderer, { page: 4, pages: 5 });
    relocate(currentView(hook), { index: 2 });
    Object.assign(currentView(hook).renderer, { page: 3 });

    relocate(currentView(hook), { index: 2 }, "anchor");

    expect(reports()).toEqual([[2, false]]);
  });

  it("reports nothing while the view has no place", async () => {
    const hook = await showBook();
    const view = currentView(hook);
    view.lastLocation = null;

    view.renderer.dispatchEvent(new CustomEvent("relocate", { detail: { reason: "page" } }));

    expect(reports()).toEqual([]);
  });

  it.each([
    [0.4, 0.4],
    [1.02, 1],
    [-0.1, 0],
    [Number.NaN, null],
    [Number.POSITIVE_INFINITY, null],
    [undefined, null],
  ])("reports the share %s of the text as %s", async (fraction, progress) => {
    const hook = await showBook();

    relocate(currentView(hook), { index: 2, fraction });

    expect(novelRelocated).toHaveBeenLastCalledWith(expect.objectContaining({ progress }));
  });

  it("shows the read error behind a failed first load", async () => {
    onCreateView = (view) => {
      view.init.mockImplementation(async () => {
        novel.loaders[0].lastError = new CommandError(ErrorCode.io);
        throw new TypeError("Cannot read properties of undefined");
      });
    };
    novel.open.mockResolvedValue({ sections: [], toc: [], destroy: vi.fn() } as Book);

    const { result } = setupHook();

    await waitFor(() => {
      expect(result.current.loadError).toEqual({ code: ErrorCode.io });
    });
  });

  it("reports a read error after the book is shown", async () => {
    const { result } = await showBook();

    await act(async () => {
      novel.loaders[0].onReadError(new CommandError(ErrorCode.io));
    });

    expect(mockDispatch.mock.calls.filter(([action]) => errorReported.match(action))).toEqual([
      [readError(ErrorCode.io)],
    ]);
    expect(result.current.loadError).toBeNull();
  });

  it("does not report a read error while the book opens", async () => {
    onCreateView = (view) => {
      view.init.mockReturnValue(new Promise<void>(() => {}));
    };
    novel.open.mockResolvedValue({ sections: [], toc: [], destroy: vi.fn() } as Book);
    const { result } = setupHook();
    await waitFor(() => {
      const view = result.current.viewerRef.current?.querySelector("foliate-view") as MockView;
      expect(view?.init).toHaveBeenCalled();
    });

    await act(async () => {
      novel.loaders[0].onReadError(new CommandError(ErrorCode.io));
    });

    expect(mockDispatch.mock.calls.some(([action]) => errorReported.match(action))).toBe(false);
  });

  it("reopens the book at its position after a read error", async () => {
    const cfi = "epubcfi(/6/8!/4/2)";
    const { result } = await showBook({
      ...defaultState,
      reader: { ...defaultState.reader, cfi },
    });
    const firstView = result.current.viewerRef.current?.querySelector("foliate-view") as MockView;

    await act(async () => {
      novel.loaders[0].onReadError(new CommandError(ErrorCode.zip));
      novel.loaders[0].onReadError(new CommandError(ErrorCode.zip));
    });

    await waitFor(() => expect(novel.loaders).toHaveLength(2));
    expect(firstView.close).toHaveBeenCalled();
    // The mock's `remove` leaves the old element in place, so the new view is the last one.
    await waitFor(() => {
      const views = result.current.viewerRef.current?.querySelectorAll("foliate-view");
      const view = views?.[views.length - 1] as MockView;
      expect(view).not.toBe(firstView);
      expect(view?.init).toHaveBeenCalledWith({ lastLocation: cfi });
    });
    await act(async () => {});
    expect(novel.loaders).toHaveLength(2);
  });

  it("shows the overlay when the reopen fails", async () => {
    const { result } = await showBook();
    novel.open.mockRejectedValue(new CommandError(ErrorCode.io));

    await act(async () => {
      novel.loaders[0].onReadError(new CommandError(ErrorCode.zip));
    });

    await waitFor(() => {
      expect(result.current.loadError).toEqual({ code: ErrorCode.io });
    });
    expect(mockDispatch.mock.calls.filter(([action]) => errorReported.match(action))).toEqual([
      [readError(ErrorCode.zip)],
    ]);
  });

  const latestActions = () =>
    vi.mocked(useRegisterReaderActions).mock.calls.at(-1)?.[0] as Pick<
      ReaderActions,
      "nextPage" | "previousPage" | "firstPage"
    >;
  /** What was asked of the adjacent-book navigation. */
  const adjacentRequests = () =>
    mockDispatch.mock.calls.flatMap(([action]) =>
      adjacentBookRequested.match(action) ? [action.payload] : [],
    );

  describe("at the ends of the book", () => {
    it.each([
      ["nextPage", "next"],
      ["previousPage", "previous"],
    ] as const)("asks for the adjacent book when %s moves nothing", async (action, direction) => {
      const hook = await showBook();
      Object.assign(currentView(hook).renderer, { atStart: true, atEnd: true });

      let moved: boolean | undefined;
      await act(async () => {
        moved = latestActions()[action]();
      });

      expect(moved).toBe(true);
      expect(adjacentRequests()).toEqual([{ direction, source: "pageEnd" }]);
    });

    it("asks for no other book when the page turned", async () => {
      const hook = await showBook();
      const view = currentView(hook);
      Object.assign(view.renderer, { atEnd: true });
      view.next.mockImplementation(async () => relocate(view, { index: 2 }));

      await act(async () => {
        latestActions().nextPage();
      });

      expect(adjacentRequests()).toEqual([]);
    });

    it("asks for no other book in the rest of a spin", async () => {
      const hook = await showBook();
      Object.assign(currentView(hook).renderer, { atStart: true, atEnd: true });

      await act(async () => {
        latestActions().nextPage({ crossBook: false });
      });
      await act(async () => {
        latestActions().previousPage({ crossBook: false });
      });

      expect(currentView(hook).next).toHaveBeenCalled();
      expect(currentView(hook).prev).toHaveBeenCalled();
      expect(adjacentRequests()).toEqual([]);
    });

    // The next book may open before the spin is over.
    it("stops the wheel gesture", async () => {
      const stop = vi.spyOn(wheelGesture, "stop");
      const hook = await showBook();
      Object.assign(currentView(hook).renderer, { atEnd: true });

      await act(async () => {
        latestActions().nextPage();
      });

      expect(stop).toHaveBeenCalledOnce();
    });

    it("asks for no other book once the reader is closed", async () => {
      const hook = await showBook();
      const view = currentView(hook);
      Object.assign(view.renderer, { atEnd: true });
      const turn = createDeferred();
      view.next.mockReturnValueOnce(turn.promise);

      latestActions().nextPage();
      hook.unmount();
      await act(async () => {
        turn.resolve();
      });

      expect(adjacentRequests()).toEqual([]);
    });

    it("asks for no other book on a press right after Home", async () => {
      const hook = await showBook();
      const view = currentView(hook);
      Object.assign(view.renderer, { atEnd: true });
      const jump = createDeferred();
      view.goToFraction.mockReturnValueOnce(jump.promise);

      latestActions().firstPage();
      latestActions().nextPage();
      await act(async () => {
        jump.resolve();
      });

      expect(view.next).not.toHaveBeenCalled();
      expect(adjacentRequests()).toEqual([]);
    });

    it("shows a read error, not another book, when the next section cannot be read", async () => {
      const hook = await showBook();
      const view = currentView(hook);
      Object.assign(view.renderer, { page: 2, pages: 4, atEnd: true });
      view.next.mockImplementation(async () => {
        // The blank page on the way to the section.
        Object.assign(view.renderer, { page: 3 });
        relocate(view, { index: 0 });
        novel.loaders[0].onReadError(new CommandError(ErrorCode.io));
      });

      await act(async () => {
        latestActions().nextPage();
      });

      expect(mockDispatch).toHaveBeenCalledWith(readError(ErrorCode.io));
      expect(adjacentRequests()).toEqual([]);
    });

    // React closes the old view only after the moves that already ran have ended.
    it.each([
      ["ends", () => Promise.resolve()],
      ["fails", () => Promise.reject(new Error("no section"))],
    ])("does nothing when a turn %s after a read error", async (_, end) => {
      const { warn } = await import("@tauri-apps/plugin-log");
      const hook = await showBook();
      const view = currentView(hook);
      Object.assign(view.renderer, { atEnd: true });
      view.next.mockImplementation(async () => {
        novel.loaders[0].onReadError(new CommandError(ErrorCode.io));
        await end();
      });

      await act(async () => {
        latestActions().nextPage();
      });

      expect(adjacentRequests()).toEqual([]);
      expect(warn).not.toHaveBeenCalled();
    });
  });

  it("jumps to a link inside the book after the move that runs", async () => {
    const hook = await showBook();
    const view = currentView(hook);
    const turn = createDeferred();
    view.next.mockReturnValueOnce(turn.promise);
    latestActions().nextPage();
    const link = new CustomEvent("link", {
      detail: { a: document.createElement("a"), href: "c2.xhtml#a" },
      cancelable: true,
    });

    view.dispatchEvent(link);

    expect(link.defaultPrevented).toBe(true);
    expect(view.goTo).not.toHaveBeenCalled();
    await act(async () => {
      turn.resolve();
    });
    expect(view.goTo.mock.calls).toEqual([["c2.xhtml#a"]]);
  });

  describe("a move that never ends", () => {
    const pressWhileStuck = async () => {
      const hook = await showBook(withReader({ novelStart: "last" }));
      const first = currentView(hook);
      first.next.mockReturnValueOnce(new Promise(() => {}));
      latestActions().nextPage();
      const now = performance.now();
      vi.spyOn(performance, "now").mockReturnValue(now + STUCK_MOVE_MS);
      return { hook, first };
    };

    it("reopens the book on the next press", async () => {
      const { hook, first } = await pressWhileStuck();

      await act(async () => {
        latestActions().nextPage();
      });

      await waitFor(() => expect(novel.loaders).toHaveLength(2));
      expect(first.close).toHaveBeenCalled();
      await waitFor(() => expect(currentView(hook)).not.toBe(first));
      expect(mockDispatch.mock.calls.some(([action]) => errorReported.match(action))).toBe(false);
    });

    it("ignores the old view while the book reopens", async () => {
      const { first } = await pressWhileStuck();

      await act(async () => {
        latestActions().nextPage();
        relocate(first, { index: 3 });
        novel.loaders[0].onReadError(new CommandError(ErrorCode.io));
      });

      await waitFor(() => expect(novel.loaders).toHaveLength(2));
      expect(reports()).toEqual([]);
      expect(mockDispatch.mock.calls.some(([action]) => errorReported.match(action))).toBe(false);
    });
  });

  it("logs a failed page turn", async () => {
    const { error } = await import("@tauri-apps/plugin-log");
    onCreateView = (view) => {
      view.next.mockRejectedValue(new Error("section failed"));
    };
    await showBook();
    const actions = vi.mocked(useRegisterReaderActions).mock.calls.at(-1)?.[0] as ReaderActions;

    let moved: boolean | undefined;
    await act(async () => {
      moved = actions.nextPage?.() as boolean | undefined;
    });

    expect(moved).toBe(true);
    await waitFor(() => {
      expect(error).toHaveBeenCalledWith(expect.stringContaining("section failed"));
    });
  });

  it("disposes the loader before destroying the book", async () => {
    const { unmount, book } = await showBook();

    unmount();

    const dispose = novel.loaders[0].dispose.mock.invocationCallOrder[0];
    const destroy = vi.mocked(book.destroy as () => void).mock.invocationCallOrder[0];
    expect(dispose).toBeLessThan(destroy);
  });

  it("is loading until the first section is shown", async () => {
    let resolveInit: (() => void) | undefined;
    onCreateView = (view) => {
      view.init.mockReturnValue(
        new Promise<void>((resolve) => {
          resolveInit = resolve;
        }),
      );
    };
    novel.open.mockResolvedValue({ sections: [], toc: [], destroy: vi.fn() } as Book);
    const seen: boolean[] = [];

    const { result, rerender } = renderHook(
      ({ filePath }) => {
        const reader = useNovelReader({ filePath });
        seen.push(reader.isLoading);
        return reader;
      },
      { initialProps: { filePath: "" } },
    );

    expect(seen[0]).toBe(true);
    result.current.viewerRef.current = document.createElement("div");
    rerender({ filePath: "test.epub" });
    await waitFor(() => expect(resolveInit).toBeDefined());
    expect(result.current.isLoading).toBe(true);

    await act(async () => {
      resolveInit?.();
    });

    expect(result.current.isLoading).toBe(false);
  });

  it("stops loading when the load fails", async () => {
    novel.open.mockRejectedValue(new CommandError(ErrorCode.io));

    const { result } = setupHook();

    await waitFor(() => expect(result.current.loadError).toEqual({ code: ErrorCode.io }));
    expect(result.current.isLoading).toBe(false);
  });

  it("stops loading when the book is not a novel", async () => {
    vi.mocked(useAppSelector).mockImplementation(
      <T>(selector: (state: RootState) => T): T =>
        selector({
          ...defaultState,
          reader: { ...defaultState.reader, isNovel: false },
        } as RootState),
    );

    const { result } = setupHook();

    await waitFor(() => expect(result.current.isLoading).toBe(false));
  });

  interface ReaderProps {
    index: number;
    cfi?: string | null;
    filePath: string;
  }

  /** Renders the hook at `index` (no CFI) and opens `filePath`; returns the views made. */
  const renderAtIndex = async (
    prepare?: (view: MockView) => void,
    firstCfi: string | null = null,
  ) => {
    const views: MockView[] = [];
    onCreateView = (view) => {
      views.push(view);
      prepare?.(view);
    };
    novel.open.mockResolvedValue({ sections: [], toc: [], destroy: vi.fn() } as Book);
    const hook = renderHook(
      ({ index, cfi = null, filePath }: ReaderProps) => {
        vi.mocked(useAppSelector).mockImplementation(
          <T>(selector: (state: RootState) => T): T =>
            selector({
              ...defaultState,
              reader: { ...defaultState.reader, index, cfi },
            } as RootState),
        );
        return useNovelReader({ filePath });
      },
      { initialProps: { index: 0, filePath: "" } as ReaderProps },
    );
    hook.result.current.viewerRef.current = document.createElement("div");
    hook.rerender({ index: 0, cfi: firstCfi, filePath: "a.epub" });
    await waitFor(() => expect(views[0]?.init).toHaveBeenCalled());
    await act(async () => {});
    return { ...hook, views };
  };

  it("reports that the range of a screen ends in a hidden element", async () => {
    const { views } = await renderAtIndex();
    const hidden = document.createElement("div");
    vi.spyOn(hidden, "getClientRects").mockReturnValue([] as unknown as DOMRectList);
    const range = document.createRange();
    range.selectNodeContents(hidden);
    const cfi = "epubcfi(/6/4!/4,/2/1:0,/42/1:4)";

    relocate(views[0], { index: 1, cfi, range });

    expect(mockDispatch).toHaveBeenLastCalledWith(
      novelRelocated({ index: 1, cfi, progress: null, isSaved: true, isTooLong: true }),
    );
  });

  it.each([
    [
      "the text of a bookmark",
      "epubcfi(/6/4!/4,/10/1:0,/14/1:20)",
      "epubcfi(/6/4!/4,/10/1:0,/14/1:20)",
    ],
    ["the start of a bookmarked picture", "epubcfi(/6/4!/4/42,,/2)", "epubcfi(/6/4!/4/42)"],
  ])("jumps to %s", async (_name, cfi, target) => {
    const { rerender, views } = await renderAtIndex();

    rerender({ index: 1, cfi, filePath: "a.epub" });

    expect(views[0].goTo.mock.calls).toEqual([[target]]);
  });

  it("sends only the latest of the section jumps made while one is in flight", async () => {
    const { rerender, views } = await renderAtIndex();
    const first = createDeferred();
    views[0].goTo.mockReturnValueOnce(first.promise);

    rerender({ index: 1, filePath: "a.epub" });
    rerender({ index: 2, filePath: "a.epub" });
    rerender({ index: 3, filePath: "a.epub" });

    expect(views[0].goTo.mock.calls).toEqual([[1]]);
    await act(async () => {
      first.resolve();
    });
    expect(views[0].goTo.mock.calls).toEqual([[1], [3]]);
  });

  it("goes back to the shown section when it is chosen again during a jump", async () => {
    const { rerender, views } = await renderAtIndex();
    const first = createDeferred();
    views[0].goTo.mockReturnValueOnce(first.promise);

    rerender({ index: 5, filePath: "a.epub" });
    rerender({ index: 0, filePath: "a.epub" });
    await act(async () => {
      first.resolve();
    });

    expect(views[0].goTo.mock.calls).toEqual([[5], [0]]);
  });

  it.each(["epubcfi(/6/4)", ""])(
    "makes no second jump when a jump reports its place (%j)",
    async (cfi) => {
      const { rerender, views } = await renderAtIndex();
      const first = createDeferred();
      views[0].goTo.mockReturnValueOnce(first.promise);
      rerender({ index: 5, filePath: "a.epub" });

      // The report reaches the store before foliate-js ends the jump.
      relocate(views[0], { cfi: cfi || undefined, section: { current: 5, total: 9 } });
      rerender({ index: 5, cfi, filePath: "a.epub" });
      await act(async () => {
        first.resolve();
      });

      expect(views[0].goTo.mock.calls).toEqual([[5]]);
    },
  );

  describe("while the book opens", () => {
    it("a jump waits until it is open", async () => {
      const opening = createDeferred();
      const { rerender, views } = await renderAtIndex((view) => {
        view.init.mockReturnValue(opening.promise);
      });

      rerender({ index: 3, filePath: "a.epub" });
      expect(views[0].goTo).not.toHaveBeenCalled();
      await act(async () => {
        opening.resolve();
      });

      expect(views[0].goTo.mock.calls).toEqual([[3]]);
    });

    it("a jump waits until the section shown instead of a lost place is open", async () => {
      const fallback = createDeferred();
      const { rerender, views } = await renderAtIndex((view) => {
        view.init.mockRejectedValue(new Error("no such place"));
        view.goTo.mockReturnValueOnce(fallback.promise);
      }, "epubcfi(/6/2)");

      rerender({ index: 3, filePath: "a.epub" });
      expect(views[0].goTo.mock.calls).toEqual([[0]]);
      await act(async () => {
        fallback.resolve();
      });

      expect(views[0].goTo.mock.calls).toEqual([[0], [3]]);
    });

    it("no jump goes to a book that could not be opened", async () => {
      let fail: ((reason: unknown) => void) | undefined;
      const { rerender, views } = await renderAtIndex((view) => {
        view.init.mockReturnValue(
          new Promise<void>((_, reject) => {
            fail = reject;
          }),
        );
      });

      rerender({ index: 3, filePath: "a.epub" });
      await act(async () => {
        fail?.(new Error("damaged"));
      });

      expect(views[0].goTo).not.toHaveBeenCalled();
    });
  });

  it("reopens the book at the chosen section after a stuck jump", async () => {
    const { rerender, views } = await renderAtIndex();
    novel.open.mockResolvedValue({
      sections: Array.from({ length: 9 }, (_, i) => ({ id: `s${i}` })),
      toc: [],
      destroy: vi.fn(),
    } as unknown as Book);
    views[0].goTo.mockReturnValueOnce(new Promise(() => {}));
    rerender({ index: 5, filePath: "a.epub" });
    const now = performance.now();
    vi.spyOn(performance, "now").mockReturnValue(now + STUCK_MOVE_MS);

    rerender({ index: 7, filePath: "a.epub" });

    await waitFor(() => expect(views[1]?.init).toHaveBeenCalled());
    expect(views[1].init).toHaveBeenCalledExactlyOnceWith({ lastLocation: 7 });
    expect(views[0].goTo.mock.calls).toEqual([[5]]);
  });

  it("sends a jump after the previous one failed", async () => {
    const { rerender, views } = await renderAtIndex();
    let rejectFirst: ((reason: unknown) => void) | undefined;
    views[0].goTo.mockReturnValueOnce(
      new Promise<void>((_, reject) => {
        rejectFirst = reject;
      }),
    );

    rerender({ index: 1, filePath: "a.epub" });
    rerender({ index: 2, filePath: "a.epub" });
    await act(async () => {
      rejectFirst?.(new Error("section failed"));
    });

    expect(views[0].goTo.mock.calls).toEqual([[1], [2]]);
  });

  it("does not carry a jump over to the next book", async () => {
    const { rerender, views } = await renderAtIndex();
    const first = createDeferred();
    views[0].goTo.mockReturnValueOnce(first.promise);
    rerender({ index: 1, filePath: "a.epub" });
    rerender({ index: 2, filePath: "a.epub" });

    rerender({ index: 2, filePath: "b.epub" });
    await waitFor(() => expect(views[1]?.init).toHaveBeenCalled());
    await act(async () => {
      first.resolve();
    });

    expect(views[0].goTo.mock.calls).toEqual([[1]]);
    expect(views[1].goTo).not.toHaveBeenCalled();
  });
});
