import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BY_SIDE_READER_SHORTCUTS } from "../../../test/factories";
import {
  createBasePreloadedState,
  createTestStore,
  renderWithProviders,
  testI18n,
} from "../../../test/utils";
import { ErrorCode } from "../../../types/Error";
import { adjacentBookRequested } from "../adjacentBook/adjacentBookSlice";
import { useDisplaySize } from "../hooks/useDisplaySize";
import * as loupe from "../hooks/useLoupe";
import * as magnifiedPages from "../hooks/useMagnifiedPages";
import * as pageNavigation from "../hooks/usePageNavigation";
import * as viewerController from "../hooks/useViewerController";
import { ReaderInputProvider } from "../input/ReaderInputContext";
import ComicReader from "./ComicReader";
import type { LoupeProps } from "./Loupe";

const { loupeMock } = vi.hoisted(() => ({
  loupeMock: vi.fn(({ children }: LoupeProps) => <>{children}</>),
}));

// Mock the hooks and Loupe
vi.mock("../hooks/useViewerController");
vi.mock("../hooks/usePageNavigation");
vi.mock("../hooks/useMagnifiedPages");
vi.mock("../hooks/useLoupe");
// The real hook, spied on so the loupe's tests can give the reader a measured size.
vi.mock("../hooks/useDisplaySize", async (importActual) => {
  const actual = await importActual<typeof import("../hooks/useDisplaySize")>();
  return { ...actual, useDisplaySize: vi.fn(actual.useDisplaySize) };
});
const { useDisplaySize: realUseDisplaySize } =
  await vi.importActual<typeof import("../hooks/useDisplaySize")>("../hooks/useDisplaySize");
vi.mock("./Loupe", () => ({
  default: (props: LoupeProps) => loupeMock(props),
}));

/** The reader inside the input provider that BookReader mounts around it. */
const ProvidedComicReader = () => (
  <ReaderInputProvider>
    <ComicReader />
  </ReaderInputProvider>
);

