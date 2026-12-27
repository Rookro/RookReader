import {
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useBookshelfKeyboard } from "../BookshelfKeyboardContext";
import { createGridFocusStore, type GridFocusStore } from "../components/GridFocusContext";

/** Options for {@link useGridFocusRing}. */
export interface GridFocusRingOptions {
  /** The element that has the DOM focus for the whole grid. */
  containerRef: RefObject<HTMLElement | null>;
  /** Whether this render renders the grid. */
  showsGrid: boolean;
  /** The number of columns in the grid. */
  columnCount: number;
}

/** The grid's focus, and how it is shown. */
export interface GridFocusRing {
  /** Which item has the focus, outside React, so a move renders only two cells. */
  focus: GridFocusStore;
  /** The prefix of the cells' element ids. */
  idPrefix: string;
  /** Whether the keyboard, not the pointer, is in use. */
  isKeyboardInUseRef: RefObject<boolean>;
  /** Tells whether the container itself has the DOM focus. */
  setContainerFocused: (focused: boolean) => void;
  /** Hands the DOM focus from the scroller to the container. */
  handleScrollerFocus: (e: React.FocusEvent) => void;
  /** Focuses the pressed cell. */
  handleCellPointerDown: (index: number) => void;
  /** Takes react-window's report of the visible rows. */
  reportVisibleRows: (visible: { rowStartIndex: number; rowStopIndex: number }) => void;
}

/**
 * Holds the grid's focus and shows it: the ring for the keyboard, and `aria-activedescendant` for
 * screen readers.
 *
 * @param options - The container and what the grid shows.
 * @returns The focus and the handlers that keep it shown.
 */
export function useGridFocusRing({
  containerRef,
  showsGrid,
  columnCount,
}: GridFocusRingOptions): GridFocusRing {
  const { isKeyboardInUse } = useBookshelfKeyboard();
  const [focus] = useState(createGridFocusStore);

  const showsGridRef = useRef(showsGrid);
  useLayoutEffect(() => {
    showsGridRef.current = showsGrid;
    if (!showsGrid) {
      containerRef.current?.removeAttribute("aria-activedescendant");
    }
  }, [showsGrid, containerRef]);

  // The ring shows while the keyboard is in use and the container itself has DOM focus. Kept out
  // of React state, so a focus change renders only the focused cell.
  const containerHasFocus = useRef(false);
  const isKeyboardInUseRef = useRef(isKeyboardInUse);
  const syncRing = useCallback(() => {
    focus.setRingShown(isKeyboardInUseRef.current && containerHasFocus.current);
  }, [focus]);
  useLayoutEffect(() => {
    isKeyboardInUseRef.current = isKeyboardInUse;
    syncRing();
  }, [isKeyboardInUse, syncRing]);
  const setContainerFocused = useCallback(
    (focused: boolean) => {
      containerHasFocus.current = focused;
      syncRing();
    },
    [syncRing],
  );
  // A focus that lands on the scroller itself (a click on its empty space) goes to the grid.
  const handleScrollerFocus = useCallback(
    (e: React.FocusEvent) => {
      if (e.target === e.currentTarget) {
        containerRef.current?.focus({ preventScroll: true });
      }
    },
    [containerRef],
  );
  const handleCellPointerDown = useCallback(
    (index: number) => {
      focus.setFocusedIndex(index);
      containerRef.current?.focus({ preventScroll: true });
    },
    [focus, containerRef],
  );
  // Screen readers follow the focused cell through `aria-activedescendant`, set here rather than
  // as a prop so a move does not render the grid; it is dropped while that cell is not rendered.
  const idPrefix = useId();
  const updateActiveDescendant = useCallback(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }
    const id = `${idPrefix}-${focus.getFocusedIndex()}`;
    if (showsGridRef.current && document.getElementById(id)) {
      container.setAttribute("aria-activedescendant", id);
    } else {
      container.removeAttribute("aria-activedescendant");
    }
  }, [focus, idPrefix, containerRef]);
  useEffect(() => focus.subscribe(updateActiveDescendant), [focus, updateActiveDescendant]);
  const reportVisibleRows = useCallback(
    (visible: { rowStartIndex: number; rowStopIndex: number }) => {
      focus.setVisibleRange(
        visible.rowStartIndex * columnCount,
        (visible.rowStopIndex + 1) * columnCount - 1,
      );
      updateActiveDescendant();
    },
    [focus, columnCount, updateActiveDescendant],
  );

  return {
    focus,
    idPrefix,
    isKeyboardInUseRef,
    setContainerFocused,
    handleScrollerFocus,
    handleCellPointerDown,
    reportVisibleRows,
  };
}
