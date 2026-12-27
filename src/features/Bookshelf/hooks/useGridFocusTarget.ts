import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { GridImperativeAPI } from "react-window";
import { type RootState, useAppDispatch, useAppStore } from "../../../store/store";
import { useBookshelfKeyboard } from "../BookshelfKeyboardContext";
import type { GridFocusStore } from "../components/GridFocusContext";
import { setSelectedSeriesId } from "../seriesSlice";
import type { GridItem } from "../utils/BookshelfUtils";
import { itemKey } from "./useGridKeyboardNavigation";
import type { GridVisit } from "./useGridVisit";

/** Options for {@link useGridFocusTarget}. */
export interface GridFocusTargetOptions {
  /** The element that has the DOM focus for the whole grid. */
  containerRef: RefObject<HTMLElement | null>;
  /** The virtualized grid, once it has mounted. */
  grid: GridImperativeAPI | null;
  /** The items the grid lists. */
  items: GridItem[];
  /** The items of the last commit. */
  itemsRef: RefObject<GridItem[]>;
  /** The number of columns in the grid. */
  columnCount: number;
  /** The status of the books. */
  status: RootState["collection"]["status"];
  /** Whether the books in the store belong to the selected collection. */
  booksAreCurrent: boolean;
  /** The open series, or null at the top level. */
  seriesId: number | null;
  /** The grid's focus. */
  focus: GridFocusStore;
  /** Whether the keyboard, not the pointer, is in use. */
  isKeyboardInUseRef: RefObject<boolean>;
  /** Where the visit to the bookshelf starts. */
  visit: Pick<
    GridVisit,
    "follow" | "readingBookIndex" | "target" | "followingRef" | "stopFollowing"
  >;
}

/**
 * Moves the grid's focus where it belongs: on entry, into and out of a series, and to an item asked
 * for by key. Registers the grid as an area of the bookshelf, and stores the item left in the visit
 * memory, where `useGridVisit` reads it on the next visit.
 *
 * Called after `useGridFocusRing`: these effects move the focus, and the ring's effects must have
 * taken over the state of the render by then.
 *
 * @param options - The items, the grid, its focus and the visit.
 * @returns `scrollToIndex`, which scrolls the cell at an index into view, if any.
 */
