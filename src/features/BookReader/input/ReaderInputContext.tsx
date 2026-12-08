import type React from "react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";
import { useAppSelector } from "../../../store/store";
import { selectReaderBindings, selectSidePaneBindings } from "../../Shortcuts/selectors";
import { useSidePaneFocus } from "../../SidePane/SidePaneFocusContext";
import { useReadingDirection } from "../hooks/useReadingDirection";
import { mouseButtonName } from "./combo";
import { createMouseReleaseGuard, type DispatchContext, dispatchReaderInput } from "./dispatch";
import { isButtonTarget } from "./guards";
import type { ReaderActions, ReaderInputApi } from "./types";
import { useCommonReaderActions } from "./useCommonReaderActions";

interface Registration {
  actions: React.RefObject<ReaderActions>;
  area: React.RefObject<HTMLElement | null>;
}

interface ReaderInputContextValue extends ReaderInputApi {
  /** Registers the active reader; returns its unregistration. */
  register: (registration: Registration) => () => void;
}

const ReaderInputContext = createContext<ReaderInputContextValue | null>(null);

/** Props for {@link ReaderInputProvider}. */
export interface ReaderInputProviderProps {
  /** The reader view, including the readers that register with the provider. */
  children: React.ReactNode;
}

const isFocusVisibleElement = (target: EventTarget | null): target is HTMLElement =>
  target instanceof HTMLElement && target.matches(":focus-visible");

// The File Navigator's commands are not wired to the panel yet.
const hasPanelCommand = () => false;
const runPanelCommand = () => {};

/**
 * Receives the reader's keys and mouse buttons on `window` while the reader view is active,
 * and dispatches every input to the registered reader or the view's common actions.
 */
