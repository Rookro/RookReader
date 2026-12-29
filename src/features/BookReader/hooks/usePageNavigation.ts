import type React from "react";
import { useCallback, useEffect, useRef } from "react";
import { type RightClickTracker, trackRightClicks } from "../../../input/rightClick";
import { useReaderInput } from "../input/ReaderInputContext";
import type { PointerPosition } from "../input/types";
import { toWheelSample, wheelGesture } from "../utils/wheelGesture";

/** How a page move may behave. */
export interface PageMoveOptions {
  /** How many pages (displayed units) to move. Defaults to 1. */
  steps?: number;
  /** Whether a move at the first or last page may go on to the adjacent book. Defaults to true. */
  crossBook?: boolean;
}

/** Moves pages; returns false when it stopped short of `steps` (boundary, hand-off, nothing loaded). */
export type PageMove = (options?: PageMoveOptions) => boolean;

const nativeEventOf = (e: React.MouseEvent | MouseEvent): MouseEvent =>
  "nativeEvent" in e ? e.nativeEvent : e;

/**
 * The reading area's receiver: hands its clicks, context menu and wheel to the reader input
 * dispatcher.
 *
 * @returns Handlers for click, context menu and wheel events. The click and context menu handlers
 *   take the click's position in the top document's client coordinates as `at`, which defaults to
 *   the event's own. The context menu handler hands on a right click only when `isRightClick`,
 *   which defaults to what the hook's tracker on `window` saw, and always prevents the menu.
 * @throws Error outside `ReaderInputProvider`.
 */
export const usePageNavigation = () => {
  const { dispatchInput } = useReaderInput();
  const windowRightClicks = useRef<RightClickTracker | null>(null);

  useEffect(() => {
    const tracker = trackRightClicks(window);
    windowRightClicks.current = tracker;
    return tracker.detach;
  }, []);

  const handleClicked = useCallback(
    (e: React.MouseEvent | MouseEvent, at?: PointerPosition) => {
      dispatchInput({
        kind: "click",
        button: "left",
        event: nativeEventOf(e),
        at: at ?? { clientX: e.clientX, clientY: e.clientY },
      });
    },
    [dispatchInput],
  );

  const handleContextMenu = useCallback(
    (
      e: React.MouseEvent | MouseEvent,
      at?: PointerPosition,
      isRightClick = windowRightClicks.current?.isRightClick(nativeEventOf(e)) ?? false,
    ) => {
      // Before preventDefault(), which the dispatcher reads as already handled.
      if (isRightClick) {
        dispatchInput({
          kind: "click",
          button: "right",
          event: nativeEventOf(e),
          at: at ?? { clientX: e.clientX, clientY: e.clientY },
        });
      }
      e.preventDefault();
    },
    [dispatchInput],
  );

  const handleWheeled = useCallback(
    (e: React.WheelEvent | WheelEvent) => {
      wheelGesture.handle(toWheelSample(e), (direction, steps, crossBook) =>
        dispatchInput({ kind: "wheel", direction, steps, crossBook }),
      );
    },
    [dispatchInput],
  );

  return { handleClicked, handleContextMenu, handleWheeled };
};
