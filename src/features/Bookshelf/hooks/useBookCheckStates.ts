import { error as logError } from "@tauri-apps/plugin-log";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  applyCheckStates,
  type CheckState,
  initialCheckStates,
  nextCheckState,
} from "../utils/checkSelection";

/** Parameters for {@link useBookCheckStates} when the books' items are already in memory. */
export interface SyncBookCheckStatesParams {
  /** Whether the dialog is open; states reset each time it opens. */
  open: boolean;
  /** Current item IDs keyed by book ID (must be memoized by the caller while open). */
  itemsByBook: Map<number, number[]>;
  /** The items the dialog lists. */
  ids: number[];
}

/** Parameters for {@link useBookCheckStates} when the books' items are loaded in one batch call. */
export interface AsyncBookCheckStatesParams {
  /** Whether the dialog is open; the books' items are loaded each time it opens. */
  open: boolean;
  /** The books the dialog edits. */
  bookIds: number[];
  /** The items the dialog lists. */
  ids: number[];
  /** Loads the item IDs for all edited books in a single batch call. */
  loadBatch: (bookIds: number[]) => Promise<Map<number, number[]>>;
  /** The message logged with the error when loading fails. */
  loadErrorMessage: string;
}

/** Parameters for {@link useBookCheckStates}. */
export type UseBookCheckStatesParams = SyncBookCheckStatesParams | AsyncBookCheckStatesParams;

/** The check states of a dialog that sets items (tags, collections, …) on books. */
export interface BookCheckStates {
  /** Returns an item's state. */
  stateOf: (id: number) => CheckState;
  /** Moves an item to its next state. */
  toggle: (id: number) => void;
  /**
   * The books whose items change, with their new item ids, or null while loading, after
   * a failed load, or when no books are being edited: saving without every book's items
   * would overwrite items the dialog never saw.
   */
  changes: { bookId: number; ids: number[] }[] | null;
}

function buildSyncState(open: boolean, itemsByBook: Map<number, number[]>, ids: number[]) {
  if (!open || itemsByBook.size === 0) {
    return {
      idsPerBook: null as Map<number, number[]> | null,
      initialStates: new Map<number, CheckState>(),
      states: new Map<number, CheckState>(),
    };
  }
  const initial = initialCheckStates([...itemsByBook.values()], ids);
  return {
    idsPerBook: itemsByBook,
    initialStates: initial,
    states: initial,
  };
}

/**
 * Tracks which listed items the edited books have, as checked, mixed or unchecked states.
 *
 * @param params - The books, the listed items and either in-memory items or an async batch loader.
 * @returns The states, a toggle, and the changes to save.
 */
export function useBookCheckStates(params: UseBookCheckStatesParams): BookCheckStates {
  const isSync = "itemsByBook" in params;
  const syncItems = isSync ? params.itemsByBook : undefined;
  const asyncBookIds = isSync ? undefined : params.bookIds;
  const asyncLoadBatch = isSync ? undefined : params.loadBatch;
  const asyncLoadErrorMessage = isSync ? undefined : params.loadErrorMessage;

  const [idsPerBook, setIdsPerBook] = useState<Map<number, number[]> | null>(() =>
    syncItems ? buildSyncState(params.open, syncItems, params.ids).idsPerBook : null,
  );
  const [initialStates, setInitialStates] = useState<Map<number, CheckState>>(() =>
    syncItems ? buildSyncState(params.open, syncItems, params.ids).initialStates : new Map(),
  );
  const [states, setStates] = useState<Map<number, CheckState>>(() =>
    syncItems ? buildSyncState(params.open, syncItems, params.ids).states : new Map(),
  );
  const [prevSync, setPrevSync] = useState<{
    open: boolean;
    itemsByBook: Map<number, number[]>;
  } | null>(() => (syncItems ? { open: params.open, itemsByBook: syncItems } : null));

  // Synchronously reset state when opening or switching books in sync mode (no null-changes frame).
  if (
    syncItems &&
    (prevSync === null || prevSync.open !== params.open || prevSync.itemsByBook !== syncItems)
  ) {
    const next = buildSyncState(params.open, syncItems, params.ids);
    setPrevSync({ open: params.open, itemsByBook: syncItems });
    setIdsPerBook(next.idsPerBook);
    setInitialStates(next.initialStates);
    setStates(next.states);
  }

  // The item list only seeds the states; an item created while the dialog is open starts
  // unchecked rather than reloading every book's items.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reload only when the books change.
  useEffect(() => {
    if (isSync || !asyncBookIds || !asyncLoadBatch) {
      return;
    }
    if (!params.open) {
      return;
    }
    setIdsPerBook(null);
    setInitialStates(new Map());
    setStates(new Map());
    if (asyncBookIds.length === 0) {
      return;
    }
    let stale = false;
    asyncLoadBatch(asyncBookIds)
      .then((loadedMap) => {
        if (stale) return;
        const perBook = new Map(
          asyncBookIds.map((bookId) => [bookId, loadedMap.get(bookId) ?? []]),
        );
        const initial = initialCheckStates([...perBook.values()], params.ids);
        setIdsPerBook(perBook);
        setInitialStates(initial);
        setStates(initial);
      })
      .catch((e) => {
        logError(`${asyncLoadErrorMessage}: ${e}`);
      });
    return () => {
      // Ignore a late response after the dialog reopened for other books.
      stale = true;
    };
  }, [isSync, params.open, asyncBookIds]);

  const stateOf = useCallback((id: number) => states.get(id) ?? "unchecked", [states]);

  const toggle = useCallback(
    (id: number) => {
      setStates((current) =>
        new Map(current).set(
          id,
          nextCheckState(current.get(id) ?? "unchecked", initialStates.get(id) ?? "unchecked"),
        ),
      );
    },
    [initialStates],
  );

  const changes = useMemo(
    () => (idsPerBook === null ? null : applyCheckStates(idsPerBook, states)),
    [idsPerBook, states],
  );

  return { stateOf, toggle, changes };
}