describe("ComicReader", () => {
  const user = userEvent.setup();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useDisplaySize).mockImplementation(realUseDisplaySize);

    // Default mock implementation for usePageNavigation
    vi.mocked(pageNavigation.usePageNavigation).mockReturnValue({
      handleClicked: vi.fn(),
      handleContextMenu: vi.fn(),
      handleWheeled: vi.fn(),
    });

    // The loupe is closed by default, which is how every test but the loupe's own sees it.
    vi.mocked(loupe.useLoupe).mockReturnValue({
      isLoupeEnabled: false,
      containerRef: { current: null },
      handleMouseMove: vi.fn(),
      handleMouseLeave: vi.fn(),
      toggleLoupe: vi.fn(),
      lens: {
        positionRef: { current: { x: 0, y: 0 } },
        readerSizeRef: { current: { width: 0, height: 0 } },
        drawRef: { current: null },
        drawNow: vi.fn(),
      },
    });
    vi.mocked(magnifiedPages.useMagnifiedPages).mockReturnValue(new Map());

    // Default mock implementation for useViewerController
    vi.mocked(viewerController.useViewerController).mockReturnValue({
      displayedLayout: null,
      moveForward: vi.fn(),
      moveBack: vi.fn(),
      moveToFirst: vi.fn(),
      moveToLast: vi.fn(),
      isImageLoading: false,
    });
  });

  describe("keyboard", () => {
    it("turns the page through the registered reader for a key press while the reader view is active", () => {
      const preloadedState = createBasePreloadedState();
      preloadedState.view.activeView = "reader";
      renderWithProviders(<ProvidedComicReader />, { preloadedState });

      fireEvent.keyDown(document.body, { key: "ArrowLeft" });

      // Right to left by default, so the left arrow moves forward.
      const { moveForward } = vi.mocked(viewerController.useViewerController).mock.results[0].value;
      expect(moveForward).toHaveBeenCalledTimes(1);
    });

    it("jumps to the first page with Home and to the last with End", () => {
      const preloadedState = createBasePreloadedState();
      preloadedState.view.activeView = "reader";
      renderWithProviders(<ProvidedComicReader />, { preloadedState });

      fireEvent.keyDown(document.body, { key: "Home" });
      fireEvent.keyDown(document.body, { key: "End" });

      const { moveToFirst, moveToLast } = vi.mocked(viewerController.useViewerController).mock
        .results[0].value;
      expect(moveToFirst).toHaveBeenCalledTimes(1);
      expect(moveToLast).toHaveBeenCalledTimes(1);
    });

    it("ignores a key press while the bookshelf view is active", () => {
      const preloadedState = createBasePreloadedState();
      preloadedState.view.activeView = "bookshelf";
      renderWithProviders(<ProvidedComicReader />, { preloadedState, view: "reader" });

      fireEvent.keyDown(document.body, { key: "ArrowLeft" });

      const { moveForward } = vi.mocked(viewerController.useViewerController).mock.results[0].value;
      expect(moveForward).not.toHaveBeenCalled();
    });
  });

  it("toggles the loupe at the pointer with its mouse button over the reader area", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.shortcuts.reader.toggleLoupe = ["MouseMiddle"];
    renderWithProviders(<ProvidedComicReader />, { preloadedState });

    fireEvent.mouseDown(screen.getByTestId("comic-reader-area"), {
      button: 1,
      clientX: 30,
      clientY: 40,
    });

    const { toggleLoupe } = vi.mocked(loupe.useLoupe).mock.results[0].value;
    expect(toggleLoupe).toHaveBeenCalledWith({ clientX: 30, clientY: 40 });
  });

  it("measures the reader area before the first page arrives", () => {
    const observed: Element[] = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe(element: Element) {
          observed.push(element);
        }
        unobserve() {}
        disconnect() {}
      },
    );

    // Nothing is on screen yet — which is exactly when the area has to be measured,
    // because no page is asked for until its size has been reported.
    renderWithProviders(<ProvidedComicReader />, { preloadedState: createBasePreloadedState() });

    expect(observed).toContain(screen.getByTestId("comic-reader-area"));
    vi.unstubAllGlobals();
  });

  it("reports the measured viewport to the controller", () => {
    renderWithProviders(<ProvidedComicReader />, { preloadedState: createBasePreloadedState() });

    // jsdom lays nothing out, so the measurement is zero — what matters is that the
    // controller is given one at all, since it is what gates every page request.
    expect(vi.mocked(viewerController.useViewerController)).toHaveBeenCalledWith(
      expect.objectContaining({ displaySize: { width: 0, height: 0 } }),
    );
  });

  it("tells the controller whether the open book has previews", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.hasPreviews = true;
    renderWithProviders(<ProvidedComicReader />, { preloadedState });

    expect(vi.mocked(viewerController.useViewerController)).toHaveBeenCalledWith(
      expect.objectContaining({ hasPreviews: true }),
    );
  });

  describe("the loupe", () => {
    const half = { width: 500, height: 800 };

    beforeEach(() => {
      vi.mocked(useDisplaySize).mockReturnValue({ width: 1000, height: 800 });
    });

    /** A fake decoded magnified image element carrying `src`. */
    const decodedImage = (src: string) => {
      const element = document.createElement("img");
      element.src = src;
      return element;
    };

    const mockOpenLoupe = () => {
      vi.mocked(loupe.useLoupe).mockReturnValue({
        isLoupeEnabled: true,
        containerRef: { current: null },
        handleMouseMove: vi.fn(),
        handleMouseLeave: vi.fn(),
        toggleLoupe: vi.fn(),
        lens: {
          positionRef: { current: { x: 10, y: 10 } },
          readerSizeRef: { current: { width: 1000, height: 800 } },
          drawRef: { current: null },
          drawNow: vi.fn(),
        },
      });
    };

    /** The open loupe, over a spread of `p1.jpg` and `p2.jpg`. */
    const openOverASpread = (magnified: ReadonlyMap<string, HTMLImageElement>) => {
      mockOpenLoupe();
      vi.mocked(magnifiedPages.useMagnifiedPages).mockReturnValue(magnified);
      vi.mocked(viewerController.useViewerController).mockReturnValue({
        displayedLayout: {
          isSpread: true,
          firstImage: { url: "blob:p1", width: 100, height: 100 },
          firstEntry: "p1.jpg",
          secondImage: { url: "blob:p2", width: 100, height: 100 },
          secondEntry: "p2.jpg",
          nextIndexIncrement: 2,
        },
        moveForward: vi.fn(),
        moveBack: vi.fn(),
        moveToFirst: vi.fn(),
        moveToLast: vi.fn(),
        isImageLoading: false,
      });

      const preloadedState = createBasePreloadedState();
      preloadedState.settings.reader.comic.enableSpread = true;
      preloadedState.reader.entries = ["p1.jpg", "p2.jpg"];
      preloadedState.reader.history = ["book.zip"];
      preloadedState.reader.historyIndex = 0;
      return renderWithProviders(<ProvidedComicReader />, { preloadedState });
    };

    it("asks for the pages on screen at the configured zoom", () => {
      openOverASpread(new Map());

      // Screen order, right-to-left by default: p2 is on the left.
      expect(vi.mocked(magnifiedPages.useMagnifiedPages)).toHaveBeenCalledWith(
        "book.zip",
        [
          { entry: "p2.jpg", box: half },
          { entry: "p1.jpg", box: half },
        ],
        2,
        true,
      );
    });

    it("gives the lens the pages on screen with their magnified copies", () => {
      const p1Full = decodedImage("blob:p1-full");
      openOverASpread(new Map([["p1.jpg", p1Full]]));

      const props = loupeMock.mock.calls.at(-1)?.[0] as LoupeProps;
      expect(props.pages).toHaveLength(2);
      // RTL by default: left slot holds p2.jpg (no magnified copy yet), right holds p1.jpg.
      expect(props.pages[0].slot.entry).toBe("p2.jpg");
      expect(props.pages[0].magnified).toBeUndefined();
      expect(props.pages[0].displayed()).toBe(screen.getByAltText("Left Page"));
      expect(props.pages[1].slot.entry).toBe("p1.jpg");
      expect(props.pages[1].magnified).toBe(p1Full);
      expect(props.pages[1].displayed()).toBe(screen.getByAltText("Right Page"));
    });

    it("redraws the lens when a displayed page image finishes loading", () => {
      openOverASpread(new Map());
      const { lens } = vi.mocked(loupe.useLoupe).mock.results[0].value;

      fireEvent.load(screen.getByAltText("Left Page"));

      expect(lens.drawNow).toHaveBeenCalledTimes(1);
    });

    it("magnifies the pages on screen, not the ones the index has moved to", () => {
      mockOpenLoupe();
      vi.mocked(magnifiedPages.useMagnifiedPages).mockReturnValue(new Map());
      vi.mocked(viewerController.useViewerController).mockReturnValue({
        displayedLayout: {
          isSpread: false,
          firstImage: { url: "blob:p1", width: 100, height: 100 },
          firstEntry: "p1.jpg",
          nextIndexIncrement: 1,
        },
        moveForward: vi.fn(),
        moveBack: vi.fn(),
        moveToFirst: vi.fn(),
        moveToLast: vi.fn(),
        isImageLoading: true,
      });

      const preloadedState = createBasePreloadedState();
      preloadedState.reader.entries = ["p1.jpg", "p2.jpg", "p3.jpg"];
      preloadedState.reader.index = 2;
      preloadedState.reader.history = ["book.zip"];
      preloadedState.reader.historyIndex = 0;
      renderWithProviders(<ProvidedComicReader />, { preloadedState });

      expect(vi.mocked(magnifiedPages.useMagnifiedPages)).toHaveBeenCalledWith(
        "book.zip",
        [{ entry: "p1.jpg", box: { width: 1000, height: 800 } }],
        2,
        true,
      );
    });

    it("never requests a page that failed", () => {
      mockOpenLoupe();
      vi.mocked(magnifiedPages.useMagnifiedPages).mockReturnValue(new Map());
      vi.mocked(viewerController.useViewerController).mockReturnValue({
        displayedLayout: {
          isSpread: true,
          firstImage: { url: "blob:p1", width: 100, height: 100 },
          firstEntry: "p1.jpg",
          secondEntry: "p2.jpg",
          secondError: ErrorCode.entryNotFound,
          nextIndexIncrement: 2,
        },
        moveForward: vi.fn(),
        moveBack: vi.fn(),
        moveToFirst: vi.fn(),
        moveToLast: vi.fn(),
        isImageLoading: false,
      });

      const preloadedState = createBasePreloadedState();
      preloadedState.settings.reader.comic.enableSpread = true;
      preloadedState.reader.entries = ["p1.jpg", "p2.jpg"];
      preloadedState.reader.history = ["book.zip"];
      preloadedState.reader.historyIndex = 0;
      renderWithProviders(<ProvidedComicReader />, { preloadedState });

      expect(vi.mocked(magnifiedPages.useMagnifiedPages)).toHaveBeenCalledWith(
        "book.zip",
        [{ entry: "p1.jpg", box: half }],
        2,
        true,
      );
    });

    it("asks for the same pages when only the layout object changes", () => {
      const { rerender } = openOverASpread(new Map());
      const firstCall = vi.mocked(magnifiedPages.useMagnifiedPages).mock.calls[0];

      vi.mocked(viewerController.useViewerController).mockReturnValue({
        displayedLayout: {
          isSpread: true,
          firstImage: { url: "blob:p1", width: 100, height: 100 },
          firstEntry: "p1.jpg",
          secondImage: { url: "blob:p2", width: 100, height: 100 },
          secondEntry: "p2.jpg",
          nextIndexIncrement: 2,
        },
        moveForward: vi.fn(),
        moveBack: vi.fn(),
        moveToFirst: vi.fn(),
        moveToLast: vi.fn(),
        isImageLoading: false,
      });
      rerender(<ProvidedComicReader />);

      const secondCall = vi.mocked(magnifiedPages.useMagnifiedPages).mock.calls[1];
      expect(secondCall).toEqual(firstCall);
    });
  });

  it("should render a single page layout correctly", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.reader.comic.enableSpread = false;

    vi.mocked(viewerController.useViewerController).mockReturnValue({
      displayedLayout: {
        isSpread: false,
        firstImage: { url: "blob:p1", width: 100, height: 100 },
        nextIndexIncrement: 1,
      },
      moveForward: vi.fn(),
      moveBack: vi.fn(),
      moveToFirst: vi.fn(),
      moveToLast: vi.fn(),
      isImageLoading: false,
    });

    renderWithProviders(<ProvidedComicReader />, { preloadedState });

    const img = screen.getByAltText("Single Page");
    expect(img).toHaveAttribute("src", "blob:p1");
  });

  it("should render a spread layout in LTR correctly", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.reader.comic.readingDirection = "ltr";
    preloadedState.settings.reader.comic.enableSpread = true;

    vi.mocked(viewerController.useViewerController).mockReturnValue({
      displayedLayout: {
        isSpread: true,
        firstImage: { url: "blob:p1", width: 100, height: 100 }, // In LTR, first is left
        secondImage: { url: "blob:p2", width: 100, height: 100 }, // second is right
        nextIndexIncrement: 2,
      },
      moveForward: vi.fn(),
      moveBack: vi.fn(),
      moveToFirst: vi.fn(),
      moveToLast: vi.fn(),
      isImageLoading: false,
    });

    renderWithProviders(<ProvidedComicReader />, { preloadedState });

    const leftImg = screen.getByAltText("Left Page");
    const rightImg = screen.getByAltText("Right Page");

    expect(leftImg).toHaveAttribute("src", "blob:p1");
    expect(rightImg).toHaveAttribute("src", "blob:p2");
  });

  it.each([
    [false, ["ページ"]],
    [true, ["左のページ", "右のページ"]],
  ])("names the page images in the app's language (spread: %s)", async (isSpread, names) => {
    vi.mocked(viewerController.useViewerController).mockReturnValue({
      displayedLayout: {
        isSpread,
        firstImage: { url: "blob:p1", width: 100, height: 100 },
        secondImage: isSpread ? { url: "blob:p2", width: 100, height: 100 } : undefined,
        nextIndexIncrement: isSpread ? 2 : 1,
      },
      moveForward: vi.fn(),
      moveBack: vi.fn(),
      moveToFirst: vi.fn(),
      moveToLast: vi.fn(),
      isImageLoading: false,
    });

    await testI18n.changeLanguage("ja-JP");
    try {
      const { unmount } = renderWithProviders(<ProvidedComicReader />);

      const images = screen.getAllByRole("img");
      expect(images.map((image) => image.getAttribute("alt"))).toEqual(names);
      unmount();
    } finally {
      await testI18n.changeLanguage("en-US");
    }
  });

  it("sizes spread slots from the live CSS custom property without flex shrinking", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.reader.comic.enableSpread = true;
    vi.mocked(viewerController.useViewerController).mockReturnValue({
      displayedLayout: {
        isSpread: true,
        firstImage: { url: "blob:p1", width: 100, height: 100 },
        secondImage: { url: "blob:p2", width: 100, height: 100 },
        nextIndexIncrement: 2,
      },
      moveForward: vi.fn(),
      moveBack: vi.fn(),
      moveToFirst: vi.fn(),
      moveToLast: vi.fn(),
      isImageLoading: false,
    });

    renderWithProviders(<ProvidedComicReader />, { preloadedState });

    expect(screen.getByAltText("Left Page")).toHaveStyle({
      width: "var(--reader-half-slot-width, 50%)",
      height: "var(--reader-slot-height, 100%)",
      flexShrink: "0",
    });
    expect(screen.getByAltText("Right Page")).toHaveStyle({
      width: "var(--reader-half-slot-width, 50%)",
      height: "var(--reader-slot-height, 100%)",
      flexShrink: "0",
    });
  });

  it("sizes a spread error slot alongside a loaded page with the same CSS variable and flex-shrink: 0", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.reader.comic.enableSpread = true;
    vi.mocked(viewerController.useViewerController).mockReturnValue({
      displayedLayout: {
        isSpread: true,
        firstImage: { url: "blob:p1", width: 100, height: 100 },
        secondError: ErrorCode.image,
        nextIndexIncrement: 2,
      },
      moveForward: vi.fn(),
      moveBack: vi.fn(),
      moveToFirst: vi.fn(),
      moveToLast: vi.fn(),
      isImageLoading: false,
    });

    renderWithProviders(<ProvidedComicReader />, { preloadedState });

    expect(screen.getByAltText("Right Page")).toHaveStyle({
      width: "var(--reader-half-slot-width, 50%)",
      height: "var(--reader-slot-height, 100%)",
      flexShrink: "0",
    });
    expect(screen.getByTestId("page-error-message")).toHaveStyle({
      width: "var(--reader-half-slot-width, 50%)",
      height: "var(--reader-slot-height, 100%)",
      flexShrink: "0",
    });
  });

  it("sizes a single page from the live whole-slot CSS variables with flex-shrink: 0", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.reader.comic.enableSpread = false;
    vi.mocked(viewerController.useViewerController).mockReturnValue({
      displayedLayout: {
        isSpread: false,
        firstImage: { url: "blob:p1", width: 100, height: 100 },
        nextIndexIncrement: 1,
      },
      moveForward: vi.fn(),
      moveBack: vi.fn(),
      moveToFirst: vi.fn(),
      moveToLast: vi.fn(),
      isImageLoading: false,
    });

    renderWithProviders(<ProvidedComicReader />, { preloadedState });

    expect(screen.getByAltText("Single Page")).toHaveStyle({
      width: "var(--reader-whole-slot-width, 100%)",
      height: "var(--reader-slot-height, 100%)",
      flexShrink: "0",
    });
  });

  it("publishes the live slot CSS variables on the reader container wrapping spread slots", () => {
    vi.stubGlobal("devicePixelRatio", 1.75);
    const rectSpy = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      width: 574.419677734375,
      height: 353.4285888671875,
      top: 40,
      left: 369,
      bottom: 393.4285888671875,
      right: 943.419677734375,
      x: 369,
      y: 40,
      toJSON: () => {},
    } as DOMRect);
    try {
      const preloadedState = createBasePreloadedState();
      preloadedState.settings.reader.comic.enableSpread = true;
      vi.mocked(viewerController.useViewerController).mockReturnValue({
        displayedLayout: {
          isSpread: true,
          firstImage: { url: "blob:p1", width: 100, height: 100 },
          secondImage: { url: "blob:p2", width: 100, height: 100 },
          nextIndexIncrement: 2,
        },
        moveForward: vi.fn(),
        moveBack: vi.fn(),
        moveToFirst: vi.fn(),
        moveToLast: vi.fn(),
        isImageLoading: false,
      });

      renderWithProviders(<ProvidedComicReader />, { preloadedState });

      const area = screen.getByTestId("comic-reader-area");
      const leftImg = screen.getByAltText("Left Page");
      const rightImg = screen.getByAltText("Right Page");

      // useDisplaySize(containerRef) writes whole-device-pixel CSS sizes (502x618 @ 1.75) onto
      // `comic-reader-area`, and the spread slots inherit them as descendants of that element.
      expect(area.style.getPropertyValue("--reader-half-slot-width")).toBe(`${502 / 1.75}px`);
      expect(area.style.getPropertyValue("--reader-slot-height")).toBe(`${618 / 1.75}px`);
      expect(area).toContainElement(leftImg);
      expect(area).toContainElement(rightImg);
      expect(leftImg).toHaveStyle({
        width: "var(--reader-half-slot-width, 50%)",
        height: "var(--reader-slot-height, 100%)",
        flexShrink: "0",
      });
      expect(rightImg).toHaveStyle({
        width: "var(--reader-half-slot-width, 50%)",
        height: "var(--reader-slot-height, 100%)",
        flexShrink: "0",
      });
    } finally {
      rectSpy.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it("should render a spread layout in RTL correctly", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.reader.comic.readingDirection = "rtl";
    preloadedState.settings.reader.comic.enableSpread = true;

    vi.mocked(viewerController.useViewerController).mockReturnValue({
      displayedLayout: {
        isSpread: true,
        firstImage: { url: "blob:p1", width: 100, height: 100 }, // In RTL, first is right
        secondImage: { url: "blob:p2", width: 100, height: 100 }, // second is left
        nextIndexIncrement: 2,
      },
      moveForward: vi.fn(),
      moveBack: vi.fn(),
      moveToFirst: vi.fn(),
      moveToLast: vi.fn(),
      isImageLoading: false,
    });

    renderWithProviders(<ProvidedComicReader />, { preloadedState });

    const leftImg = screen.getByAltText("Left Page");
    const rightImg = screen.getByAltText("Right Page");

    // RTL logic in ComicReader:
    // srcLeft = secondImage?.url || firstImage?.url = blob:p2
    // srcRight = firstImage?.url = blob:p1
    expect(leftImg).toHaveAttribute("src", "blob:p2");
    expect(rightImg).toHaveAttribute("src", "blob:p1");
  });

  it("should call handleClicked when clicked", async () => {
    const handleClicked = vi.fn();
    vi.mocked(pageNavigation.usePageNavigation).mockReturnValue({
      handleClicked,
      handleContextMenu: vi.fn(),
      handleWheeled: vi.fn(),
    });

    vi.mocked(viewerController.useViewerController).mockReturnValue({
      displayedLayout: {
        isSpread: false,
        firstImage: { url: "blob:p1", width: 100, height: 100 },
        nextIndexIncrement: 1,
      },
      moveForward: vi.fn(),
      moveBack: vi.fn(),
      moveToFirst: vi.fn(),
      moveToLast: vi.fn(),
      isImageLoading: false,
    });

    renderWithProviders(<ProvidedComicReader />);

    // Click on the container Box
    const container = screen.getByAltText("Single Page").parentElement;
    if (container) {
      await user.click(container);
    }

    expect(handleClicked).toHaveBeenCalled();
  });

  it("turns by the side of the page in a right-to-left comic", async () => {
    const actual = await vi.importActual<typeof pageNavigation>("../hooks/usePageNavigation");
    vi.mocked(pageNavigation.usePageNavigation).mockImplementation(actual.usePageNavigation);
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.reader.comic.readingDirection = "rtl";
    preloadedState.settings.shortcuts.reader = BY_SIDE_READER_SHORTCUTS;
    renderWithProviders(<ProvidedComicReader />, { preloadedState });
    const readerArea = screen.getByTestId("comic-reader-area");
    vi.spyOn(readerArea, "getBoundingClientRect").mockReturnValue({
      left: 0,
      width: 100,
    } as DOMRect);
    const { moveForward, moveBack } = vi.mocked(viewerController.useViewerController).mock
      .results[0].value;

    fireEvent.click(readerArea, { clientX: 20 });
    expect(moveForward).toHaveBeenCalledTimes(1);
    expect(moveBack).not.toHaveBeenCalled();

    fireEvent.click(readerArea, { clientX: 80 });
    expect(moveBack).toHaveBeenCalledTimes(1);
    expect(moveForward).toHaveBeenCalledTimes(1);
  });

  it("makes the reader area the loupe's container and feeds it the pointer", () => {
    vi.mocked(viewerController.useViewerController).mockReturnValue({
      displayedLayout: {
        isSpread: false,
        firstImage: { url: "blob:p1", width: 100, height: 100 },
        nextIndexIncrement: 1,
      },
      moveForward: vi.fn(),
      moveBack: vi.fn(),
      moveToFirst: vi.fn(),
      moveToLast: vi.fn(),
      isImageLoading: false,
    });

    renderWithProviders(<ProvidedComicReader />);

    const readerArea = screen.getByTestId("comic-reader-area");
    fireEvent.mouseMove(readerArea, { clientX: 5, clientY: 6 });
    fireEvent.mouseLeave(readerArea);

    const { containerRef, handleMouseMove, handleMouseLeave } = vi.mocked(loupe.useLoupe).mock
      .results[0].value;
    expect(containerRef.current).toBe(readerArea);
    expect(handleMouseMove).toHaveBeenCalledTimes(1);
    expect(handleMouseLeave).toHaveBeenCalledTimes(1);
  });

  // Verify the reason stands in the failed page's own place, not over the whole reader
  it("shows why the page could not be loaded in the page's place", () => {
    vi.mocked(viewerController.useViewerController).mockReturnValue({
      displayedLayout: { isSpread: false, firstError: ErrorCode.image, nextIndexIncrement: 1 },
      moveForward: vi.fn(),
      moveBack: vi.fn(),
      moveToFirst: vi.fn(),
      moveToLast: vi.fn(),
      isImageLoading: false,
    });

    renderWithProviders(<ProvidedComicReader />, { preloadedState: createBasePreloadedState() });

    expect(
      screen.getByText("Failed to load the page. The file is damaged or could not be read."),
    ).toBeInTheDocument();
    expect(screen.queryByAltText("Single Page")).not.toBeInTheDocument();
  });

  // The page that loaded keeps its half of the screen, so it is clear which page failed
  it("shows the loaded page beside the failed one", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.reader.comic.readingDirection = "ltr";
    preloadedState.settings.reader.comic.enableSpread = true;

    vi.mocked(viewerController.useViewerController).mockReturnValue({
      displayedLayout: {
        isSpread: true,
        firstImage: { url: "blob:p1", width: 100, height: 100 },
        secondError: ErrorCode.entryNotFound,
        nextIndexIncrement: 2,
      },
      moveForward: vi.fn(),
      moveBack: vi.fn(),
      moveToFirst: vi.fn(),
      moveToLast: vi.fn(),
      isImageLoading: false,
    });

    renderWithProviders(<ProvidedComicReader />, { preloadedState });

    expect(screen.getByAltText("Left Page")).toHaveAttribute("src", "blob:p1");
    expect(screen.queryByAltText("Right Page")).not.toBeInTheDocument();
    expect(screen.getByText("Failed to load the page. Page not found.")).toBeInTheDocument();
  });

  // Verify a spread that failed outright says so twice, once in each page's place
  it("shows a message in each half when both pages of a spread fail", () => {
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.reader.comic.readingDirection = "ltr";
    preloadedState.settings.reader.comic.enableSpread = true;

    vi.mocked(viewerController.useViewerController).mockReturnValue({
      displayedLayout: {
        isSpread: true,
        firstError: ErrorCode.image,
        secondError: ErrorCode.entryNotFound,
        nextIndexIncrement: 2,
      },
      moveForward: vi.fn(),
      moveBack: vi.fn(),
      moveToFirst: vi.fn(),
      moveToLast: vi.fn(),
      isImageLoading: false,
    });

    renderWithProviders(<ProvidedComicReader />, { preloadedState });

    expect(screen.getAllByTestId("page-error-message")).toHaveLength(2);
    expect(
      screen.getByText("Failed to load the page. The file is damaged or could not be read."),
    ).toBeInTheDocument();
    expect(screen.getByText("Failed to load the page. Page not found.")).toBeInTheDocument();
  });

  // Turning the page is the only way off a failed one, so it has to work with no image shown
  it("still turns the page while an error is on screen", async () => {
    const handleClicked = vi.fn();
    const handleWheeled = vi.fn();
    vi.mocked(pageNavigation.usePageNavigation).mockReturnValue({
      handleClicked,
      handleContextMenu: vi.fn(),
      handleWheeled,
    });
    vi.mocked(viewerController.useViewerController).mockReturnValue({
      displayedLayout: { isSpread: false, firstError: ErrorCode.image, nextIndexIncrement: 1 },
      moveForward: vi.fn(),
      moveBack: vi.fn(),
      moveToFirst: vi.fn(),
      moveToLast: vi.fn(),
      isImageLoading: false,
    });

    renderWithProviders(<ProvidedComicReader />, { preloadedState: createBasePreloadedState() });

    const readerArea = screen.getByTestId("comic-reader-area");
    fireEvent.wheel(readerArea, { deltaY: 100 });
    expect(handleWheeled).toHaveBeenCalled();

    await user.click(readerArea);
    expect(handleClicked).toHaveBeenCalled();
  });

  it("passes page-end requests to the viewer's boundaries", () => {
    const store = createTestStore(createBasePreloadedState());
    const dispatch = vi.spyOn(store, "dispatch");
    renderWithProviders(<ProvidedComicReader />, { store });
    const { onForwardBoundary, onBackwardBoundary } = vi.mocked(
      viewerController.useViewerController,
    ).mock.calls[0][0];

    onForwardBoundary?.();
    onBackwardBoundary?.();

    expect(dispatch).toHaveBeenCalledWith(
      adjacentBookRequested({ direction: "next", source: "pageEnd" }),
    );
    expect(dispatch).toHaveBeenCalledWith(
      adjacentBookRequested({ direction: "previous", source: "pageEnd" }),
    );
  });
});
