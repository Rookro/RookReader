import type React from "react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useViewShown } from "../../hooks/useViewShown";
import { isModalOpen } from "../../input/guards";
import { useAppDispatch, useAppSelector } from "../../store/store";
import { isTypingTarget } from "../../utils/typingTarget";
import { overlayPanelSet } from "../MainView/slice";
import { selectBarsHidden } from "../SidePane/selectors";
import type { PointerPosition } from "./input/types";
import { createEdgeBars, type Edge, NO_EDGES, type ShownEdges } from "./utils/edgeBars";

/** Tells the bars about pointer events that do not reach the window. */
export interface EdgeBarsReport {
  /**
   * The pointer moved or was released; ignored while a button is held.
   *
   * @param event - The pointer event.
   * @param at - Its position in the window, when that is not the event's own.
   */
  reportPointer: (event: PointerEvent, at?: PointerPosition) => void;
  /** A mouse button was pressed; takes the same as `reportPointer`. */
  reportPress: (event: PointerEvent, at?: PointerPosition) => void;
}

interface EdgeBarsState {
  shown: ShownEdges;
  /** How much of the window's height the shown horizontal bars take, in px. */
  insets: { top: number; bottom: number };
  /** Hands over a bar's element, to measure it and to see the focus in it. */
  setElement: (edge: Edge, element: HTMLElement | null) => void;
}

// Two contexts: a bar that comes or goes must not render the reader that reports to it.
const EdgeBarsReportContext = createContext<EdgeBarsReport>({
  reportPointer: () => {},
  reportPress: () => {},
});
const EdgeBarsStateContext = createContext<EdgeBarsState>({
  shown: NO_EDGES,
  insets: { top: 0, bottom: 0 },
  setElement: () => {},
});

const NO_INSETS = { top: 0, bottom: 0 };

/**
 * Brings the reader's bars back at the edges of the window while full screen hides them, from the
 * pointer and the focus.
 */
export function EdgeBarsProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const dispatch = useAppDispatch();
  const isReaderShown = useViewShown();
  const isActive = useAppSelector(selectBarsHidden) && isReaderShown;
  const [state, setState] = useState({ shown: NO_EDGES, insets: NO_INSETS });
  const elements = useRef(new Map<Edge, HTMLElement>());

  const [bars] = useState(() => {
    const sizeOf = (edge: Edge) => {
      const element = elements.current.get(edge);
      return (edge === "left" ? element?.offsetWidth : element?.offsetHeight) ?? 0;
    };
    return createEdgeBars({
      sizeOf,
      onChange: (shown) =>
        setState({
          shown,
          insets: {
            top: shown.top ? sizeOf("top") : 0,
            bottom: shown.bottom ? sizeOf("bottom") : 0,
          },
        }),
    });
  });

  const isActiveRef = useRef(false);
  /** The element that the keyboard, or a click into a text field, gave the focus. */
  const inUseRef = useRef<Element | null>(null);
  // Asked rather than told by a blur: an element that is removed or disabled may send none.
  const syncHolds = useCallback(() => {
    const element = inUseRef.current;
    const isInUse = element === document.activeElement && !element?.matches(":disabled");
    if (!isInUse) {
      inUseRef.current = null;
    }
    for (const [edge, bar] of elements.current) {
      bars.hold(edge, isInUse && bar.contains(element));
    }
  }, [bars]);

  const report = useMemo<EdgeBarsReport>(() => {
    // Nothing moves behind a dialog or a menu.
    const isListening = () => isActiveRef.current && !isModalOpen(document);
    const move = (at: PointerPosition) =>
      bars.move(
        { x: at.clientX, y: at.clientY },
        { width: window.innerWidth, height: window.innerHeight },
      );
    return {
      reportPointer: (event, at = event) => {
        // A held button drags the slider or selects text, wherever the pointer goes.
        if (event.buttons === 0 && isListening()) {
          syncHolds();
          move(at);
        }
      },
      reportPress: (event, at = event) => {
        if (isListening()) {
          // The pointer may not have moved since full screen began.
          move(at);
          bars.press();
        }
      },
    };
  }, [bars, syncHolds]);

  useEffect(() => {
    if (!isActive) {
      return;
    }
    isActiveRef.current = true;
    // The focus would stay in a bar that is off the screen, and hold it once it is shown.
    const focused = document.activeElement;
    if (
      focused instanceof HTMLElement &&
      [...elements.current.values()].some((element) => element.contains(focused))
    ) {
      focused.blur();
    }
    const onPointer = (event: PointerEvent) => report.reportPointer(event);
    const onPress = (event: PointerEvent) => report.reportPress(event);
    const onFocusIn = ({ target }: FocusEvent) => {
      // Not a button or the slider pressed with the mouse, which can keep the focus.
      const isInUse =
        target instanceof Element && (isTypingTarget(target) || target.matches(":focus-visible"));
      inUseRef.current = isInUse ? target : null;
      syncHolds();
    };
    // After the focus has moved on.
    const onFocusOut = () => queueMicrotask(syncHolds);
    const onLeave = () => bars.move(null, { width: 0, height: 0 });
    const root = document.documentElement;
    window.addEventListener("pointermove", onPointer, true);
    window.addEventListener("pointerup", onPointer, true);
    window.addEventListener("pointerdown", onPress, true);
    root.addEventListener("mouseleave", onLeave);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    window.addEventListener("keyup", syncHolds, true);
    return () => {
      isActiveRef.current = false;
      window.removeEventListener("pointermove", onPointer, true);
      window.removeEventListener("pointerup", onPointer, true);
      window.removeEventListener("pointerdown", onPress, true);
      root.removeEventListener("mouseleave", onLeave);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
      window.removeEventListener("keyup", syncHolds, true);
      inUseRef.current = null;
      bars.reset();
      dispatch(overlayPanelSet(false));
    };
  }, [isActive, bars, report, syncHolds, dispatch]);

  const setElement = useCallback((edge: Edge, element: HTMLElement | null) => {
    if (element) {
      elements.current.set(edge, element);
    } else {
      elements.current.delete(edge);
    }
  }, []);
  const value = useMemo(() => ({ ...state, setElement }), [state, setElement]);

  return (
    <EdgeBarsReportContext value={report}>
      <EdgeBarsStateContext value={value}>{children}</EdgeBarsStateContext>
    </EdgeBarsReportContext>
  );
}

/**
 * Gives a reader whose pointer events do not reach the window (the EPUB iframe) a way to report
 * them.
 *
 * @returns Functions that stay the same; they do nothing outside {@link EdgeBarsProvider}.
 */
export const useEdgeBarsReport = (): EdgeBarsReport => useContext(EdgeBarsReportContext);

/** What a bar needs to place itself. */
export interface EdgeBarPlacement {
  /** Whether the bar is on the screen. */
  isShown: boolean;
  /** How much of the window's height the shown horizontal bars take, in px. */
  insets: { top: number; bottom: number };
  /** For the bar's element. */
  ref: (element: HTMLElement | null) => void;
}

/**
 * Registers a bar at an edge.
 *
 * @param edge - The edge the bar comes back at.
 * @returns Its place.
 */
export const useEdgeBar = (edge: Edge): EdgeBarPlacement => {
  const { shown, insets, setElement } = useContext(EdgeBarsStateContext);
  const ref = useCallback(
    (element: HTMLElement | null) => setElement(edge, element),
    [setElement, edge],
  );
  return { isShown: shown[edge], insets, ref };
};
