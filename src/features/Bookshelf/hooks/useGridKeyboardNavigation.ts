import { useCallback, useEffect } from "react";
import type { GridImperativeAPI } from "react-window";
import type { BookWithState } from "../../../domain/entities";
import type { GridFocusStore } from "../components/GridFocusContext";
import type { GridItem } from "../utils/BookshelfUtils";

/** Options for {@link useGridKeyboardNavigation}. */
export interface GridKeyboardNavigationOptions {
  /** The grid items in display order. */
  items: GridItem[];
  /** The number of columns, which is how far ArrowUp/ArrowDown move. */
  columnCount: number;
  /** The virtualized grid, scrolled to keep the focused cell in view; null until mounted. */
  grid: GridImperativeAPI | null;
  /** Where the focus lives; the cells read it themselves. */
  focus: GridFocusStore;
  /** Called when Enter or Space is pressed on a focused book. */
  onBookActivate: (book: BookWithState, e: React.KeyboardEvent) => void;
  /** Called when Enter or Space is pressed on a focused series. */
  onSeriesActivate: (seriesId: number) => void;
}

/**
 * Moves a keyboard focus through the grid with the arrow, Home and End keys, and
 * activates the focused item with Enter or Space.
 *
 * @param options - The items, the column count, the focus store and the activation callbacks.
 * @returns The key handler for the grid.
 */
export function useGridKeyboardNavigation({
  items,
  columnCount,
  grid,
  focus,
  onBookActivate,
  onSeriesActivate,
}: GridKeyboardNavigationOptions) {
  // Keep the keyboard focus in range when the filtered list shrinks (e.g. typing
  // into the search box), so Enter/Space can't dereference a stale index.
  useEffect(() => {
    if (focus.getFocusedIndex() >= items.length) focus.setFocusedIndex(-1);
  }, [items.length, focus]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (items.length === 0) return;
      const focusedIndex = focus.getFocusedIndex();

      let nextIndex = focusedIndex;
      if (e.key === "ArrowRight") {
        nextIndex = focusedIndex === -1 ? 0 : Math.min(items.length - 1, focusedIndex + 1);
      } else if (e.key === "ArrowLeft") {
        nextIndex = focusedIndex === -1 ? 0 : Math.max(0, focusedIndex - 1);
      } else if (e.key === "ArrowDown") {
        nextIndex =
          focusedIndex === -1 ? 0 : Math.min(items.length - 1, focusedIndex + columnCount);
      } else if (e.key === "ArrowUp") {
        nextIndex = focusedIndex === -1 ? 0 : Math.max(0, focusedIndex - columnCount);
      } else if (e.key === "Home") {
        nextIndex = 0;
      } else if (e.key === "End") {
        nextIndex = items.length - 1;
      } else if (e.key === "Enter" || e.key === " ") {
        const item = items[focusedIndex];
        if (focusedIndex >= 0 && item) {
          e.preventDefault();
          if (item.type === "book") {
            onBookActivate(item.data, e);
          } else {
            onSeriesActivate(item.data.id);
          }
        }
        return;
      } else {
        return;
      }

      e.preventDefault();
      focus.setFocusedIndex(nextIndex);
      grid?.scrollToCell({
        rowIndex: Math.floor(nextIndex / columnCount),
        columnIndex: nextIndex % columnCount,
        rowAlign: "smart",
        columnAlign: "smart",
      });
    },
    [focus, items, columnCount, grid, onBookActivate, onSeriesActivate],
  );

  return { handleKeyDown };
}
