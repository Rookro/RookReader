import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import type { GridImperativeAPI } from "react-window";
import type { BookWithState } from "../../../domain/entities";
import { useBookshelfKeyboard } from "../BookshelfKeyboardContext";
import type { GridItem } from "../utils/BookshelfUtils";
import { useFollowReadingBook } from "./useFollowReadingBook";
import { itemKey } from "./useGridKeyboardNavigation";
import type { GridLayout } from "./useGridLayout";
import { type GridScrollPosition, useGridScrollMemory } from "./useGridScrollMemory";
import { useReadingBookIndex } from "./useReadingBookIndex";
import { useRevealReadingBook } from "./useRevealReadingBook";
import { useScrollToReadingBook } from "./useScrollToReadingBook";

/** Options for {@link useGridVisit}. */
export interface GridVisitOptions {
  /** The items the grid lists. */
  items: GridItem[];
  /** The virtualized grid, once it has mounted. */
  grid: GridImperativeAPI | null;
  /** The grid's geometry. */
  layout: GridLayout;
  /** Whether this render renders the grid. */
  showsGrid: boolean;
  /** Identifies what the grid lists; a saved offset applies only to the same. */
  levelKey: string;
  /** The book open in the reader, or null if none. */
  readingBook: BookWithState | null;
  /** Whether the reader is opening a book, during which it has no reading book. */
  isReaderLoading: boolean;
  /** Where the grid was scrolled, kept across visits; omitted, nothing is remembered. */
  scrollMemory?: RefObject<GridScrollPosition | null>;
}

/** Where a visit to the bookshelf starts. */
export interface GridVisit {
  /**
   * Whether the visit goes to the reading book, which changed while away, rather than to the item
   * left; null until the reader has finished loading.
   */
  follow: boolean | null;
  /** The reading book's index, or -1 when it is not listed. */
  readingBookIndex: number;
  /** The index of the item the visit goes to, or -1 while there is none. */
  target: number;
  /** True until the user's first input, or a request for another item. */
  followingRef: RefObject<boolean>;
  /** Stops going to the target. Never changes. */
  stopFollowing: () => void;
  /** The offset the first grid of the visit starts at. */
  defaultScrollTop: number;
}

/**
 * Decides where one visit to the bookshelf (one mount of the grid) goes, opens the series and
 * scrolls there, and remembers the scroll position for the next visit.
 *
 * The item left is read from the visit memory, where `useGridFocusTarget` stores it.
 *
 * @param options - The items, the grid and its geometry, and the reading book.
 * @returns The item the visit goes to, and whether it still does.
 */
export function useGridVisit({
  items,
  grid,
  layout,
  showsGrid,
  levelKey,
  readingBook,
  isReaderLoading,
  scrollMemory,
}: GridVisitOptions): GridVisit {
  const { columnCount, rowHeight, rowCount, gridWidth, viewportHeight } = layout;
  const { visitMemory, onUserInput } = useBookshelfKeyboard();
  const ownScrollMemory = useRef<GridScrollPosition | null>(null);

  const follow = useFollowReadingBook(visitMemory, readingBook?.id ?? null, isReaderLoading);
  // The visit follows its target until the user's first key, pointer press or wheel: the focus,
  // and the reveal and scroll that may still be waiting for the reader.
  const followingRef = useRef(true);
  const [isFollowing, setIsFollowing] = useState(true);
  const stopFollowing = useCallback(() => {
    followingRef.current = false;
    setIsFollowing(false);
  }, []);
  useEffect(() => onUserInput(stopFollowing), [onUserInput, stopFollowing]);

  useRevealReadingBook(follow !== false && isFollowing);
  const readingBookIndex = useReadingBookIndex(readingBook, items);
  const restoredKey = visitMemory.current.focusedItemKey;
  const restoredIndex =
    restoredKey === null ? -1 : items.findIndex((item) => itemKey(item) === restoredKey);
  const { defaultScrollTop, alreadyScrolled } = useGridScrollMemory({
    memory: scrollMemory ?? ownScrollMemory,
    levelKey,
    element: grid?.element ?? null,
    showsGrid,
    targetIndex: follow === false ? restoredIndex : readingBookIndex,
    isReaderLoading,
    columnCount,
    rowHeight,
    rowCount,
    viewportHeight,
  });
  useScrollToReadingBook({
    grid,
    items,
    readingBook,
    readingBookIndex,
    columnCount,
    gridWidth,
    isReaderLoading,
    alreadyScrolled,
    enabled: follow !== false && isFollowing,
  });

  const target =
    follow === null
      ? -1
      : follow && readingBookIndex >= 0
        ? readingBookIndex
        : restoredIndex >= 0
          ? restoredIndex
          : items.length > 0
            ? 0
            : -1;

  return { follow, readingBookIndex, target, followingRef, stopFollowing, defaultScrollTop };
}
