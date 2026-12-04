import { createContext, useCallback, useContext, useSyncExternalStore } from "react";

/** The bookshelf grid's keyboard focus, outside React so a move renders only two cells. */
export interface GridFocusStore {
  /** The focused item's index, or -1 when nothing is focused. */
  getFocusedIndex(): number;
  /** Notifies only when the index changes. */
  setFocusedIndex(index: number): void;
  subscribe(listener: () => void): () => void;
}

/** Creates a focus store with nothing focused. */
export const createGridFocusStore = (): GridFocusStore => {
  let focusedIndex = -1;
  const listeners = new Set<() => void>();
  return {
    getFocusedIndex: () => focusedIndex,
    setFocusedIndex: (index) => {
      if (index === focusedIndex) return;
      focusedIndex = index;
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

/** The focus store of the grid a cell belongs to. */
export const GridFocusContext = createContext<GridFocusStore | null>(null);

/**
 * Whether the cell at `index` has the keyboard focus. Only a cell whose answer changes renders.
 *
 * @param index - The cell's item index.
 * @returns True while the cell is focused.
 */
export function useIsGridCellFocused(index: number): boolean {
  const store = useContext(GridFocusContext);
  if (!store) {
    throw new Error("useIsGridCellFocused must be used within a GridFocusContext provider");
  }
  const isFocused = useCallback(() => store.getFocusedIndex() === index, [store, index]);
  return useSyncExternalStore(store.subscribe, isFocused);
}
