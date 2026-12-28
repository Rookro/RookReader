import { type RefObject, useCallback, useEffect, useMemo, useRef } from "react";
import { useAppDispatch, useAppSelector, useAppStore } from "../../../store/store";
import type { PointerPosition } from "../input/types";
import { loupeToggled } from "../slice";
import type { Point, Size } from "../utils/lensDraws";
import { watchDevicePixelRatio } from "../utils/watchDevicePixelRatio";

/** What `Loupe` needs from `useLoupe` to place and draw the lens. */
export interface LensControl {
  /**
   * The cursor in the reader, in CSS px; null while it is outside, which hides the lens. Read
   * when drawing; never state.
   */
  positionRef: RefObject<Point | null>;
  /**
   * The reader's size in CSS px, fractional; 0x0 until measured. A ref, so a resize
   * draws with the new size at once.
   */
  readerSizeRef: RefObject<Size>;
  /** Set by `Loupe` while the lens is mounted: places the lens and draws the canvas. */
  drawRef: RefObject<(() => void) | null>;
  /** Cancels a pending frame and draws now. */
  drawNow: () => void;
}

/**
 * The comic reader's loupe: whether it is on, its container, and the imperative control
 * the lens draws from without triggering React re-renders on pointer moves. The toolbar
 * switches the same loupe, through the store.
 *
 * @returns The loupe's state, container ref, handlers, and lens control.
 */
export function useLoupe(): {
  isLoupeEnabled: boolean;
  containerRef: RefObject<HTMLDivElement | null>;
  handleMouseMove: (e: React.MouseEvent) => void;
  handleMouseLeave: () => void;
  toggleLoupe: (at?: PointerPosition) => void;
  lens: LensControl;
} {
  const dispatch = useAppDispatch();
  // Asked by the handlers, so that they stay the same and see the state at once.
  const store = useAppStore();
  const isLoupeEnabled = useAppSelector((state) => state.reader.isLoupeEnabled);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const positionRef = useRef<Point | null>(null);
  const lastPointerRef = useRef<PointerPosition | null>(null);
  const rectRef = useRef({ left: 0, top: 0 });
  const readerSizeRef = useRef<Size>({ width: 0, height: 0 });
  const frameRef = useRef<number | null>(null);
  const drawRef = useRef<(() => void) | null>(null);

  const cancelPendingFrame = useCallback(() => {
    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }
  }, []);

  const measure = useCallback((): boolean => {
    const element = containerRef.current;
    if (!element) return false;
    const rect = element.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    rectRef.current = { left: rect.left, top: rect.top };
    const prev = readerSizeRef.current;
    if (prev.width === rect.width && prev.height === rect.height) {
      return false;
    }
    readerSizeRef.current = { width: rect.width, height: rect.height };
    return true;
  }, []);

  const drawNow = useCallback(() => {
    cancelPendingFrame();
    drawRef.current?.();
  }, [cancelPendingFrame]);

  // The loupe appears under the pointer: at a mouse button's press, or for a key at the last
  // move over the reader (the centre before any move). From the toolbar it waits for the pointer.
  const toggleLoupe = useCallback(
    (at?: PointerPosition) => {
      const { entries, isLoupeEnabled } = store.getState().reader;
      if (entries.length === 0) {
        return;
      }
      if (at) {
        lastPointerRef.current = at;
      }
      if (!isLoupeEnabled) {
        measure();
        const point = at ?? lastPointerRef.current;
        if (point) {
          positionRef.current = {
            x: point.clientX - rectRef.current.left,
            y: point.clientY - rectRef.current.top,
          };
        } else {
          positionRef.current = {
            x: readerSizeRef.current.width / 2,
            y: readerSizeRef.current.height / 2,
          };
        }
      }
      dispatch(loupeToggled());
    },
    [measure, store, dispatch],
  );

  const handleMouseMove = useCallback(
    (e: React.MouseEvent) => {
      lastPointerRef.current = { clientX: e.clientX, clientY: e.clientY };
      if (!store.getState().reader.isLoupeEnabled) return;
      positionRef.current = {
        x: e.clientX - rectRef.current.left,
        y: e.clientY - rectRef.current.top,
      };
      if (!drawRef.current || frameRef.current !== null) return;
      frameRef.current = requestAnimationFrame(() => {
        frameRef.current = null;
        drawRef.current?.();
      });
    },
    [store],
  );

  // On the way to the toolbar's button the lens would stay behind, cut off at the edge.
  const handleMouseLeave = useCallback(() => {
    positionRef.current = null;
    drawNow();
  }, [drawNow]);

  useEffect(() => {
    if (!isLoupeEnabled) {
      cancelPendingFrame();
      positionRef.current = null;
      return;
    }
    const element = containerRef.current;
    if (!element) return;
    // The toolbar's button does not measure.
    measure();
    const observer = new ResizeObserver(() => {
      if (measure()) {
        drawNow();
      }
    });
    observer.observe(element);
    // Moving across displays with different DPI can leave CSS size unchanged (no ResizeObserver
    // callback) while changing window position, canvas backing scale, and spread slot rounding.
    const stopWatchingDpr = watchDevicePixelRatio(() => {
      measure();
      drawNow();
    });
    return () => {
      observer.disconnect();
      stopWatchingDpr();
    };
  }, [isLoupeEnabled, measure, drawNow, cancelPendingFrame]);

  useEffect(() => cancelPendingFrame, [cancelPendingFrame]);

  const lens = useMemo<LensControl>(
    () => ({ positionRef, readerSizeRef, drawRef, drawNow }),
    [drawNow],
  );

  return {
    isLoupeEnabled,
    containerRef,
    handleMouseMove,
    handleMouseLeave,
    toggleLoupe,
    lens,
  };
}
