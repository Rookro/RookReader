import { createContext, useCallback, useContext, useSyncExternalStore } from "react";

/** The bookshelf grid's keyboard focus, outside React so a move renders only two cells. */
export interface GridFocusStore {
  /** The focused item's index, or -1 when nothing is focused. */
  getFocusedIndex(): number;
  /** Notifies only when the index changes. */
  setFocusedIndex(index: number): void;
  /** Whether the ring is drawn: the keyboard is in use and the grid has DOM focus. */
  isRingShown(): boolean;
  setRingShown(shown: boolean): void;
  /** The item indexes react-window reports as visible (not overscan); everything counts as visible before the first report. */
  setVisibleRange(first: number, last: number): void;
  isVisible(index: number): boolean;
  subscribe(listener: () => void): () => void;
}

/** Creates a focus store with nothing focused and the ring hidden. */
export const createGridFocusStore = (): GridFocusStore => {
  let focusedIndex = -1;
  let ringShown = false;
  let visible = { first: 0, last: Number.POSITIVE_INFINITY };
  const listeners = new Set<() => void>();
  const notify = () => {
    for (const listener of listeners) listener();
  };
  return {
    getFocusedIndex: () => focusedIndex,
    setFocusedIndex: (index) => {
      if (index === focusedIndex) return;
      focusedIndex = index;
      notify();
    },
    isRingShown: () => ringShown,
    setRingShown: (shown) => {
      if (shown === ringShown) return;
      ringShown = shown;
      notify();
    },
    setVisibleRange: (first, last) => {
      if (first === visible.first && last === visible.last) return;
      visible = { first, last };
      notify();
    },
    isVisible: (index) => index >= visible.first && index <= visible.last,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
};

/** The focus store of the grid a cell belongs to. */
export const GridFocusContext = createContext<GridFocusStore | null>(null);

/**
 * Whether the cell at `index` draws the focus ring and shows its tooltip: focused, the ring shown,
 * and inside the visible range (an overscan cell scrolled out of sight is still mounted). A boolean
 * snapshot, so only cells whose answer changes render.
 *
 * @param index - The cell's item index.
 * @returns True while the cell shows the keyboard focus.
 */
export function useIsGridCellFocused(index: number): boolean {
  const store = useContext(GridFocusContext);
  if (!store) {
    throw new Error("useIsGridCellFocused must be used within a GridFocusContext provider");
  }
  const isFocused = useCallback(
    () => store.getFocusedIndex() === index && store.isRingShown() && store.isVisible(index),
    [store, index],
  );
  return useSyncExternalStore(store.subscribe, isFocused);
}
