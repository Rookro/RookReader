import type React from "react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useViewShown } from "../../hooks/useViewShown";
import { useAppSelector, useAppStore } from "../../store/store";
import type { FileNavigatorCommand } from "../Shortcuts/shortcuts";
import { useApplySidePane } from "./hooks/useApplySidePane";
import { selectBarsHidden, selectIsSidePaneHidden } from "./selectors";
import { isInOpenModal, isInSidePane } from "./sidePaneDom";

/**
 * Where a panel puts focus: its current row (resetting the active row to it), its active row,
 * its first row, or the row with the given key.
 */
export type PanelFocusRequest = "current" | "active" | "first" | { rowKey: string | number };

/** How the active panel registers with {@link SidePaneFocusProvider}. */
export interface SidePanelRegistration {
  /** Focuses the panel as requested. */
  focus: (request: PanelFocusRequest) => void;
  /** Whether the panel can take focus now (`false` while it is loading). */
  ready: boolean;
  /** The File Navigator commands the panel runs, when it is the File Navigator. */
  commands?: Partial<Record<FileNavigatorCommand, () => void>>;
}

/** The keyboard-in-pane state and the side pane's focus commands. */
export interface SidePaneFocusApi {
  /** Whether the keyboard is working in the side pane, as of the last render. */
  isKeyboardInPane: boolean;
  /** Whether the keyboard is working in the side pane right now, between renders too. */
  isKeyboardInPaneNow: () => boolean;
  /**
   * Shows the pane if it is hidden, then focuses the active panel on its current row;
   * `byKeyboard` (default true) also sets the keyboard-in-pane state.
   */
  enterPane: (byKeyboard?: boolean) => void;
  /**
   * Leaves the pane: clears the state, blurs the pane's focused element, and closes the panel when
   * it is open over the page.
   */
  returnToReader: () => void;
  /** Activates the next or previous panel (wrapping), shows the pane, and focuses the panel. */
  switchPanel: (delta: 1 | -1) => void;
  /**
   * Focuses the active panel on its active row after its focused element was lost; a request that
   * still waits for the panel stays as it is.
   */
  recoverFocus: () => void;
  /**
   * Focuses the active panel as requested once it is registered, ready and shown;
   * `byKeyboard` (default true) also sets the keyboard-in-pane state.
   */
  requestPanelFocus: (request: PanelFocusRequest, byKeyboard?: boolean) => void;
  /** Clears the state and drops a pending focus request, leaving focus where it is. */
  releaseKeyboard: () => void;
  /** Registers the active panel; returns its unregistration. */
  registerPanel: (panel: SidePanelRegistration) => () => void;
  /** Whether the active panel runs the File Navigator command. */
  hasPanelCommand: (command: FileNavigatorCommand) => boolean;
  /** Runs the File Navigator command on the active panel; nothing if it has no such command. */
  runPanelCommand: (command: FileNavigatorCommand) => void;
}

const SidePaneFocusContext = createContext<SidePaneFocusApi | null>(null);

/** Props for {@link SidePaneFocusProvider}. */
export interface SidePaneFocusProviderProps {
  /** The ids of the tabs shown, in their order; a new array rebuilds the API. */
  tabIds: readonly number[];
  /** The reader view, including the side pane's panels. */
  children: React.ReactNode;
}

/**
 * Tracks whether the keyboard is working in the side pane and focuses the active panel on
 * request. Its window listeners are attached only while the reader view is active.
 */
