import { type RefObject, useCallback, useEffect, useLayoutEffect, useReducer, useRef } from "react";
import type { GridImperativeAPI } from "react-window";
import { type RootState, useAppDispatch, useAppStore } from "../../../store/store";
import { useBookshelfKeyboard } from "../BookshelfKeyboardContext";
import type { GridFocusStore } from "../components/GridFocusContext";
import {
  nextPendingFocusStep,
  PENDING_FOCUS_RULES,
  type PendingFocus,
  type PendingFocusEvent,
} from "../pendingFocus";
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
  /** The selected collection, or null for all books. */
  collectionId: number | null;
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
 * Called after `useGridFocusRing`: these effects move the focus, and by then the ring must know
 * whether this render shows the grid and whether the keyboard is in use.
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
  collectionId,
  seriesId,
  focus,
  isKeyboardInUseRef,
  visit,
}: GridFocusTargetOptions): { scrollToIndex: (index: number) => void } {
  const { follow, readingBookIndex, target, followingRef, stopFollowing } = visit;
  const dispatch = useAppDispatch();
  const store = useAppStore();
  const { registerArea, visitMemory, onUserInput } = useBookshelfKeyboard();

  // Where the focus goes next, until the grid can show it. A ref: setting it must not render the
  // grid. What drops it is in PENDING_FOCUS_RULES.
  const pendingRef = useRef<PendingFocus | null>(null);
  const dropPendingOn = useCallback((event: PendingFocusEvent) => {
    if (pendingRef.current && PENDING_FOCUS_RULES[pendingRef.current.kind].droppedBy[event]) {
      pendingRef.current = null;
    }
  }, []);
  useEffect(() => onUserInput(() => dropPendingOn("userInput")), [onUserInput, dropPendingOn]);
  // A request comes from outside a render, and nothing else may have changed.
  const [, renderForRequest] = useReducer((count: number) => count + 1, 0);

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
          pendingRef.current = { kind: "item", key, isSeriesChecked: false };
          renderForRequest();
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

  // Entering a series focuses its first volume; leaving one focuses its card. A new collection
  // closes the series too, but starts at its top.
  const previous = useRef({ collectionId, seriesId });
  useLayoutEffect(() => {
    const { collectionId: previousCollectionId, seriesId: previousSeriesId } = previous.current;
    previous.current = { collectionId, seriesId };
    if (previousCollectionId !== collectionId) {
      dropPendingOn("collectionChange");
    } else if (previousSeriesId !== seriesId) {
      dropPendingOn("seriesChange");
      // While following, the visit's target owns the focus (the reveal also changes the series).
      if (!pendingRef.current && !followingRef.current) {
        pendingRef.current =
          previousSeriesId !== null && seriesId === null
            ? { kind: "seriesCard", seriesId: previousSeriesId }
            : { kind: "firstVolume" };
      }
    }
  }, [collectionId, seriesId, dropPendingOn, followingRef]);

  // After every commit, since anything may be what the target waits for.
  useLayoutEffect(() => {
    const pending = pendingRef.current;
    if (!pending) {
      return;
    }
    const step = nextPendingFocusStep(pending, {
      items,
      hasGrid: Boolean(grid?.element),
      status,
      booksAreCurrent,
      seriesId,
      getBooks: () => store.getState().collection.books,
    });
    if (step.type === "wait") {
      return;
    }
    if (step.type === "changeSeries") {
      pendingRef.current = step.next;
      dispatch(setSelectedSeriesId(step.seriesId));
      return;
    }
    pendingRef.current = null;
    if (step.index !== null) {
      focus.setFocusedIndex(step.index);
    }
    if (PENDING_FOCUS_RULES[pending.kind].takesDomFocus) {
      containerRef.current?.focus({ preventScroll: true });
    }
    if (step.index !== null) {
      scrollToIndex(step.index);
    }
  });

  return { scrollToIndex };
}
