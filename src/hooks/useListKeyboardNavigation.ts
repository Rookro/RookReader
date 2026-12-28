import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { usePointerFocusRelease } from "./usePointerFocusRelease";

/** The `KeyboardEvent.key` values the list may handle; the dispatcher's recovery uses the same set. */
export const LIST_NAVIGATION_KEYS: ReadonlySet<string> = new Set([
  "ArrowUp",
  "ArrowDown",
  "Home",
  "End",
  "PageUp",
  "PageDown",
  "Enter",
  " ",
  "ArrowLeft",
  "ArrowRight",
  "ContextMenu",
  "F10",
]);

/** Same shape as the side pane's `PanelFocusRequest`, so a panel passes its request straight through. */
export type ListFocusRequest = "current" | "active" | "first" | { rowKey: string | number };

/** Options for {@link useListKeyboardNavigation}. */
export interface ListKeyboardNavigationOptions<K extends string | number> {
  /** The rows' stable keys in display order. */
  rowKeys: readonly K[];
  /** The panel's current row (open book, current page), or null. */
  currentKey: K | null;
  /** The listbox's accessible name. */
  label: string;
  /** Scrolls a row into view. */
  scrollToIndex: (index: number) => void;
  /** How many rows PageUp / PageDown move (at least 1). */
  pageSize: () => number;
  /**
   * How many items stand side by side, left to right (default 1). With more than one, `rowKeys`,
   * indices and ranges still count items, and ← / → move by one item.
   */
  columns?: number;
  /** Opens a row, as a click does. */
  onOpen: (key: K, index: number) => void;
  /** → on a row; given only for lists whose rows can be entered. */
  onEnterRow?: (key: K, index: number) => void;
  /** ←; given only for lists that have a parent. */
  onLeave?: () => void;
  /** The context-menu key or Shift+F10 on a row, once it is rendered; given only for rows with a menu. */
  onOpenMenu?: (key: K, row: HTMLElement) => void;
  /** The last row disappeared while the list had focus. */
  onBecameEmpty?: () => void;
  /** Whether the keyboard, not the mouse, is in use (draws the active row as focused). */
  isKeyboardInUse: boolean;
  /** Whether Space opens the active row, as Enter does (default false). */
  activateOnSpace?: boolean;
  /** Whether a pointer press that focuses the list blurs it again (default true). */
  releasePointerFocus?: boolean;
}

/** What {@link useListKeyboardNavigation} returns. */
export interface ListKeyboardNavigation<K extends string | number> {
  /** The active row's key, or null when there is none. */
  activeKey: K | null;
  /** The active row's index, or -1 when there is none. */
  activeIndex: number;
  /** Whether the list container itself has DOM focus. */
  hasFocus: boolean;
  /** Whether row `index` is drawn as keyboard-focused. */
  isKeyboardActive: (index: number) => boolean;
  /** Makes a row active (a mouse click); stops following the current row. */
  setActiveKey: (key: K) => void;
  /** Focuses the list on a row; false when it has no rows, so the caller focuses its empty target. */
  focusList: (request: ListFocusRequest) => boolean;
  /** The id of row `index`, for its `id` attribute. */
  rowId: (index: number) => string;
  /** Spread onto the list container (react-window `List`, or the MUI `List`). */
  listProps: {
    id: string;
    role: "listbox";
    tabIndex: 0;
    "aria-label": string;
    "aria-activedescendant": string | undefined;
    onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => void;
    onFocus: (e: React.FocusEvent<HTMLElement>) => void;
    onBlur: (e: React.FocusEvent<HTMLElement>) => void;
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => void;
  };
  /** For react-window's `onRowsRendered`; lists that render every row leave it unused. */
  onRowsRendered: (
    visibleRows: { startIndex: number; stopIndex: number },
    allRows: { startIndex: number; stopIndex: number },
  ) => void;
}

const noop = () => {};

/**
 * The item `rows` rows below (or above) another, in the same column. It stops at the first and
 * the last row; where the last row has no such column, it is the last item.
 */
