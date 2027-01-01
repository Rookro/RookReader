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
  /** Whether the last load of the books' items failed; false again once the next one starts. */
  loadFailed: boolean;
}

interface InternalCheckState {
  idsPerBook: Map<number, number[]> | null;
  initialStates: Map<number, CheckState>;
  states: Map<number, CheckState>;
}

const emptyCheckState = (): InternalCheckState => ({
  idsPerBook: null,
  initialStates: new Map(),
  states: new Map(),
});

function buildSyncState(itemsByBook: Map<number, number[]>, ids: number[]): InternalCheckState {
  if (itemsByBook.size === 0) {
    return emptyCheckState();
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

  const [checkState, setCheckState] = useState<InternalCheckState>(() =>
    syncItems && params.open ? buildSyncState(syncItems, params.ids) : emptyCheckState(),
  );
  const [loadFailed, setLoadFailed] = useState(false);
  const [prevSync, setPrevSync] = useState<{
    open: boolean;
    itemsByBook: Map<number, number[]>;
  } | null>(() => (syncItems ? { open: params.open, itemsByBook: syncItems } : null));

  // Synchronously reset state when opening or switching books in sync mode (no null-changes frame).
  // Closing leaves the prior state intact so buttons do not flash disabled during exit transitions.
  if (
    syncItems &&
    (prevSync === null || prevSync.open !== params.open || prevSync.itemsByBook !== syncItems)
  ) {
    setPrevSync({ open: params.open, itemsByBook: syncItems });
    if (params.open) {
      setCheckState(buildSyncState(syncItems, params.ids));
    }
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
    setCheckState(emptyCheckState());
    setLoadFailed(false);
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
        setCheckState({
          idsPerBook: perBook,
          initialStates: initial,
          states: initial,
        });
      })
      .catch((e) => {
        logError(`${asyncLoadErrorMessage}: ${e}`);
        if (!stale) setLoadFailed(true);
      });
    return () => {
      // Ignore a late response after the dialog reopened for other books.
      stale = true;
    };
  }, [isSync, params.open, asyncBookIds]);

  const { idsPerBook, states } = checkState;

  const stateOf = useCallback((id: number) => states.get(id) ?? "unchecked", [states]);

  const toggle = useCallback((id: number) => {
    setCheckState((current) => ({
      ...current,
      states: new Map(current.states).set(
        id,
        nextCheckState(
          current.states.get(id) ?? "unchecked",
          current.initialStates.get(id) ?? "unchecked",
        ),
      ),
    }));
  }, []);

  const changes = useMemo(
    () => (idsPerBook === null ? null : applyCheckStates(idsPerBook, states)),
    [idsPerBook, states],
  );

  return { stateOf, toggle, changes, loadFailed };
}