export function SidePaneFocusProvider({
  tabIds,
  children,
}: SidePaneFocusProviderProps): React.JSX.Element {
  const isReaderShown = useViewShown();
  const isHidden = useAppSelector(selectIsSidePaneHidden);
  const barsHidden = useAppSelector(selectBarsHidden);
  const tabIndex = useAppSelector((state) => state.settings.layout.sidePane.tabIndex);
  const applySidePane = useApplySidePane();
  const store = useAppStore();

  const flagRef = useRef(false);
  const [isKeyboardInPane, setFlagState] = useState(false);
  const setFlag = useCallback((value: boolean) => {
    if (flagRef.current !== value) {
      flagRef.current = value;
      setFlagState(value);
    }
  }, []);
  const panelRef = useRef<SidePanelRegistration | null>(null);
  const pendingRef = useRef<PanelFocusRequest | null>(null);
  const hiddenRef = useRef(isHidden);
  useLayoutEffect(() => {
    hiddenRef.current = isHidden;
  });

  // A request runs only once a ready panel is registered and the pane is shown: focusing inside
  // the `inert` container of a hidden pane does nothing.
  const flush = useCallback(() => {
    const panel = panelRef.current;
    const request = pendingRef.current;
    if (!panel || !request || !panel.ready || hiddenRef.current) {
      return;
    }
    pendingRef.current = null;
    panel.focus(request);
  }, []);
  useEffect(() => {
    if (!isHidden) {
      flush();
    }
  }, [isHidden, flush]);

  const isKeyboardInPaneNow = useCallback(() => flagRef.current, []);

  const requestPanelFocus = useCallback(
    (request: PanelFocusRequest, byKeyboard = true) => {
      pendingRef.current = request;
      if (byKeyboard) {
        setFlag(true);
      }
      flush();
    },
    [setFlag, flush],
  );

  const enterPane = useCallback(
    (byKeyboard = true) => {
      if (isHidden) {
        applySidePane({ isHidden: false, tabIndex });
      }
      requestPanelFocus("current", byKeyboard);
    },
    [isHidden, tabIndex, applySidePane, requestPanelFocus],
  );

  const switchPanel = useCallback(
    (delta: 1 | -1) => {
      // The old panel is still mounted until the switch commits.
      panelRef.current = null;
      // A saved tab that is not shown falls back to the first, as the panels do.
      const position = Math.max(0, tabIds.indexOf(tabIndex));
      applySidePane({
        isHidden: false,
        tabIndex: tabIds[(position + delta + tabIds.length) % tabIds.length],
      });
      requestPanelFocus("current");
    },
    [tabIndex, tabIds, applySidePane, requestPanelFocus],
  );

  // A key pressed while a request waits for the panel does not change where that one leads.
  const recoverFocus = useCallback(
    () => requestPanelFocus(pendingRef.current ?? "active"),
    [requestPanelFocus],
  );

  const releaseKeyboard = useCallback(() => {
    setFlag(false);
    pendingRef.current = null;
  }, [setFlag]);

  const leavePane = useCallback(() => {
    releaseKeyboard();
    const active = document.activeElement;
    if (active instanceof HTMLElement && isInSidePane(active)) {
      active.blur();
    }
  }, [releaseKeyboard]);

  const returnToReader = useCallback(() => {
    leavePane();
    const state = store.getState();
    if (selectBarsHidden(state) && !selectIsSidePaneHidden(state)) {
      applySidePane({ isHidden: true, tabIndex: state.settings.layout.sidePane.tabIndex });
    }
  }, [leavePane, store, applySidePane]);

  // Full screen can start or end while the keyboard is in the pane, and take the pane, or only its
  // tabs, off the screen.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `barsHidden` moves the tabs.
  useEffect(() => {
    if (isHidden) {
      leavePane();
    }
  }, [barsHidden, isHidden, leavePane]);

  const registerPanel = useCallback(
    (panel: SidePanelRegistration) => {
      panelRef.current = panel;
      flush();
      return () => {
        if (panelRef.current === panel) {
          panelRef.current = null;
        }
      };
    },
    [flush],
  );

  const hasPanelCommand = useCallback(
    (command: FileNavigatorCommand) => panelRef.current?.commands?.[command] !== undefined,
    [],
  );
  const runPanelCommand = useCallback((command: FileNavigatorCommand) => {
    panelRef.current?.commands?.[command]?.();
  }, []);

  // The reader stays mounted behind the bookshelf, so the listeners are attached only while
  // the reader view is active.
  useEffect(() => {
    if (!isReaderShown) {
      releaseKeyboard();
      return;
    }
    const onPointerDown = () => {
      releaseKeyboard();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (isInSidePane(e.target)) {
        setFlag(true);
      }
    };
    const onFocusIn = (e: FocusEvent) => {
      const target = e.target;
      if (
        target === document.body ||
        target === document.documentElement ||
        !(target instanceof Element) ||
        isInSidePane(target) ||
        isInOpenModal(target)
      ) {
        return;
      }
      releaseKeyboard();
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("focusin", onFocusIn);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("focusin", onFocusIn);
    };
  }, [isReaderShown, releaseKeyboard, setFlag]);

  const value = useMemo<SidePaneFocusApi>(
    () => ({
      isKeyboardInPane,
      isKeyboardInPaneNow,
      enterPane,
      returnToReader,
      switchPanel,
      recoverFocus,
      requestPanelFocus,
      releaseKeyboard,
      registerPanel,
      hasPanelCommand,
      runPanelCommand,
    }),
    [
      isKeyboardInPane,
      isKeyboardInPaneNow,
      enterPane,
      returnToReader,
      switchPanel,
      recoverFocus,
      requestPanelFocus,
      releaseKeyboard,
      registerPanel,
      hasPanelCommand,
      runPanelCommand,
    ],
  );

  return <SidePaneFocusContext.Provider value={value}>{children}</SidePaneFocusContext.Provider>;
}

/**
 * Reads the keyboard-in-pane state and the side pane's focus commands.
 *
 * @returns The side pane's focus API.
 * @throws Error outside {@link SidePaneFocusProvider}.
 */
export const useSidePaneFocus = (): SidePaneFocusApi => {
  const context = useContext(SidePaneFocusContext);
  if (!context) {
    throw new Error("Side-pane focus hooks must be used inside SidePaneFocusProvider");
  }
  return context;
};

/**
 * Registers the active panel on mount and unregisters it on unmount. The latest `focus` and
 * `commands` are kept in refs, so only a change of `ready` re-registers (and runs a pending
 * request).
 *
 * @param focus - Focuses the panel as requested.
 * @param ready - Whether the panel can take focus now (`false` while it is loading).
 * @param commands - The File Navigator commands the panel runs, if any; its set of commands is
 * read once, at registration.
 * @throws Error outside {@link SidePaneFocusProvider}.
 */
export const useRegisterSidePanel = (
  focus: (request: PanelFocusRequest) => void,
  ready: boolean,
  commands?: SidePanelRegistration["commands"],
): void => {
  const { registerPanel } = useSidePaneFocus();
  const focusRef = useRef(focus);
  const commandsRef = useRef(commands);
  useLayoutEffect(() => {
    focusRef.current = focus;
    commandsRef.current = commands;
  });
  useEffect(() => {
    const names = Object.keys(commandsRef.current ?? {}) as FileNavigatorCommand[];
    return registerPanel({
      focus: (request) => focusRef.current(request),
      ready,
      commands:
        names.length === 0
          ? undefined
          : Object.fromEntries(names.map((name) => [name, () => commandsRef.current?.[name]?.()])),
    });
  }, [registerPanel, ready]);
};