const movedByRows = (index: number, rows: number, columns: number, last: number): number => {
  const row = Math.floor(index / columns) + rows;
  const target = Math.min(Math.max(row, 0), Math.floor(last / columns));
  return Math.min(target * columns + (index % columns), last);
};

interface ActiveRow<K> {
  key: K;
  /** The key's index the last time it was present. */
  index: number;
}

interface RowRange {
  startIndex: number;
  stopIndex: number;
}

/** `prev` when `next` covers the same rows, so an unchanged report does not re-render. */
const keepRange = (prev: RowRange | null, next: RowRange): RowRange =>
  prev?.startIndex === next.startIndex && prev.stopIndex === next.stopIndex
    ? prev
    : { startIndex: next.startIndex, stopIndex: next.stopIndex };

/** Whether `index` is in `range`; an unknown range (rows never reported) holds every row. */
const isInRange = (index: number, range: RowRange | null): boolean =>
  range === null || (index >= range.startIndex && index <= range.stopIndex);

/** The rows react-window reported, kept out of React state so a scroll step renders nothing. */
interface RangeStore {
  get(): { visible: RowRange | null; rendered: RowRange | null };
  /** Records react-window's report; notifies only when a range changed. */
  set(visible: RowRange, rendered: RowRange): void;
  subscribe(listener: () => void): () => void;
}

