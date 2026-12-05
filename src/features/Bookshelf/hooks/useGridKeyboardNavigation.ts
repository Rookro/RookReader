import { useCallback, useEffect } from "react";
import type { GridImperativeAPI } from "react-window";
import type { BookWithState } from "../../../domain/entities";
import { findAction } from "../../BookReader/input/bindings";
import { comboOf } from "../../BookReader/input/combo";
import { isComposing } from "../../BookReader/input/guards";
import type { GridFocusStore } from "../components/GridFocusContext";
import { GRID_BINDINGS, type GridAction, REPEATABLE_GRID_ACTIONS } from "../input/bindings";
import type { GridItem } from "../utils/BookshelfUtils";

/** Options for {@link useGridKeyboardNavigation}. */
export interface GridKeyboardNavigationOptions {
  /** The grid items in display order. */
  items: GridItem[];
  /** The number of columns, which is how far ArrowUp/ArrowDown move. */
  columnCount: number;
  /** Rows fully visible at once (at least 1); how far Page Up / Page Down move. */
  pageRows: number;
  /** The virtualized grid, scrolled to keep the focused cell in view; null until mounted. */
  grid: GridImperativeAPI | null;
  /** Where the focus lives; the cells read it themselves. */
  focus: GridFocusStore;
  /** Enter on a book: opens it, whatever the selection. */
  onOpenBook: (book: BookWithState) => void;
  /** Enter on a series: enters it. */
  onEnterSeries: (seriesId: number) => void;
  /** Space, Ctrl+Space or Ctrl+Enter on a book. */
  onToggleBook: (book: BookWithState) => void;
  /** Shift+Enter or Shift+Space on a book. */
  onRangeToBook: (book: BookWithState) => void;
  /** Esc; returns whether it did something (cleared the selection or left a series). */
  onEscape: () => boolean;
  /** Backspace, Alt+Left or Alt+Up; returns whether a series was open. */
  onLeaveSeries: () => boolean;
}

/**
 * Where Page Up / Page Down land: the same column, `pageRows` rows away, stopping at the first /
 * last row (the last row's last item when it is short). An index of -1 lands on 0.
 *
 * @param index - The focused index, or -1.
 * @param delta - 1 for Page Down, -1 for Page Up.
 * @param pageRows - Rows per page.
 * @param columnCount - The number of columns.
 * @param count - The number of items.
 * @returns The index to focus.
 */
export const pageTarget = (
  index: number,
  delta: 1 | -1,
  pageRows: number,
  columnCount: number,
  count: number,
): number => {
  if (index === -1) {
    return 0;
  }
  const target = index + delta * pageRows * columnCount;
  const column = index % columnCount;
  if (target < 0) {
    return column;
  }
  if (target > count - 1) {
    const lastRow = Math.floor((count - 1) / columnCount);
    return Math.min(lastRow * columnCount + column, count - 1);
  }
  return target;
};

/**
 * A stable key for a grid item, e.g. "book:12" or "series:3".
 *
 * @param item - A grid item.
 * @returns Its key.
 */
export const itemKey = (item: GridItem): string => `${item.type}:${item.data.id}`;

const moveTarget = (
  action: GridAction,
  index: number,
  { columnCount, pageRows, count }: { columnCount: number; pageRows: number; count: number },
): number | null => {
  switch (action) {
    case "right":
      return index === -1 ? 0 : Math.min(count - 1, index + 1);
    case "left":
      return index === -1 ? 0 : Math.max(0, index - 1);
    case "down":
      return index === -1 ? 0 : Math.min(count - 1, index + columnCount);
    case "up":
      return index === -1 ? 0 : Math.max(0, index - columnCount);
    case "first":
      return 0;
    case "last":
      return count - 1;
    case "pageDown":
      return pageTarget(index, 1, pageRows, columnCount, count);
    case "pageUp":
      return pageTarget(index, -1, pageRows, columnCount, count);
    default:
      return null;
  }
};

/**
 * Runs the grid's keys from `GRID_BINDINGS` while the grid container itself has focus: moves the
 * focus, opens, selects, and leaves a series.
 *
 * @param options - The items, the layout, the focus store and the callbacks.
 * @returns The key handler for the grid container.
 */
export function useGridKeyboardNavigation({
  items,
  columnCount,
  pageRows,
  grid,
  focus,
  onOpenBook,
  onEnterSeries,
  onToggleBook,
  onRangeToBook,
  onEscape,
  onLeaveSeries,
}: GridKeyboardNavigationOptions) {
  // A removed item leaves the focus at the same position.
  useEffect(() => {
    if (focus.getFocusedIndex() >= items.length) {
      focus.setFocusedIndex(items.length - 1);
    }
  }, [items.length, focus]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (isComposing(e.nativeEvent) || e.target !== e.currentTarget) {
        return;
      }
      const combo = comboOf(e.nativeEvent);
      const action = combo && findAction(combo, GRID_BINDINGS, { shiftFallback: false });
      if (!action) {
        return;
      }
      if (action === "escape") {
        if (!e.repeat && onEscape()) {
          e.preventDefault();
        }
        return;
      }
      e.preventDefault();
      if (e.repeat && !REPEATABLE_GRID_ACTIONS.has(action)) {
        return;
      }
      if (action === "leaveSeries") {
        onLeaveSeries();
        return;
      }

      const focusedIndex = focus.getFocusedIndex();
      const next = moveTarget(action, focusedIndex, {
        columnCount,
        pageRows,
        count: items.length,
      });
      if (next !== null) {
        if (items.length === 0) {
          return;
        }
        focus.setFocusedIndex(next);
        grid?.scrollToCell({
          rowIndex: Math.floor(next / columnCount),
          columnIndex: next % columnCount,
          rowAlign: "smart",
          columnAlign: "smart",
        });
        return;
      }

      const item = items[focusedIndex];
      if (!item) {
        return;
      }
      if (action === "open") {
        if (item.type === "book") {
          onOpenBook(item.data);
        } else {
          onEnterSeries(item.data.id);
        }
      } else if (item.type === "book") {
        if (action === "toggle") {
          onToggleBook(item.data);
        } else if (action === "range") {
          onRangeToBook(item.data);
        }
      }
    },
    [
      focus,
      items,
      columnCount,
      pageRows,
      grid,
      onOpenBook,
      onEnterSeries,
      onToggleBook,
      onRangeToBook,
      onEscape,
      onLeaveSeries,
    ],
  );

  return { handleKeyDown };
}