export function ReaderInputProvider({ children }: ReaderInputProviderProps): React.JSX.Element {
  const activeView = useAppSelector((state) => state.view.activeView);
  const readerBindings = useAppSelector(selectReaderBindings);
  const sidePaneBindings = useAppSelector(selectSidePaneBindings);
  const direction = useReadingDirection();
  const clickMode = useAppSelector((state) => state.settings.reader.clickToTurnPages);
  const common = useCommonReaderActions();
  const isSidePaneHidden = useAppSelector((state) => state.settings.layout.sidePane.isHidden);
  const { isKeyboardInPaneNow, recoverFocus } = useSidePaneFocus();
  const isLoading = useAppSelector((state) => state.reader.isLoading);

  const keyboardFocusedRef = useRef<HTMLElement | null>(null);
  const isKeyboardFocused = useCallback(
    (target: EventTarget | null) => target !== null && target === keyboardFocusedRef.current,
    [],
  );

  const contextRef = useRef<Omit<DispatchContext, "reader" | "readingArea">>({
    isReaderActive: activeView === "reader",
    direction,
    clickMode,
    readerBindings,
    sidePaneBindings,
    common,
    sidePane: {
      isHidden: isSidePaneHidden,
      isKeyboardInPane: isKeyboardInPaneNow,
      recoverFocus,
      hasPanelCommand,
      runPanelCommand,
    },
    isKeyboardFocused,
  });
  const isLoadingRef = useRef(isLoading);
  // A layout effect, so an input between a commit and the passive effects sees the new values.
  useLayoutEffect(() => {
    isLoadingRef.current = isLoading;
    contextRef.current = {
      isReaderActive: activeView === "reader",
      direction,
      clickMode,
      readerBindings,
      sidePaneBindings,
      common,
      sidePane: {
        isHidden: isSidePaneHidden,
        isKeyboardInPane: isKeyboardInPaneNow,
        recoverFocus,
        hasPanelCommand,
        runPanelCommand,
      },
      isKeyboardFocused,
    };
  });
  const registrationRef = useRef<Registration | null>(null);

  const dispatchInput = useCallback<ReaderInputApi["dispatchInput"]>(
    (input) =>
      dispatchReaderInput(input, {
        ...contextRef.current,
        // While a book opens the reader has nothing to act on, as when no reader is mounted.
        reader: isLoadingRef.current ? null : (registrationRef.current?.actions.current ?? null),
        readingArea: () => registrationRef.current?.area.current?.getBoundingClientRect() ?? null,
      }),
    [],
  );

  const register = useCallback((registration: Registration) => {
    registrationRef.current = registration;
    return () => {
      if (registrationRef.current === registration) {
        registrationRef.current = null;
      }
    };
  }, []);

  // The reader stays mounted behind the bookshelf, so the listeners are attached only while
  // the reader view is active.
  useEffect(() => {
    if (activeView !== "reader") {
      keyboardFocusedRef.current = null;
      return;
    }
    keyboardFocusedRef.current = isFocusVisibleElement(document.activeElement)
      ? document.activeElement
      : null;
    const onFocusIn = (e: FocusEvent) => {
      keyboardFocusedRef.current = isFocusVisibleElement(e.target) ? e.target : null;
    };
    const onFocusOut = () => {
      keyboardFocusedRef.current = null;
    };
    const onPointerDown = (e: PointerEvent) => {
      const focused = keyboardFocusedRef.current;
      keyboardFocusedRef.current = null;
      // MUI keeps a button's keyboard highlight until the button loses focus, and a click keeps the
      // focus of a focused button; blur it so the click focuses it again as a mouse focus.
      if (
        e.button === 0 &&
        focused !== null &&
        isButtonTarget(focused) &&
        e.target instanceof Node &&
        focused.contains(e.target)
      ) {
        focused.blur();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      dispatchInput({ kind: "key", event: e });
    };
    const releaseGuard = createMouseReleaseGuard();
    const onMouseDown = (e: MouseEvent) => {
      releaseGuard.clearHandledMiddle();
      const name = mouseButtonName(e.button);
      if (name === null) {
        return;
      }
      const area = registrationRef.current?.area.current;
      const handled = dispatchInput({
        kind: "button",
        event: e,
        inReadingArea: area?.contains(e.target as Node) ?? false,
      });
      if (handled && name === "MouseMiddle") {
        releaseGuard.markHandledMiddle();
      }
    };
    document.addEventListener("focusin", onFocusIn, true);
    document.addEventListener("focusout", onFocusOut, true);
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown);
    // Capture phase: a bound button acts before any component sees, or prevents, the press.
    window.addEventListener("mousedown", onMouseDown, true);
    window.addEventListener("mouseup", releaseGuard.onMouseUp);
    window.addEventListener("auxclick", releaseGuard.onAuxClick);
    window.addEventListener("blur", releaseGuard.clearHandledMiddle);
    return () => {
      keyboardFocusedRef.current = null;
      document.removeEventListener("focusin", onFocusIn, true);
      document.removeEventListener("focusout", onFocusOut, true);
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mousedown", onMouseDown, true);
      window.removeEventListener("mouseup", releaseGuard.onMouseUp);
      window.removeEventListener("auxclick", releaseGuard.onAuxClick);
      window.removeEventListener("blur", releaseGuard.clearHandledMiddle);
    };
  }, [activeView, dispatchInput]);

  const value = useMemo(() => ({ dispatchInput, register }), [dispatchInput, register]);

  return <ReaderInputContext.Provider value={value}>{children}</ReaderInputContext.Provider>;
}

const useReaderInputContext = (): ReaderInputContextValue => {
  const context = useContext(ReaderInputContext);
  if (!context) {
    throw new Error("Reader input hooks must be used inside ReaderInputProvider");
  }
  return context;
};

/**
 * Hands inputs received outside `window` (the reading area, the EPUB iframe) to the
 * dispatcher.
 *
 * @returns The dispatcher.
 * @throws Error outside {@link ReaderInputProvider}.
 */
export const useReaderInput = (): ReaderInputApi => useReaderInputContext();

/**
 * Registers the active reader on mount and unregisters it on unmount. The latest actions are
 * kept in a ref, so a page turn does not re-register.
 *
 * @param actions - What the reader does for page moves, jumps to either end, and the loupe.
 * @param area - The reading area; a mouse button toggles the loupe only over it.
 * @throws Error outside {@link ReaderInputProvider}.
 */
export const useRegisterReaderActions = (
  actions: ReaderActions,
  area: React.RefObject<HTMLElement | null>,
): void => {
  const { register } = useReaderInputContext();
  const actionsRef = useRef(actions);
  useLayoutEffect(() => {
    actionsRef.current = actions;
  });
  useEffect(() => register({ actions: actionsRef, area }), [register, area]);
};