export function useGridFocusTarget({
  containerRef,
  grid,
  items,
  itemsRef,
  columnCount,
  status,
  booksAreCurrent,
  seriesId,
  focus,
  isKeyboardInUseRef,
  visit,
}: GridFocusTargetOptions): { scrollToIndex: (index: number) => void } {
  const { follow, readingBookIndex, target, followingRef, stopFollowing } = visit;
  const dispatch = useAppDispatch();
  const store = useAppStore();
  const { registerArea, visitMemory, onUserInput } = useBookshelfKeyboard();

  // A focus request by key (`focusItem`) decides where the focus goes while it is pending.
  const [focusRequest, setFocusRequest] = useState<{ key: string; seriesFixed: boolean } | null>(
    null,
  );
  const requestPendingRef = useRef(false);
  const pendingFocus = useRef<{ key: string } | { index: number } | null>(null);
  useEffect(
    () =>
      onUserInput(() => {
        // The user moved on: a request still waiting for books must not take the focus back.
        if (requestPendingRef.current) {
          requestPendingRef.current = false;
          setFocusRequest(null);
        }
      }),
    [onUserInput],
  );

  // Scrolls the cell at `index` into view, if any.
  const scrollToIndex = useCallback(
    (index: number) => {
      if (index < 0) {
        return;
      }
      grid?.scrollToCell({
        rowIndex: Math.floor(index / columnCount),
        columnIndex: index % columnCount,
        rowAlign: "smart",
        columnAlign: "smart",
      });
    },
    [grid, columnCount],
  );

  const scrollToIndexRef = useRef(scrollToIndex);
  useLayoutEffect(() => {
    scrollToIndexRef.current = scrollToIndex;
  });

  useLayoutEffect(
    () =>
      registerArea("grid", {
        root: () => containerRef.current,
        focus: (index) => {
          if (index !== undefined) {
            focus.setFocusedIndex(index);
          } else if (focus.getFocusedIndex() === -1 && itemsRef.current.length > 0) {
            focus.setFocusedIndex(0);
          }
          containerRef.current?.focus();
          // After a mouse action the grid stays where the user scrolled it.
          if (isKeyboardInUseRef.current) {
            scrollToIndexRef.current(focus.getFocusedIndex());
          }
        },
        focusItem: (key) => {
          // A request is a user action: the entry's follow must not undo it.
          stopFollowing();
          pendingFocus.current = null;
          requestPendingRef.current = true;
          setFocusRequest({ key, seriesFixed: false });
        },
      }),
    [registerArea, focus, isKeyboardInUseRef, stopFollowing, containerRef, itemsRef],
  );

  useLayoutEffect(() => {
    if (!followingRef.current || target < 0) {
      return;
    }
    focus.setFocusedIndex(target);
    // The saved offset may not show the item left (or the first item, when the reading book is
    // not listed); "smart" leaves a visible one alone.
    if (follow === false || readingBookIndex < 0) {
      scrollToIndex(target);
    }
  }, [target, follow, readingBookIndex, followingRef, focus, scrollToIndex]);

  // DOM focus goes to the grid on entry, by key or by mouse; only the ring depends on the keyboard.
  // Before the first paint, so a keyboard entry paints with the ring at once.
  useLayoutEffect(() => {
    containerRef.current?.focus({ preventScroll: true });
  }, [containerRef]);

  // The item left is remembered for the next visit. Read at unmount, so a re-sort is honoured;
  // nothing focused (still loading, or empty) keeps the previous one.
  useEffect(
    () => () => {
      const item = itemsRef.current[focus.getFocusedIndex()];
      if (item) {
        visitMemory.current.focusedItemKey = itemKey(item);
      }
    },
    [focus, visitMemory, itemsRef],
  );

  // Entering a series focuses its first volume; leaving one focuses its card.
  const previousSeriesId = useRef(seriesId);
  useLayoutEffect(() => {
    const previous = previousSeriesId.current;
    previousSeriesId.current = seriesId;
    // A focus request by key decides where the focus goes.
    if (previous === seriesId || requestPendingRef.current) {
      return;
    }
    pendingFocus.current = seriesId === null ? { key: `series:${previous}` } : { index: 0 };
  }, [seriesId]);
  // A focus request by key waits for the selected collection's books, then for the item.
  useLayoutEffect(() => {
    if (!focusRequest) {
      return;
    }
    const done = () => {
      requestPendingRef.current = false;
      setFocusRequest(null);
    };
    if (status === "failed") {
      containerRef.current?.focus({ preventScroll: true });
      done();
      return;
    }
    if (!booksAreCurrent) {
      return;
    }
    const index = items.findIndex((item) => itemKey(item) === focusRequest.key);
    if (index >= 0) {
      if (!grid) {
        return;
      }
      focus.setFocusedIndex(index);
      containerRef.current?.focus({ preventScroll: true });
      scrollToIndex(index);
      done();
      return;
    }
    // The series comes from the loaded books once: the reader's copy may be stale, and a book
    // gone from the library has no series to open.
    if (!focusRequest.seriesFixed) {
      const book = store
        .getState()
        .collection.books.find((b) => `book:${b.id}` === focusRequest.key);
      const wanted = book?.seriesId ?? null;
      if (wanted !== seriesId) {
        setFocusRequest({ ...focusRequest, seriesFixed: true });
        dispatch(setSelectedSeriesId(wanted));
        return;
      }
    }
    if (items.length > 0) {
      if (!grid) {
        return;
      }
      focus.setFocusedIndex(0);
      containerRef.current?.focus({ preventScroll: true });
      scrollToIndex(0);
    } else {
      containerRef.current?.focus({ preventScroll: true });
    }
    done();
  }, [
    focusRequest,
    status,
    booksAreCurrent,
    items,
    grid,
    focus,
    scrollToIndex,
    seriesId,
    store,
    dispatch,
    containerRef,
  ]);
  useLayoutEffect(() => {
    const pending = pendingFocus.current;
    if (requestPendingRef.current) {
      pendingFocus.current = null;
      return;
    }
    // Waits for the grid too: leaving a series that showed nothing mounts it a render later.
    if (!pending || items.length === 0 || !grid) {
      return;
    }
    pendingFocus.current = null;
    // While following, the target owns the focus (the reveal also changes the series).
    if (followingRef.current) {
      return;
    }
    const index =
      "index" in pending ? pending.index : items.findIndex((item) => itemKey(item) === pending.key);
    if (index >= 0) {
      focus.setFocusedIndex(index);
      scrollToIndex(index);
    }
  }, [items, grid, focus, scrollToIndex, followingRef]);

  return { scrollToIndex };
}
