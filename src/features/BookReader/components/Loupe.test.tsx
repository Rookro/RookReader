import { Box } from "@mui/material";
import { act, fireEvent, screen } from "@testing-library/react";
import { useMemo, useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBasePreloadedState, renderWithProviders } from "../../../test/utils";
import { useLoupe } from "../hooks/useLoupe";
import type { PointerPosition } from "../input/types";
import { loadBook, loupeToggled } from "../slice";
import { installLensStubs, type LensStubs } from "../test/lensStubs";
import type { PageSlot, SlotRole } from "../utils/pageSlots";
import Loupe, { type LensPage } from "./Loupe";

const SINGLE_SLOT: PageSlot = {
  role: "single",
  left: 0,
  width: 1,
  align: "center",
  url: "blob:page-1",
  entry: "p1.jpg",
};

const DEFAULT_SLOTS: readonly PageSlot[] = [SINGLE_SLOT];

const SPREAD_SLOTS: PageSlot[] = [
  { role: "left", left: 0, width: 0.5, align: "end", url: "blob:left", entry: "p1.jpg" },
  { role: "right", left: 0.5, width: 0.5, align: "start", url: "blob:right", entry: "p2.jpg" },
];

interface HarnessProps {
  slots?: readonly PageSlot[];
  magnified?: ReadonlyMap<string, HTMLImageElement>;
  zoom?: number;
  radius?: number;
  hasLayout?: boolean;
  onRender: () => void;
  onControls: (controls: { toggleLoupe: (at?: PointerPosition) => void }) => void;
}

const Harness = ({
  slots = DEFAULT_SLOTS,
  magnified,
  zoom = 2,
  radius = 100,
  hasLayout = true,
  onRender,
  onControls,
}: HarnessProps) => {
  onRender();
  const { isLoupeEnabled, containerRef, handleMouseMove, handleMouseLeave, toggleLoupe, lens } =
    useLoupe();
  onControls({ toggleLoupe });
  const imageRefs = useRef(new Map<SlotRole, HTMLImageElement>());

  const pages: LensPage[] = useMemo(
    () =>
      slots.map((slot) => ({
        slot,
        displayed: () => imageRefs.current.get(slot.role),
        magnified: slot.entry ? magnified?.get(slot.entry) : undefined,
      })),
    [slots, magnified],
  );

  const content = (
    <div>
      {slots.map((slot) => (
        <img
          key={slot.role}
          alt={`page-${slot.role}`}
          src={slot.url}
          onLoad={lens.drawNow}
          ref={(el) => {
            if (el) imageRefs.current.set(slot.role, el);
            else imageRefs.current.delete(slot.role);
          }}
        />
      ))}
    </div>
  );

  return (
    <Box
      ref={containerRef}
      data-testid="reader"
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
    >
      {hasLayout && (
        <Loupe
          isLoupeEnabled={isLoupeEnabled}
          lens={lens}
          pages={pages}
          zoom={zoom}
          radius={radius}
        >
          {content}
        </Loupe>
      )}
    </Box>
  );
};

const cssRuleCount = () =>
  [...document.querySelectorAll("style")].reduce(
    (sum, style) => sum + (style.sheet?.cssRules.length ?? 0),
    0,
  );

