import { useCallback, useEffect, useRef } from "react";
import { events } from "../../../bindings/bindings";
import { useTauriEvent } from "../../../hooks/useTauriEvent";
import { readingProgressChanged } from "../../../store/actions";
import { useAppDispatch, useAppSelector, useAppStore } from "../../../store/store";
import { fetchSeries } from "../../Bookshelf/seriesSlice";
import { fetchBooksInSelectedCollection, fetchCollections } from "../../Bookshelf/slice";
import { fetchTags } from "../../Bookshelf/tagSlice";
import { fetchRecentlyReadBooks } from "../../History/slice";

/** Trailing debounce window (ms) for coalescing bursts of list-change events. */
export const LIBRARY_SYNC_DEBOUNCE_MS = 80;

type DebouncedEvent =
  | "collectionsChanged"
  | "tagsChanged"
  | "seriesChanged"
  | "booksChanged"
  | "readingHistoryChanged";

/**
 * Loads the library (collections, tags, series, the selected collection's books and the reading
 * history) and keeps it in step with the backend's change events.
 *
 * This hook performs the initial data load and listens for the backend's change events. Each
 * '*-changed' event names one list and is debounced per list type so bursts coalesce into one
 * refetch; the finer 'reading-progress-changed' (a page turn) patches the affected book in place
 * synchronously, and refetches the history only when that book is not listed yet.
 */
export const useLibrarySync = () => {
  const dispatch = useAppDispatch();
  const store = useAppStore();
  const selectedCollectionId = useAppSelector((state) => state.collection.selectedId);
  const recordReadingHistory = useAppSelector(
    (state) => state.settings.history.recordReadingHistory,
  );

  const timersRef = useRef<Partial<Record<DebouncedEvent, ReturnType<typeof setTimeout>>>>({});

  const clearTimer = useCallback((key: DebouncedEvent) => {
    const id = timersRef.current[key];
    if (id !== undefined) {
      clearTimeout(id);
      delete timersRef.current[key];
    }
  }, []);

  const clearAllTimers = useCallback(() => {
    for (const id of Object.values(timersRef.current)) {
      if (id !== undefined) {
        clearTimeout(id);
      }
    }
    timersRef.current = {};
  }, []);

  const schedule = useCallback(
    (key: DebouncedEvent, fn: () => void) => {
      clearTimer(key);
      timersRef.current[key] = setTimeout(() => {
        delete timersRef.current[key];
        fn();
      }, LIBRARY_SYNC_DEBOUNCE_MS);
    },
    [clearTimer],
  );

  useEffect(() => () => clearAllTimers(), [clearAllTimers]);

  // Initial load of metadata
  useEffect(() => {
    dispatch(fetchCollections());
    dispatch(fetchTags());
    dispatch(fetchSeries());
    dispatch(fetchRecentlyReadBooks());
  }, [dispatch]);

  // History events are ignored while recording is off, so catch up when it comes back on.
  const wasRecordingRef = useRef(recordReadingHistory);
  useEffect(() => {
    clearTimer("readingHistoryChanged");
    if (recordReadingHistory && !wasRecordingRef.current) {
      dispatch(fetchRecentlyReadBooks());
    }
    wasRecordingRef.current = recordReadingHistory;
  }, [clearTimer, dispatch, recordReadingHistory]);

  // Load books when selected collection changes
  useEffect(() => {
    clearTimer("booksChanged");
    dispatch(fetchBooksInSelectedCollection(selectedCollectionId));
  }, [clearTimer, dispatch, selectedCollectionId]);

  useTauriEvent(events.collectionsChanged, () => {
    schedule("collectionsChanged", () => {
      dispatch(fetchCollections());
    });
  });
  useTauriEvent(events.tagsChanged, () => {
    schedule("tagsChanged", () => {
      dispatch(fetchTags());
    });
  });
  useTauriEvent(events.seriesChanged, () => {
    schedule("seriesChanged", () => {
      dispatch(fetchSeries());
    });
  });
  useTauriEvent(events.booksChanged, () => {
    schedule("booksChanged", () => {
      dispatch(fetchBooksInSelectedCollection(store.getState().collection.selectedId));
    });
  });
  useTauriEvent(events.readingHistoryChanged, () => {
    schedule("readingHistoryChanged", () => {
      if (store.getState().settings.history.recordReadingHistory) {
        dispatch(fetchRecentlyReadBooks());
      }
    });
  });

  // A page turn patches the affected book in place; the history is refetched only
  // when the book is not listed yet.
  useTauriEvent(events.readingProgressChanged, (event) => {
    dispatch(readingProgressChanged(event.payload));
    // A book first read after history was turned back on is not in the list yet.
    const state = store.getState();
    const isListed = state.history.recentlyReadBooks.some(
      (book) => book.id === event.payload.bookId,
    );
    if (state.settings.history.recordReadingHistory && !isListed) {
      clearTimer("readingHistoryChanged");
      dispatch(fetchRecentlyReadBooks());
    }
  });
};
