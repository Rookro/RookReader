/** Bounding rectangle measurements for a rendered bookshelf card. */
export interface CardRect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** DOM geometry snapshot used to verify the bookshelf grid finished multi-column layout. */
export interface BookshelfLayoutSnapshot {
  readonly rootWidth: number;
  readonly gridWidth: number;
  readonly cardRects: readonly CardRect[];
}

/**
 * Checks whether the bookshelf grid has expanded beside the sidebar and laid out all expected
 * top-level cards side-by-side in a single horizontal row (not stacked in the initial 1-column
 * `containerWidth === 0` layout).
 *
 * @param snapshot - Current DOM geometry of the bookshelf view.
 * @param expectedCardCount - Number of top-level cards expected in the first row.
 * @returns `true` when the grid pane and cards have settled into the multi-column row layout.
 */
export function isBookshelfGridLaidOut(
  snapshot: BookshelfLayoutSnapshot,
  expectedCardCount: number,
): boolean {
  const { rootWidth, gridWidth, cardRects } = snapshot;
  if (rootWidth <= 0 || gridWidth < rootWidth * 0.7) {
    return false;
  }
  if (cardRects.length < expectedCardCount || cardRects.length === 0) {
    return false;
  }
  if (!cardRects.every((rect) => rect.width > 0 && rect.height > 0)) {
    return false;
  }

  const baseTop = cardRects[0].top;
  if (!cardRects.every((rect) => Math.abs(rect.top - baseTop) <= 2)) {
    return false;
  }

  const minColumnGap = cardRects[0].width * 0.5;
  const sortedLefts = cardRects.map((rect) => rect.left).sort((a, b) => a - b);
  for (let i = 1; i < sortedLefts.length; i++) {
    if (sortedLefts[i] - sortedLefts[i - 1] < minColumnGap) {
      return false;
    }
  }

  return true;
}
