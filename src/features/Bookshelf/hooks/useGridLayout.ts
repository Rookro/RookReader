import { useTheme } from "@mui/material";
import type { RefObject } from "react";
import { useElementSize } from "../../../hooks/useElementSize";

/** Space below the last row, so the floating buttons and the action bar do not cover it. */
export const GRID_BOTTOM_PADDING = 60;

const GRID_SIZES = [
  { width: 140, height: 220 },
  { width: 190, height: 300 },
  { width: 240, height: 380 },
];

/** Options for {@link useGridLayout}. */
export interface GridLayoutOptions {
  /** The element the grid fills. */
  containerRef: RefObject<HTMLElement | null>;
  /** Whether the enclosing pane layout has finished sizing the container. */
  isLayoutReady: boolean;
  /** The setting's value: 0 small, 1 medium, 2 large. */
  gridSize: number;
  /** The number of items the grid lists. */
  itemCount: number;
}

/** The grid's geometry, in pixels, rows and columns. */
export interface GridLayout {
  /** Whether the container has been measured, so the other values are real. */
  isGridReady: boolean;
  /** The width of a cell. */
  columnWidth: number;
  /** The height of a cell. */
  rowHeight: number;
  /** The number of columns; at least 1. */
  columnCount: number;
  /** The number of rows; 0 without items. */
  rowCount: number;
  /** The width the cells can use, without the scrollbar. */
  gridWidth: number;
  /** The height the rows are shown in, without the padding below them. */
  viewportHeight: number;
  /** What each cell is moved to the right by, so the columns are centered. */
  horizontalOffset: number;
  /** The number of rows a page key moves by. */
  pageRows: number;
}

/**
 * Measures the grid's container and lays the cells out in it.
 *
 * @param options - The container, the size setting and the number of items.
 * @returns The grid's geometry.
 */
export function useGridLayout({
  containerRef,
  isLayoutReady,
  gridSize,
  itemCount,
}: GridLayoutOptions): GridLayout {
  const theme = useTheme();
  const { width: containerWidth, height: containerHeight } = useElementSize(
    containerRef,
    100,
    isLayoutReady,
  );
  // react-window measures its content box, which the bottom padding is not part of.
  const viewportHeight = Math.max(containerHeight - GRID_BOTTOM_PADDING, 0);
  const { width: columnWidth, height: rowHeight } = GRID_SIZES[gridSize];
  const gridWidth = Math.max(containerWidth - theme.customScrollbar.width, 0);
  const columnCount = gridWidth > 0 ? Math.max(1, Math.floor(gridWidth / columnWidth)) : 1;

  return {
    isGridReady: isLayoutReady && containerWidth > 0 && viewportHeight > 0,
    columnWidth,
    rowHeight,
    columnCount,
    rowCount: itemCount === 0 ? 0 : Math.ceil(itemCount / columnCount),
    gridWidth,
    viewportHeight,
    // Applied per cell (via the cell style) rather than as padding/margin on the Grid, because
    // react-window's cells are absolutely positioned and the scroll container must stay full
    // width so the wheel scrolls everywhere, including the empty side strips.
    horizontalOffset: Math.max((gridWidth - columnWidth * columnCount) / 2, 0),
    pageRows: Math.max(1, Math.floor(viewportHeight / rowHeight)),
  };
}
