import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";
import { initialScrollTop } from "../utils/BookshelfUtils";

/** Where the grid was scrolled to, and in which list. */
export interface GridScrollPosition {
  /** Identifies what the grid listed and at which row height. */
  levelKey: string;
  /** The vertical scroll offset, in pixels. */
  scrollTop: number;
}

/** Options for {@link useGridScrollMemory}. */
export interface GridScrollMemoryOptions {
  /** Kept by the bookshelf across visits; written when the grid unmounts. */
  memory: RefObject<GridScrollPosition | null>;
  /** Identifies what the grid lists now. */
  levelKey: string;
  /** The grid's scroll element, once the grid has mounted. */
  element: HTMLElement | null;
  /** Whether this render renders the grid. */
  showsGrid: boolean;
  /** The reading book's index in the grid items, or -1 when it is not listed. */
  readingBookIndex: number;
  /** Whether the reader is opening a book, during which it has no reading book. */
  isReaderLoading: boolean;
  /** The number of columns in the grid. */
  columnCount: number;
  /** The height of a row, in pixels. */
  rowHeight: number;
  /** The number of rows. */
  rowCount: number;
  /** The height the rows are shown in, in pixels. */
  viewportHeight: number;
}

/** What the first grid of a visit starts with. */
export interface GridStart {
  /** The offset to give the grid as `defaultScrollTop`; 0 after the first grid mounted. */
  defaultScrollTop: number;
  /** Whether that offset already brought the reading book into view. */
  alreadyScrolled: boolean;
}

/**
 * Remembers where the grid was scrolled between visits to the bookshelf, and picks the offset
 * the first grid of a visit starts at.
 *
 * Only the first grid of a visit restores the memory: react-window applies `defaultScrollTop`
 * on every mount, and a grid remounted within the visit (after a collection switch, say)
 * starts at the top.
 *
 * @param options - The memory, the list shown, the grid element and the grid's geometry.
 * @returns The first grid's start.
 */
export function useGridScrollMemory({
  memory,
  levelKey,
  element,
  showsGrid,
  readingBookIndex,
  isReaderLoading,
  columnCount,
  rowHeight,
  rowCount,
  viewportHeight,
}: GridScrollMemoryOptions): GridStart {
  const firstGridMounted = useRef(false);
  const start = useRef<{ offset: number; targetedReadingBook: boolean } | null>(null);
  const lastScroll = useRef<GridScrollPosition | null>(null);

  // Computed in render because react-window reads it on its first render; the same inputs
  // give the same result, so a repeated render is harmless.
  if (showsGrid && !firstGridMounted.current) {
    const saved = memory.current?.levelKey === levelKey ? memory.current.scrollTop : 0;
    start.current = {
      offset: initialScrollTop({
        readingBookIndex,
        columnCount,
        rowHeight,
        rowCount,
        viewportHeight,
        saved,
      }),
      targetedReadingBook: readingBookIndex >= 0 && !isReaderLoading,
    };
  }

  // react-window has applied the offset by the time its handle exposes the element.
  useLayoutEffect(() => {
    if (element) {
      firstGridMounted.current = true;
    }
  }, [element]);

  useLayoutEffect(() => {
    if (!element) {
      if (lastScroll.current) {
        lastScroll.current = { levelKey, scrollTop: 0 };
      }
      return;
    }
    const record = () => {
      lastScroll.current = { levelKey, scrollTop: element.scrollTop };
    };
    record();
    element.addEventListener("scroll", record, { passive: true });
    return () => element.removeEventListener("scroll", record);
  }, [element, levelKey]);

  // The element is already detached when this runs, so the offset comes from the listener.
  useEffect(
    () => () => {
      if (lastScroll.current) {
        memory.current = lastScroll.current;
      }
    },
    [memory],
  );

  return {
    defaultScrollTop: showsGrid && !firstGridMounted.current ? (start.current?.offset ?? 0) : 0,
    alreadyScrolled: start.current?.targetedReadingBook ?? false,
  };
}
