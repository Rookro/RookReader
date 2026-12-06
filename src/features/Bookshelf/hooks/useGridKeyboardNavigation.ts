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
  /** A Shift move, after the focus moved from `from` (-1 when nothing was focused) to `to`. */
  onShiftMove: (from: number, to: number) => void;
  /** Ctrl+A, also with nothing focused. */
  onSelectAll: () => void;
  /** Delete on the focused item. */
  onDelete: (index: number) => void;
  /** The menu key or Shift+F10 on the focused item. */
  onOpenMenu: (index: number) => void;
  /** Any other key that is not only a modifier: the Shift range in progress ends. */
  onEndShiftRun: () => void;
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

/**
 * The book a Shift move extends the range to: the focused book, or on a series card the nearest
 * book from it toward the anchor.
 *
 * @param items - The grid items in display order.
 * @param focusIndex - The focused index.
 * @param anchorBookId - The book the range starts from.
 * @returns The book's id, or null when there is none or the anchor is not listed.
 */
export const shiftRangeEnd = (
  items: GridItem[],
  focusIndex: number,
  anchorBookId: number | null,
): number | null => {
  const focused = items[focusIndex];
  if (!focused) {
    return null;
  }
  if (focused.type === "book") {
    return focused.data.id;
  }
  const anchorIndex =
    anchorBookId === null
      ? -1
      : items.findIndex((item) => item.type === "book" && item.data.id === anchorBookId);
  if (anchorIndex === -1) {
    return null;
  }
  const step = anchorIndex < focusIndex ? -1 : 1;
  for (let i = focusIndex; i !== anchorIndex + step; i += step) {
    const item = items[i];
    if (item.type === "book") {
      return item.data.id;
    }
  }
  return null;
};

/** The plain move each Shift move makes. */
const SHIFT_MOVES: Partial<Record<GridAction, GridAction>> = {
  selectLeft: "left",
  selectRight: "right",
  selectUp: "up",
  selectDown: "down",
  selectFirst: "first",
  selectLast: "last",
  selectPageUp: "pageUp",
  selectPageDown: "pageDown",
};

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
  onShiftMove,
  onSelectAll,
  onDelete,
  onOpenMenu,
  onEndShiftRun,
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
      const shiftMove = action ? SHIFT_MOVES[action] : undefined;
      if (combo && !shiftMove) {
        onEndShiftRun();
      }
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
      if (action === "selectAll") {
        onSelectAll();
        return;
      }

      const focusedIndex = focus.getFocusedIndex();
      const next = moveTarget(shiftMove ?? action, focusedIndex, {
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
        if (shiftMove) {
          onShiftMove(focusedIndex, next);
        }
        return;
      }

      const item = items[focusedIndex];
      if (!item) {
        return;
      }
      if (action === "delete") {
        onDelete(focusedIndex);
      } else if (action === "menu") {
        onOpenMenu(focusedIndex);
      } else if (action === "open") {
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
      onShiftMove,
      onSelectAll,
      onDelete,
      onOpenMenu,
      onEndShiftRun,
    ],
  );

  return { handleKeyDown };
}
