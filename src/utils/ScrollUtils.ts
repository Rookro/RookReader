/** What {@link initialScrollTop} needs to place a list's or grid's first frame. */
export interface InitialScrollTopParams {
  /** The index of the item to show, or -1 for none. */
  targetIndex: number;
  /** Items per row. Defaults to 1. */
  columnCount?: number;
  /** The height of a row, in pixels. */
  rowHeight: number;
  /** The number of rows. */
  rowCount: number;
  /** The height the rows are shown in, in pixels. */
  viewportHeight: number;
  /** The offset to restore. Defaults to 0. */
  saved?: number;
}

/**
 * Picks the offset a list or grid starts at: the saved one, unless the target item is not
 * fully visible there, in which case its row is centred, as react-window's "smart" alignment
 * would.
 *
 * @param params - The geometry, the target item's index and the saved offset.
 * @returns The vertical scroll offset, within the scrollable range.
 */
export const initialScrollTop = ({
  targetIndex,
  columnCount = 1,
  rowHeight,
  rowCount,
  viewportHeight,
  saved = 0,
}: InitialScrollTopParams): number => {
  const maxScroll = Math.max(0, rowCount * rowHeight - viewportHeight);
  const clamp = (offset: number) => Math.min(Math.max(offset, 0), maxScroll);
  const start = clamp(saved);
  if (targetIndex < 0) {
    return start;
  }
  const rowTop = Math.floor(targetIndex / columnCount) * rowHeight;
  if (rowTop >= start && rowTop + rowHeight <= start + viewportHeight) {
    return start;
  }
  return clamp(rowTop - (viewportHeight - rowHeight) / 2);
};
