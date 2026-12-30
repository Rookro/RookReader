import { memo, type PointerEvent } from "react";
import type { CellComponentProps } from "react-window";
import type { BookWithState, Tag } from "../../../domain/entities";
import { mouseButtonName } from "../../../input/combo";
import type { GridItem } from "../utils/BookshelfUtils";
import BookCard from "./BookCard";
import { useIsGridCellFocused } from "./GridFocusContext";
import SeriesCard from "./SeriesCard";
import type { CardSize } from "./TagDots";

export type { GridItem } from "../utils/BookshelfUtils";

/** Props for the BookGridCell component. */
export interface BookGridCellProps {
  /** The list of grid items to display. */
  items: GridItem[];
  /** The list of tags for books. */
  tags: Tag[];
  /** The size of the card. */
  size: CardSize;
  /** The number of columns in the grid. */
  columnCount: number;
  /** Whether to enable automatic horizontal scrolling for overflowing text. */
  enableAutoScroll: boolean;
  /** Callback for when a book is selected/clicked. */
  onBookClick?: (book: BookWithState, event: React.MouseEvent | React.KeyboardEvent) => void;
  /** Callback for when a book's selection mark is clicked. */
  onMarkClick?: (book: BookWithState, event: React.MouseEvent) => void;
  /** Callback for when a series is clicked. */
  onSeriesClick: (seriesId: number) => void;
  /** Called on a pointer press on the cell at `index`, so the grid moves its focus there. */
  onCellPointerDown: (index: number) => void;
  /** Horizontal offset (px) applied to each cell to center the grid. */
  horizontalOffset: number;
  /** The prefix of the cells' ids; a cell's id is `${idPrefix}-${index}`. */
  idPrefix: string;
}

/**
 * A component to render a single cell in the BookGrid.
 * It determines whether to render a SeriesCard or a BookCard.
 */
function BookGridCellInner({
  items,
  tags,
  columnCount,
  enableAutoScroll,
  onBookClick,
  onMarkClick,
  onSeriesClick,
  onCellPointerDown,
  columnIndex,
  rowIndex,
  size,
  style,
  horizontalOffset,
  idPrefix,
  ariaAttributes,
}: CellComponentProps<BookGridCellProps>) {
  const index = rowIndex * columnCount + columnIndex;
  const item = items[index];
  // Before the early return: hooks run on every render.
  const isFocused = useIsGridCellFocused(index);

  if (!item) {
    return null;
  }

  // Margin (not the container's padding) shifts the absolutely-positioned cell
  // to keep the grid centered while the scroll container stays full width.
  // Use a px string: BookCard/SeriesCard spread this into MUI's `sx`, where a
  // bare number would be multiplied by the theme spacing scale (×8px).
  const cellStyle = horizontalOffset ? { ...style, marginLeft: `${horizontalOffset}px` } : style;
  const cellAttributes = { ...ariaAttributes, id: `${idPrefix}-${index}` };
  // A bindable mouse button must not move the grid's focus.
  const onPointerDown = (e: PointerEvent) => {
    if (mouseButtonName(e.button) === null) {
      onCellPointerDown(index);
    }
  };

  if (item.type === "series") {
    return (
      <SeriesCard
        // As for a book below.
        key={item.data.id}
        series={item.data}
        books={item.books}
        matches={item.matches}
        size={size}
        enableAutoScroll={enableAutoScroll}
        onClick={onSeriesClick}
        style={cellStyle}
        isFocused={isFocused}
        onPointerDown={onPointerDown}
        cellAttributes={cellAttributes}
      />
    );
  }

  return (
    <BookCard
      // Another book in this cell starts anew, so no tooltip of the one before is left.
      key={item.data.id}
      book={item.data}
      tags={tags}
      size={size}
      enableAutoScroll={enableAutoScroll}
      onBookClick={onBookClick}
      onMarkClick={onMarkClick}
      style={cellStyle}
      isFocused={isFocused}
      onPointerDown={onPointerDown}
      cellAttributes={cellAttributes}
    />
  );
}

/**
 * Whether two items show the same entities. The grid rebuilds every wrapper when the books
 * change, but untouched books keep their references.
 */
function sameGridItem(a: GridItem | undefined, b: GridItem | undefined): boolean {
  if (a === b) {
    return true;
  }
  if (!a || !b || a.data !== b.data) {
    return false;
  }
  if (a.type === "book" || b.type === "book") {
    return a.type === b.type;
  }
  return (
    a.books.length === b.books.length &&
    a.books.every((book, i) => book === b.books[i]) &&
    // The card shows only their number.
    a.matches?.length === b.matches?.length
  );
}

/** Comparison function for memoization of BookGridCell. */
export function areEqual(
  prevProps: Readonly<CellComponentProps<BookGridCellProps>>,
  nextProps: Readonly<CellComponentProps<BookGridCellProps>>,
) {
  if (
    prevProps.columnIndex !== nextProps.columnIndex ||
    prevProps.rowIndex !== nextProps.rowIndex ||
    prevProps.columnCount !== nextProps.columnCount ||
    prevProps.size !== nextProps.size ||
    prevProps.tags !== nextProps.tags ||
    prevProps.enableAutoScroll !== nextProps.enableAutoScroll ||
    prevProps.horizontalOffset !== nextProps.horizontalOffset ||
    prevProps.onBookClick !== nextProps.onBookClick ||
    prevProps.onMarkClick !== nextProps.onMarkClick ||
    prevProps.onSeriesClick !== nextProps.onSeriesClick ||
    prevProps.onCellPointerDown !== nextProps.onCellPointerDown ||
    prevProps.idPrefix !== nextProps.idPrefix
  ) {
    return false;
  }

  const index = prevProps.rowIndex * prevProps.columnCount + prevProps.columnIndex;
  const prevItem = prevProps.items[index];
  const nextItem = nextProps.items[index];

  if (!sameGridItem(prevItem, nextItem)) {
    return false;
  }

  if (prevProps.style !== nextProps.style) {
    if (
      prevProps.style.transform !== nextProps.style.transform ||
      prevProps.style.width !== nextProps.style.width ||
      prevProps.style.height !== nextProps.style.height
    ) {
      return false;
    }
  }

  return true;
}

const MemoizedBookGridCell = memo(BookGridCellInner, areEqual);

/**
 * The BookGridCell component that wraps the memoized inner component.
 */
export default function BookGridCell(props: CellComponentProps<BookGridCellProps>) {
  return <MemoizedBookGridCell {...props} />;
}