const createRangeStore = (): RangeStore => {
  let ranges: { visible: RowRange | null; rendered: RowRange | null } = {
    visible: null,
    rendered: null,
  };
  const listeners = new Set<() => void>();
  return {
    get: () => ranges,
    set: (visible, rendered) => {
      const next = {
        visible: keepRange(ranges.visible, visible),
        rendered: keepRange(ranges.rendered, rendered),
      };
      if (next.visible === ranges.visible && next.rendered === ranges.rendered) return;
      ranges = next;
      for (const listener of listeners) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
};

/**
 * Keyboard navigation for a list in the WAI-ARIA listbox pattern: the container keeps DOM focus
 * and points at the active row with `aria-activedescendant`, so virtualized rows can unmount.
 *
 * @param options - The rows, the current row, and how to scroll, open, enter and leave rows.
 * @returns The active row, the props for the list container, and the focus and row helpers.
 */
export function useListKeyboardNavigation<K extends string | number>(
  options: ListKeyboardNavigationOptions<K>,
): ListKeyboardNavigation<K> {
  const {
    rowKeys,
    currentKey,
    label,
    scrollToIndex,
    pageSize,
    columns = 1,
    onOpen,
    onEnterRow,
    onLeave,
    onOpenMenu,
    isKeyboardInUse,
    activateOnSpace = false,
    releasePointerFocus: releasesPointerFocus = true,
  } = options;
  const listId = useId();
  const [active, setActive] = useState<ActiveRow<K> | null>(null);
  const [hasFocus, setHasFocus] = useState(false);
  const [ranges] = useState(createRangeStore);
  // A row whose menu was asked for; it opens once the row is rendered.
  const pendingMenuKeyRef = useRef<K | null>(null);
  const followCurrentRef = useRef(false);
  // Set while focusList focuses the list, whose row it has already chosen.
  const focusingRef = useRef(false);
  const { onPointerDown, onFocus: releasePointerFocus, forgetPress } = usePointerFocusRelease();
  // Kept apart from `hasFocus` because an unmounted list fires no blur.
  const focusedRef = useRef(false);
  const optionsRef = useRef(options);
  useLayoutEffect(() => {
    optionsRef.current = options;
  });

  if (active !== null) {
    const index = rowKeys.indexOf(active.key);
    if (index !== active.index) {
      if (index !== -1) {
        setActive({ key: active.key, index });
      } else if (rowKeys.length === 0) {
        setActive(null);
      } else {
        const next = Math.min(active.index, rowKeys.length - 1);
        setActive({ key: rowKeys[next], index: next });
      }
    }
  }
  const activeKey = active?.key ?? null;
  const activeIndex = active?.index ?? -1;

  const currentIndex = currentKey === null ? -1 : rowKeys.indexOf(currentKey);
  useEffect(() => {
    if (!followCurrentRef.current || currentKey === null || currentIndex === -1) return;
    pendingMenuKeyRef.current = null;
    setActive({ key: currentKey, index: currentIndex });
    optionsRef.current.scrollToIndex(currentIndex);
  }, [currentKey, currentIndex]);

  const isEmpty = rowKeys.length === 0;
  useEffect(() => {
    if (!isEmpty || !focusedRef.current) return;
    focusedRef.current = false;
    setHasFocus(false);
    optionsRef.current.onBecameEmpty?.();
  }, [isEmpty]);

  const rowId = useCallback((index: number) => `${listId}-row-${index}`, [listId]);

  /** Opens the waiting menu once its row is rendered; drops it if the row is gone. */
  const tryOpenPendingMenu = useCallback(() => {
    const key = pendingMenuKeyRef.current;
    if (key === null) return;
    const index = optionsRef.current.rowKeys.indexOf(key);
    if (index === -1) {
      pendingMenuKeyRef.current = null;
      return;
    }
    const row = document.getElementById(rowId(index));
    if (!row) return;
    pendingMenuKeyRef.current = null;
    optionsRef.current.onOpenMenu?.(key, row);
  }, [rowId]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: retry whenever the rows change.
  useEffect(() => {
    tryOpenPendingMenu();
  }, [rowKeys, tryOpenPendingMenu]);

  // Never changes, so rows that take it do not render again when the keys do.
  const setActiveKey = useCallback((key: K) => {
    const index = optionsRef.current.rowKeys.indexOf(key);
    if (index === -1) return;
    followCurrentRef.current = false;
    pendingMenuKeyRef.current = null;
    setActive({ key, index });
  }, []);

  const focusList = useCallback(
    (request: ListFocusRequest) => {
      if (rowKeys.length === 0) return false;
      const keys: readonly (string | number)[] = rowKeys;
      let requested: number;
      if (request === "current") requested = currentIndex;
      else if (request === "active") requested = activeIndex;
      else if (request === "first") requested = 0;
      else requested = keys.indexOf(request.rowKey);
      const index = requested === -1 ? 0 : requested;

      followCurrentRef.current = request === "current";
      pendingMenuKeyRef.current = null;
      forgetPress();
      setActive({ key: rowKeys[index], index });
      focusingRef.current = true;
      document.getElementById(listId)?.focus({ preventScroll: true });
      focusingRef.current = false;
      scrollToIndex(index);
      return true;
    },
    [rowKeys, currentIndex, activeIndex, listId, scrollToIndex, forgetPress],
  );

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLElement>) => {
      // Keys from a row's menu or dialog bubble here through their portal.
      if (e.target !== e.currentTarget) return;
      if (e.ctrlKey || e.altKey || e.metaKey || e.nativeEvent.isComposing) return;
      if (!LIST_NAVIGATION_KEYS.has(e.key) || rowKeys.length === 0) return;
      const isGrid = columns > 1;
      if (
        !isGrid &&
        ((e.key === "ArrowRight" && !onEnterRow) || (e.key === "ArrowLeft" && !onLeave))
      ) {
        return;
      }
      const isMenuKey = e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey);
      if ((e.key === "F10" && !e.shiftKey) || (isMenuKey && !onOpenMenu)) return;
      e.preventDefault();
      // Opening and the menu act once per press.
      if (e.repeat && (isMenuKey || e.key === "Enter" || e.key === " ")) return;

      if (isMenuKey) {
        if (active) {
          // Scrolled first, so a rendered row's menu opens at its new position.
          scrollToIndex(active.index);
          pendingMenuKeyRef.current = active.key;
          tryOpenPendingMenu();
        }
        return;
      }
      pendingMenuKeyRef.current = null;

      const last = rowKeys.length - 1;
      const byRows = (rows: number) =>
        activeIndex === -1 ? 0 : movedByRows(activeIndex, rows, columns, last);
      let next: number;
      switch (e.key) {
        case "ArrowDown":
          next = byRows(1);
          break;
        case "ArrowUp":
          next = byRows(-1);
          break;
        case "Home":
          next = 0;
          break;
        case "End":
          next = last;
          break;
        case "PageDown":
          next = byRows(pageSize());
          break;
        case "PageUp":
          next = byRows(-pageSize());
          break;
        case "Enter":
          if (active) onOpen(active.key, active.index);
          return;
        case " ":
          if (activateOnSpace && active) onOpen(active.key, active.index);
          return;
        // In one column these move to another folder: its listing starts at the row the move
        // asks for.
        case "ArrowRight":
          if (isGrid) {
            next = Math.min(activeIndex + 1, last);
            break;
          }
          followCurrentRef.current = false;
          if (active && onEnterRow) onEnterRow(active.key, active.index);
          return;
        case "ArrowLeft":
          if (isGrid) {
            next = Math.max(activeIndex - 1, 0);
            break;
          }
          followCurrentRef.current = false;
          onLeave?.();
          return;
        default:
          return;
      }
      followCurrentRef.current = false;
      setActive({ key: rowKeys[next], index: next });
      scrollToIndex(next);
    },
    [
      rowKeys,
      active,
      activeIndex,
      pageSize,
      columns,
      onOpen,
      onEnterRow,
      onLeave,
      onOpenMenu,
      scrollToIndex,
      tryOpenPendingMenu,
      activateOnSpace,
    ],
  );

  const onFocus = useCallback(
    (e: React.FocusEvent<HTMLElement>) => {
      if ((releasesPointerFocus && releasePointerFocus(e)) || e.target !== e.currentTarget) return;
      focusedRef.current = true;
      setHasFocus(true);
      // Tab lands on the current row, as entering the pane does.
      if (active === null && !focusingRef.current && rowKeys.length > 0) {
        const index = currentIndex === -1 ? 0 : currentIndex;
        followCurrentRef.current = true;
        setActive({ key: rowKeys[index], index });
        scrollToIndex(index);
      }
    },
    [releasesPointerFocus, releasePointerFocus, active, rowKeys, currentIndex, scrollToIndex],
  );

  const onBlur = useCallback((e: React.FocusEvent<HTMLElement>) => {
    if (e.target !== e.currentTarget) return;
    focusedRef.current = false;
    setHasFocus(false);
    pendingMenuKeyRef.current = null;
  }, []);

  const onRowsRendered = useCallback(
    (visible: RowRange, allRows: RowRange) => {
      ranges.set(visible, allRows);
      tryOpenPendingMenu();
    },
    [ranges, tryOpenPendingMenu],
  );

  // An overscan row scrolled out of sight is not drawn as active, so its tooltip goes too.
  // Snapshots, so a scroll step renders only when the active row crosses the edge they test.
  const keyboardActiveIndex = useSyncExternalStore(ranges.subscribe, () =>
    hasFocus &&
    isKeyboardInUse &&
    activeIndex !== -1 &&
    isInRange(activeIndex, ranges.get().visible)
      ? activeIndex
      : -1,
  );
  const isActiveRendered = useSyncExternalStore(
    ranges.subscribe,
    () => activeIndex !== -1 && isInRange(activeIndex, ranges.get().rendered),
  );

  const isKeyboardActive = useCallback(
    (index: number) => index === keyboardActiveIndex,
    [keyboardActiveIndex],
  );

  return {
    activeKey,
    activeIndex,
    hasFocus,
    isKeyboardActive,
    setActiveKey,
    focusList,
    rowId,
    listProps: {
      id: listId,
      role: "listbox",
      tabIndex: 0,
      "aria-label": label,
      "aria-activedescendant": isActiveRendered ? rowId(activeIndex) : undefined,
      onKeyDown,
      onFocus,
      onBlur,
      onPointerDown: releasesPointerFocus ? onPointerDown : noop,
    },
    onRowsRendered,
  };
}
