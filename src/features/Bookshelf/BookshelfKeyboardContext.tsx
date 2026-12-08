import {
  createContext,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { useAppDispatch, useAppSelector, useAppStore } from "../../store/store";
import { isSyntheticKeyEvent } from "../../utils/syntheticKeyEvent";
import { openSettingsWindow } from "../../utils/WindowOpener";
import { comboOf, mouseButtonName } from "../BookReader/input/combo";
import { type ActionSource, createMouseReleaseGuard } from "../BookReader/input/dispatch";
import { isButtonTarget } from "../BookReader/input/guards";
import { setActiveView } from "../MainView/slice";
import { selectBookshelfBindings } from "../Shortcuts/selectors";
import type { BookshelfAction } from "./input/bindings";
import {
  type BookshelfKeyContext,
  dispatchBookshelfButton,
  dispatchBookshelfKey,
} from "./input/dispatch";
import { readingBookTarget } from "./readingBookTarget";
import { setSelectedSeriesId } from "./seriesSlice";
import { setSearchText, setSelectedCollection } from "./slice";
import { setSelectedTag } from "./tagSlice";

/** A part of the bookshelf that `F6` moves between. */
export type BookshelfArea = "leftPane" | "topBar" | "grid" | "actionBar";

/** How an area tells where it is and takes the focus. */
export interface BookshelfAreaRegistration {
  /** The area's root element, or null while it is not mounted. */
  root: () => HTMLElement | null;
  /** Focuses the area; `index` is used only by the grid (see `requestGridFocus`). */
  focus: (index?: number) => void;
  /** Focuses the item with this key once it is listed; only the grid has it. */
  focusItem?: (key: string) => void;
}

/** What the bookshelf remembers between visits. */
export interface BookshelfVisitMemory {
  /** The reading book seen while the bookshelf was last shown; undefined before the first visit. */
  lastSeenReadingBookId: number | null | undefined;
  /** The key (`itemKey`) of the grid item focused when the bookshelf was left. */
  focusedItemKey: string | null;
}

/** The bookshelf's keyboard state and focus commands. */
export interface BookshelfKeyboardApi {
  /** Whether the keyboard, not the pointer, is in use; decides whether the focus ring shows. */
  isKeyboardInUse: boolean;
  /** Registers an area; returns its unregistration. */
  registerArea: (area: BookshelfArea, registration: BookshelfAreaRegistration) => () => void;
  /** Focuses an area, if registered. */
  focusArea: (area: BookshelfArea) => void;
  /** Focuses the grid; with an index, also moves the grid's focus there. */
  requestGridFocus: (index?: number) => void;
  /** Focuses the grid on the item with this key (`itemKey`), once the grid lists it. */
  requestGridFocusOnItem: (key: string) => void;
  /**
   * Focuses the reading book: in its series, under the current collection, tag and search when
   * they show it, else under All Books with no search or tag. Does nothing with no reading book.
   */
  goToReadingBook: () => void;
  /** Calls the listener on each user key press (not a repeat, not a modifier alone), pointer press or wheel scroll while active. */
  onUserInput: (listener: () => void) => () => void;
  /** Kept for as long as the bookshelf is mounted, across the grid's mounts. */
  visitMemory: RefObject<BookshelfVisitMemory>;
}

const BookshelfKeyboardContext = createContext<BookshelfKeyboardApi | null>(null);

const AREA_ORDER: readonly BookshelfArea[] = ["leftPane", "topBar", "grid", "actionBar"];

/** Props for {@link BookshelfKeyboardProvider}. */
export interface BookshelfKeyboardProviderProps {
  /** Whether the bookshelf is shown; its window listeners are attached only then. */
  isActive: boolean;
  children: ReactNode;
}

/**
 * Owns the bookshelf's keyboard: its window-level keys, the keyboard-in-use flag, the areas
 * `F6` moves between, and the memory kept across visits.
 */
export function BookshelfKeyboardProvider({ isActive, children }: BookshelfKeyboardProviderProps) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const store = useAppStore();
  const enteredByKeyboard = useAppSelector((state) => state.view.enteredByKeyboard);
  const bindings = useAppSelector(selectBookshelfBindings);
  const [isKeyboardInUse, setIsKeyboardInUse] = useState(isActive && enteredByKeyboard);
  // Each activation starts from how the bookshelf was entered, before its first paint.
  const [wasActive, setWasActive] = useState(isActive);
  if (wasActive !== isActive) {
    setWasActive(isActive);
    if (isActive) {
      setIsKeyboardInUse(enteredByKeyboard);
    }
  }

  const areas = useRef(new Map<BookshelfArea, BookshelfAreaRegistration>());
  const userInputListeners = useRef(new Set<() => void>());
  const visitMemory = useRef<BookshelfVisitMemory>({
    lastSeenReadingBookId: undefined,
    focusedItemKey: null,
  });

  const registerArea = useCallback(
    (area: BookshelfArea, registration: BookshelfAreaRegistration) => {
      areas.current.set(area, registration);
      return () => {
        if (areas.current.get(area) === registration) {
          areas.current.delete(area);
        }
      };
    },
    [],
  );

  const focusArea = useCallback((area: BookshelfArea) => {
    areas.current.get(area)?.focus();
  }, []);

  const requestGridFocus = useCallback((index?: number) => {
    areas.current.get("grid")?.focus(index);
  }, []);

  const requestGridFocusOnItem = useCallback((key: string) => {
    areas.current.get("grid")?.focusItem?.(key);
  }, []);

  const goToReadingBook = useCallback(() => {
    const target = readingBookTarget(store.getState());
    if (!target) {
      return;
    }
    // Only what differs is changed: each change clears the selection.
    if (target.resetFilters) {
      const { collection, tag } = store.getState();
      if (collection.selectedId !== null) {
        dispatch(setSelectedCollection(null));
      }
      if (tag.selectedId !== null) {
        dispatch(setSelectedTag(null));
      }
      if (collection.searchText !== "") {
        dispatch(setSearchText(""));
      }
    }
    // Read after the collection change, which closes the series.
    if (store.getState().series.selectedId !== target.seriesId) {
      dispatch(setSelectedSeriesId(target.seriesId));
    }
    requestGridFocusOnItem(target.key);
  }, [store, dispatch, requestGridFocusOnItem]);

  const onUserInput = useCallback((listener: () => void) => {
    userInputListeners.current.add(listener);
    return () => {
      userInputListeners.current.delete(listener);
    };
  }, []);

  const cycleArea = useCallback((step: 1 | -1) => {
    const active = document.activeElement;
    const current = AREA_ORDER.findIndex((area) =>
      areas.current.get(area)?.root()?.contains(active),
    );
    // From outside every area, F6 starts at the grid and Shift+F6 at the top bar.
    const start = current === -1 ? (step === 1 ? 2 : 1) : current + step;
    for (let i = 0; i < AREA_ORDER.length; i++) {
      const area = AREA_ORDER[(start + step * i + AREA_ORDER.length * 2) % AREA_ORDER.length];
      const registration = areas.current.get(area);
      if (registration && (current === -1 || area !== AREA_ORDER[current])) {
        registration.focus();
        return;
      }
    }
  }, []);

  useEffect(() => {
    if (!isActive) {
      return;
    }
    const notify = () => {
      for (const listener of userInputListeners.current) {
        listener();
      }
    };
    const onKeyDownCapture = (e: KeyboardEvent) => {
      if (isSyntheticKeyEvent(e) || !comboOf(e)) {
        return;
      }
      setIsKeyboardInUse(true);
      if (!e.repeat) {
        notify();
      }
    };
    const onPointerDownCapture = (e: PointerEvent) => {
      const focused = keyboardFocused;
      keyboardFocused = null;
      // MUI keeps a button's keyboard highlight until the button loses focus, and a click keeps the
      // focus of a focused button; blur it so the click focuses it again as a mouse focus.
      if (
        e.button === 0 &&
        focused instanceof HTMLElement &&
        isButtonTarget(focused) &&
        e.target instanceof Node &&
        focused.contains(e.target)
      ) {
        focused.blur();
      }
      setIsKeyboardInUse(false);
      notify();
    };
    // The element focused by the keyboard, whose Space and Enter are left to it when a button.
    let keyboardFocused: Element | null = document.activeElement?.matches(":focus-visible")
      ? document.activeElement
      : null;
    const onFocusIn = (e: FocusEvent) => {
      keyboardFocused =
        e.target instanceof Element && e.target.matches(":focus-visible") ? e.target : null;
    };
    const onFocusOut = () => {
      keyboardFocused = null;
    };
    const onWheelCapture = () => {
      notify();
    };
    const run: Record<BookshelfAction, (source: ActionSource) => void> = {
      toggleReaderBookshelf: ({ byKeyboard }) => dispatch(setActiveView("reader", byKeyboard)),
      nextArea: () => cycleArea(1),
      previousArea: () => cycleArea(-1),
      focusSearch: () => focusArea("topBar"),
      returnToGrid: () => focusArea("grid"),
      goToReadingBook,
      openSettings: ({ byKeyboard }) => {
        void openSettingsWindow(t("common.settings"), byKeyboard);
      },
    };
    const ctx: BookshelfKeyContext = {
      bindings,
      isInGrid: (target) =>
        target instanceof Node && (areas.current.get("grid")?.root()?.contains(target) ?? false),
      isKeyboardFocused: (target) => target !== null && target === keyboardFocused,
      run,
    };
    const onKeyDown = (e: KeyboardEvent) => {
      dispatchBookshelfKey(e, ctx);
    };
    const releaseGuard = createMouseReleaseGuard();
    const onMouseDown = (e: MouseEvent) => {
      releaseGuard.clearHandledMiddle();
      const name = mouseButtonName(e.button);
      if (name === null) {
        return;
      }
      if (dispatchBookshelfButton(e, ctx) && name === "MouseMiddle") {
        releaseGuard.markHandledMiddle();
      }
    };
    window.addEventListener("keydown", onKeyDownCapture, true);
    window.addEventListener("pointerdown", onPointerDownCapture, true);
    window.addEventListener("wheel", onWheelCapture, { capture: true, passive: true });
    document.addEventListener("focusin", onFocusIn, true);
    document.addEventListener("focusout", onFocusOut, true);
    window.addEventListener("keydown", onKeyDown);
    // Capture phase: a bound button acts before any component sees, or prevents, the press.
    window.addEventListener("mousedown", onMouseDown, true);
    window.addEventListener("mouseup", releaseGuard.onMouseUp);
    window.addEventListener("auxclick", releaseGuard.onAuxClick);
    window.addEventListener("blur", releaseGuard.clearHandledMiddle);
    return () => {
      window.removeEventListener("keydown", onKeyDownCapture, true);
      window.removeEventListener("pointerdown", onPointerDownCapture, true);
      window.removeEventListener("wheel", onWheelCapture, true);
      document.removeEventListener("focusin", onFocusIn, true);
      document.removeEventListener("focusout", onFocusOut, true);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mousedown", onMouseDown, true);
      window.removeEventListener("mouseup", releaseGuard.onMouseUp);
      window.removeEventListener("auxclick", releaseGuard.onAuxClick);
      window.removeEventListener("blur", releaseGuard.clearHandledMiddle);
    };
  }, [isActive, bindings, dispatch, cycleArea, focusArea, goToReadingBook, t]);

  const value = useMemo<BookshelfKeyboardApi>(
    () => ({
      isKeyboardInUse,
      registerArea,
      focusArea,
      requestGridFocus,
      requestGridFocusOnItem,
      goToReadingBook,
      onUserInput,
      visitMemory,
    }),
    [
      isKeyboardInUse,
      registerArea,
      focusArea,
      requestGridFocus,
      requestGridFocusOnItem,
      goToReadingBook,
      onUserInput,
    ],
  );

  return (
    <BookshelfKeyboardContext.Provider value={value}>{children}</BookshelfKeyboardContext.Provider>
  );
}

/**
 * Reads the bookshelf's keyboard state and focus commands.
 *
 * @returns The bookshelf's keyboard API.
 * @throws Error outside {@link BookshelfKeyboardProvider}.
 */
export const useBookshelfKeyboard = (): BookshelfKeyboardApi => {
  const context = useContext(BookshelfKeyboardContext);
  if (!context) {
    throw new Error("useBookshelfKeyboard must be used inside BookshelfKeyboardProvider");
  }
  return context;
};