describe("Loupe", () => {
  let stubs: LensStubs;

  beforeEach(() => {
    stubs = installLensStubs();
  });

  afterEach(() => {
    stubs.restore();
  });

  const mountHarness = (initial: Partial<Omit<HarnessProps, "onRender" | "onControls">> = {}) => {
    let renders = 0;
    let controls: { toggleLoupe: (at?: PointerPosition) => void } = {
      toggleLoupe: () => {},
    };
    const renderProps = (
      overrides: Partial<Omit<HarnessProps, "onRender" | "onControls">> = {},
    ) => (
      <Harness
        {...initial}
        {...overrides}
        onRender={() => {
          renders += 1;
        }}
        onControls={(c) => {
          controls = c;
        }}
      />
    );
    const preloadedState = createBasePreloadedState();
    preloadedState.reader.entries = ["p1.jpg", "p2.jpg"];
    const { store, ...view } = renderWithProviders(renderProps(), { preloadedState });
    const reader = screen.getByTestId("reader");
    const { rect, spy: rectSpy } = stubs.mockReaderRect(reader);
    return {
      view,
      store,
      reader,
      rect,
      rectSpy,
      getRenders: () => renders,
      toggleLoupe: (at?: PointerPosition) => {
        act(() => {
          controls.toggleLoupe(at);
        });
      },
      rerenderWith: (overrides: Partial<Omit<HarnessProps, "onRender" | "onControls">>) => {
        view.rerender(renderProps(overrides));
      },
    };
  };

  const getCanvasAndLens = (container: HTMLElement) => {
    const canvas = container.querySelector("canvas");
    expect(canvas).not.toBeNull();
    const lens = canvas?.parentElement as HTMLElement;
    expect(lens).not.toBeNull();
    return { canvas: canvas as HTMLCanvasElement, lens };
  };

  it("moves without rendering, measuring or adding CSS", () => {
    const { reader, rectSpy, getRenders, toggleLoupe } = mountHarness({ radius: 100 });
    toggleLoupe({ clientX: 600, clientY: 450 });
    stubs.flushFrame();

    const rendersBefore = getRenders();
    const rectCallsBefore = rectSpy.mock.calls.length;
    const cssRulesBefore = cssRuleCount();

    // Unique coordinates unused by any other test so Emotion's persistent cache would grow
    // if lens movement were routed through `sx`.
    for (let i = 0; i < 20; i++) {
      fireEvent.mouseMove(reader, { clientX: 113 + i * 17, clientY: 71 + i * 19 });
    }
    act(() => {
      stubs.flushFrame();
    });

    expect(getRenders()).toBe(rendersBefore);
    expect(rectSpy.mock.calls.length).toBe(rectCallsBefore);
    expect(cssRuleCount()).toBe(cssRulesBefore);
  });

  it("draws once per frame", () => {
    const { view, reader, toggleLoupe } = mountHarness({ radius: 100 });
    toggleLoupe({ clientX: 600, clientY: 450 });
    stubs.ctx.drawImage.mockClear();

    fireEvent.mouseMove(reader, { clientX: 300, clientY: 250 });
    fireEvent.mouseMove(reader, { clientX: 400, clientY: 350 });
    fireEvent.mouseMove(reader, { clientX: 520, clientY: 410 });
    expect(stubs.ctx.drawImage).not.toHaveBeenCalled();

    stubs.flushFrame();

    expect(stubs.ctx.drawImage).toHaveBeenCalledTimes(1);
    const { lens } = getCanvasAndLens(view.container);
    // Reader is at (100, 50), so client (520, 410) is reader (420, 360), minus radius 100.
    expect(lens.style.transform).toBe("translate3d(320px, 260px, 0px)");
  });

  it("keeps the pages' images mounted", () => {
    const { toggleLoupe } = mountHarness();
    const initialImg = screen.getByAltText("page-single");

    toggleLoupe({ clientX: 600, clientY: 450 });
    expect(screen.getByAltText("page-single")).toBe(initialImg);

    toggleLoupe();
    expect(screen.getByAltText("page-single")).toBe(initialImg);

    toggleLoupe({ clientX: 600, clientY: 450 });
    expect(screen.getByAltText("page-single")).toBe(initialImg);
  });

  it("opens under the mouse button before any move", () => {
    const { view, toggleLoupe } = mountHarness({ radius: 100 });

    toggleLoupe({ clientX: 600, clientY: 450 });

    const { lens } = getCanvasAndLens(view.container);
    expect(lens.style.transform).toBe("translate3d(400px, 300px, 0px)");
    expect(stubs.ctx.drawImage).toHaveBeenCalledTimes(1);
  });

  it("shows no lens from the toolbar until the pointer comes in, nor after it left", () => {
    const { view, store, reader } = mountHarness({ radius: 100 });

    act(() => {
      store.dispatch(loupeToggled());
    });
    const { lens } = getCanvasAndLens(view.container);
    expect(lens).not.toBeVisible();
    expect(stubs.ctx.drawImage).not.toHaveBeenCalled();

    fireEvent.mouseMove(reader, { clientX: 420, clientY: 310 });
    stubs.flushFrame();
    expect(lens).toBeVisible();
    // Reader is at (100, 50), so client (420, 310) is reader (320, 260), minus radius 100.
    expect(lens.style.transform).toBe("translate3d(220px, 160px, 0px)");

    fireEvent.mouseLeave(reader);
    expect(lens).not.toBeVisible();
  });

  it("shows no lens before the reader was measured", () => {
    const { view, store, rect } = mountHarness();
    rect.width = 0;
    rect.height = 0;

    act(() => {
      store.dispatch(loupeToggled());
    });

    expect(getCanvasAndLens(view.container).lens).not.toBeVisible();
  });

  it("opens from the keyboard at the last position", () => {
    const { view, reader, toggleLoupe } = mountHarness({ radius: 100 });
    toggleLoupe({ clientX: 600, clientY: 450 });
    fireEvent.mouseMove(reader, { clientX: 700, clientY: 500 });
    stubs.flushFrame();
    toggleLoupe();
    stubs.ctx.drawImage.mockClear();

    toggleLoupe();

    const { lens } = getCanvasAndLens(view.container);
    expect(lens.style.transform).toBe("translate3d(500px, 350px, 0px)");
    expect(stubs.ctx.drawImage).toHaveBeenCalledTimes(1);
  });

  it("opens from the keyboard at the centre before any move, then follows the mouse", () => {
    const { view, reader, toggleLoupe } = mountHarness({ radius: 100 });

    toggleLoupe();

    // Reader is 1000x800, so centre is (500, 400), minus radius 100 -> (400, 300).
    const { lens } = getCanvasAndLens(view.container);
    expect(lens.style.transform).toBe("translate3d(400px, 300px, 0px)");
    expect(stubs.ctx.drawImage).toHaveBeenCalledTimes(1);

    stubs.ctx.drawImage.mockClear();
    fireEvent.mouseMove(reader, { clientX: 420, clientY: 310 });
    stubs.flushFrame();

    // Reader is at (100, 50), so client (420, 310) is reader (320, 260), minus radius 100.
    expect(lens.style.transform).toBe("translate3d(220px, 160px, 0px)");
    expect(stubs.ctx.drawImage).toHaveBeenCalledTimes(1);
  });

  it("opens from the keyboard at the last off-state mouse move", () => {
    const { view, reader, toggleLoupe } = mountHarness({ radius: 100 });
    fireEvent.mouseMove(reader, { clientX: 460, clientY: 390 });
    expect(stubs.ctx.drawImage).not.toHaveBeenCalled();

    toggleLoupe();

    // Reader is at (100, 50), so client (460, 390) is reader (360, 340), minus radius 100.
    const { lens } = getCanvasAndLens(view.container);
    expect(lens.style.transform).toBe("translate3d(260px, 240px, 0px)");
    expect(stubs.ctx.drawImage).toHaveBeenCalledTimes(1);
  });

  it("draws safely when a resize leaves the last pointer position outside the reader", () => {
    const { view, reader, rect, toggleLoupe } = mountHarness({ radius: 100 });
    fireEvent.mouseMove(reader, { clientX: 950, clientY: 750 });

    // Shrink and shift the reader while the loupe is off so the saved client position
    // converts to (750, 650), outside the new 400x300 area.
    rect.left = 200;
    rect.top = 100;
    rect.width = 400;
    rect.height = 300;
    toggleLoupe();

    const { lens, canvas } = getCanvasAndLens(view.container);
    expect(lens.style.transform).toBe("translate3d(650px, 550px, 0px)");
    expect(canvas.style.width).toBe("200px");
    expect(canvas.style.height).toBe("200px");
    expect(stubs.ctx.drawImage).not.toHaveBeenCalled();
  });

  it("cancels a pending frame on close, on a book change and on unmount", () => {
    // 1. Close
    const first = mountHarness();
    first.toggleLoupe({ clientX: 600, clientY: 450 });
    stubs.ctx.drawImage.mockClear();
    stubs.cancelRafSpy.mockClear();
    fireEvent.mouseMove(first.reader, { clientX: 620, clientY: 460 });
    const closeId = stubs.pendingFrameIds()[0];
    first.toggleLoupe();
    expect(stubs.cancelRafSpy).toHaveBeenCalledWith(closeId);
    stubs.flushFrame();
    expect(stubs.ctx.drawImage).not.toHaveBeenCalled();
    first.view.unmount();

    // 2. Book change
    const second = mountHarness();
    second.toggleLoupe({ clientX: 600, clientY: 450 });
    stubs.ctx.drawImage.mockClear();
    stubs.cancelRafSpy.mockClear();
    fireEvent.mouseMove(second.reader, { clientX: 620, clientY: 460 });
    const bookId = stubs.pendingFrameIds()[0];
    act(() => {
      second.store.dispatch(loadBook.pending("requestId", "/books/b.zip"));
    });
    expect(stubs.cancelRafSpy).toHaveBeenCalledWith(bookId);
    stubs.flushFrame();
    expect(stubs.ctx.drawImage).not.toHaveBeenCalled();
    second.view.unmount();

    // 3. Unmount
    const third = mountHarness();
    third.toggleLoupe({ clientX: 600, clientY: 450 });
    stubs.ctx.drawImage.mockClear();
    stubs.cancelRafSpy.mockClear();
    fireEvent.mouseMove(third.reader, { clientX: 620, clientY: 460 });
    const unmountId = stubs.pendingFrameIds()[0];
    third.view.unmount();
    expect(stubs.cancelRafSpy).toHaveBeenCalledWith(unmountId);
    stubs.flushFrame();
    expect(stubs.ctx.drawImage).not.toHaveBeenCalled();
  });

  it("redraws when the reader resizes and ignores a 0x0 report", () => {
    const { view, rect, toggleLoupe } = mountHarness({ radius: 500 });
    toggleLoupe({ clientX: 600, clientY: 450 });
    stubs.ctx.drawImage.mockClear();

    rect.width = 800;
    rect.height = 600;
    stubs.triggerResize();

    const { canvas } = getCanvasAndLens(view.container);
    expect(stubs.ctx.drawImage).toHaveBeenCalledTimes(1);
    expect(canvas.style.width).toBe("800px");
    expect(canvas.style.height).toBe("600px");

    stubs.ctx.drawImage.mockClear();
    rect.width = 0;
    rect.height = 0;
    stubs.triggerResize();

    expect(stubs.ctx.drawImage).not.toHaveBeenCalled();
    expect(canvas.style.width).toBe("800px");
    expect(canvas.style.height).toBe("600px");
  });

  it("redraws when the zoom, the radius or the pages change, and when a magnified page is ready", () => {
    const { toggleLoupe, rerenderWith } = mountHarness({ zoom: 2, radius: 100 });
    toggleLoupe({ clientX: 600, clientY: 450 });

    stubs.ctx.drawImage.mockClear();
    rerenderWith({ zoom: 4 });
    expect(stubs.ctx.drawImage).toHaveBeenCalledTimes(1);

    stubs.ctx.drawImage.mockClear();
    rerenderWith({ zoom: 4, radius: 150 });
    expect(stubs.ctx.drawImage).toHaveBeenCalledTimes(1);

    stubs.ctx.drawImage.mockClear();
    rerenderWith({
      zoom: 4,
      radius: 150,
      slots: [{ ...SINGLE_SLOT, url: "blob:page-2", entry: "p2.jpg" }],
    });
    expect(stubs.ctx.drawImage).toHaveBeenCalledTimes(1);

    stubs.ctx.drawImage.mockClear();
    const magnified = document.createElement("img");
    rerenderWith({
      zoom: 4,
      radius: 150,
      slots: [{ ...SINGLE_SLOT, url: "blob:page-2", entry: "p2.jpg" }],
      magnified: new Map([["p2.jpg", magnified]]),
    });
    expect(stubs.ctx.drawImage).toHaveBeenCalledTimes(1);
  });

  it("draws the displayed page until the magnified one is ready", () => {
    const { toggleLoupe, rerenderWith } = mountHarness();
    const displayed = screen.getByAltText("page-single");
    toggleLoupe({ clientX: 600, clientY: 450 });

    expect(stubs.ctx.drawImage).toHaveBeenCalledTimes(1);
    expect(stubs.ctx.drawImage.mock.calls[0][0]).toBe(displayed);

    stubs.ctx.drawImage.mockClear();
    const magnified = document.createElement("img");
    rerenderWith({ magnified: new Map([["p1.jpg", magnified]]) });

    expect(stubs.ctx.drawImage).toHaveBeenCalledTimes(1);
    expect(stubs.ctx.drawImage.mock.calls[0][0]).toBe(magnified);
  });

  it("sizes the backing store by the device pixel ratio with smoothing high", () => {
    const { view, toggleLoupe } = mountHarness({ radius: 100 });
    toggleLoupe({ clientX: 600, clientY: 450 });

    const { canvas } = getCanvasAndLens(view.container);
    expect(canvas.width).toBe(400);
    expect(canvas.height).toBe(400);
    expect(stubs.ctx.setTransform).toHaveBeenCalledWith(2, 0, 0, 2, 0, 0);
    expect(stubs.ctx.imageSmoothingEnabled).toBe(true);
    expect(stubs.ctx.imageSmoothingQuality).toBe("high");
  });

  it("keeps the canvas within the reader at the largest radius", () => {
    const { view, toggleLoupe } = mountHarness({ radius: 5000 });
    toggleLoupe({ clientX: 600, clientY: 450 });

    const { canvas } = getCanvasAndLens(view.container);
    expect(canvas.style.width).toBe("1000px");
    expect(canvas.style.height).toBe("800px");
    expect(canvas.width).toBe(2000);
    expect(canvas.height).toBe(1600);
  });

  it("draws the right page's image when only the right page is under the lens", () => {
    const { toggleLoupe } = mountHarness({ slots: SPREAD_SLOTS, zoom: 2, radius: 100 });
    const rightImg = screen.getByAltText("page-right");

    // Reader is 1000x800 at (100, 50). Each 400x800 page occupies 400px next to the centre
    // seam: left is [100, 500], right is [500, 900]. At cursor (750, 400) with radius 100
    // and zoom 2, the lens spans [700, 800] — only the right page.
    toggleLoupe({ clientX: 850, clientY: 450 });

    expect(stubs.ctx.drawImage).toHaveBeenCalledTimes(1);
    expect(stubs.ctx.drawImage.mock.calls[0][0]).toBe(rightImg);
  });

  it("draws once a layout arrives with the loupe already on", () => {
    const { view, reader, toggleLoupe, rerenderWith } = mountHarness({
      hasLayout: false,
      radius: 100,
    });

    toggleLoupe({ clientX: 600, clientY: 450 });
    fireEvent.mouseMove(reader, { clientX: 700, clientY: 500 });
    stubs.flushFrame();
    expect(stubs.ctx.drawImage).not.toHaveBeenCalled();

    rerenderWith({ hasLayout: true });

    const { lens } = getCanvasAndLens(view.container);
    expect(lens.style.transform).toBe("translate3d(500px, 350px, 0px)");
    expect(stubs.ctx.drawImage).toHaveBeenCalledTimes(1);
  });

  it("draws the displayed page when the image finishes loading after the layout commit", () => {
    const { toggleLoupe } = mountHarness();
    const img = screen.getByAltText("page-single") as HTMLImageElement;
    Object.defineProperty(img, "complete", { configurable: true, value: false });
    Object.defineProperty(img, "naturalWidth", { configurable: true, value: 0 });

    toggleLoupe({ clientX: 600, clientY: 450 });
    expect(stubs.ctx.drawImage).not.toHaveBeenCalled();

    Object.defineProperty(img, "complete", { configurable: true, value: true });
    Object.defineProperty(img, "naturalWidth", { configurable: true, value: 400 });
    fireEvent.load(img);

    expect(stubs.ctx.drawImage).toHaveBeenCalledTimes(1);
    expect(stubs.ctx.drawImage.mock.calls[0][0]).toBe(img);
  });

  it("passes live DPR to lensDraws so spread pages meet at the whole-device-pixel spine", () => {
    vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(500);
    vi.spyOn(HTMLImageElement.prototype, "naturalHeight", "get").mockReturnValue(500);
    window.devicePixelRatio = 1.25;

    const { rect, toggleLoupe } = mountHarness({ slots: SPREAD_SLOTS, zoom: 1, radius: 100 });
    rect.left = 0;
    rect.top = 0;
    rect.width = 801.8;
    rect.height = 800;

    // 801.8 CSS px @ 1.25 DPR -> 501 dev px = 400.8 CSS px per half
    // (distinct from ratio 1 -> 400, ratio 2 -> 400.5, and 50% -> 400.9).
    toggleLoupe({ clientX: 400.8, clientY: 400 });

    expect(stubs.ctx.drawImage).toHaveBeenCalledTimes(2);
    const [, , , , , leftDx, , leftDw] = stubs.ctx.drawImage.mock.calls[0];
    const [, , , , , rightDx] = stubs.ctx.drawImage.mock.calls[1];
    expect(leftDx + leftDw).toBeCloseTo(100, 6);
    expect(rightDx).toBeCloseTo(100, 6);
  });

  it("updates the canvas backing store resolution when DPR changes without a resize", () => {
    let mediaListeners: Array<{ query: string; listener: () => void }> = [];
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: true,
      media: query,
      addEventListener: (_event: string, listener: () => void) => {
        mediaListeners.push({ query, listener });
      },
      removeEventListener: (_event: string, listener: () => void) => {
        mediaListeners = mediaListeners.filter(
          (entry) => !(entry.query === query && entry.listener === listener),
        );
      },
    }));
    try {
      const { view, toggleLoupe } = mountHarness({ radius: 5000 });
      toggleLoupe({ clientX: 600, clientY: 450 });

      const { canvas } = getCanvasAndLens(view.container);
      // Initial reader is 1000x800 at DPR 2 -> backing store 2000x1600.
      expect(canvas.width).toBe(2000);
      expect(canvas.height).toBe(1600);

      window.devicePixelRatio = 1.25;
      act(() => {
        mediaListeners[0]?.listener();
      });

      expect(canvas.width).toBe(1250);
      expect(canvas.height).toBe(1000);
      expect(stubs.ctx.setTransform).toHaveBeenLastCalledWith(1.25, 0, 0, 1.25, 0, 0);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
