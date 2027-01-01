import { useCallback, useEffect, useRef } from "react";
import { events } from "../../../bindings/bindings";
import type { BookWithState } from "../../../domain/entities";
import { useTauriEvent } from "../../../hooks/useTauriEvent";
import { bookOpened, bookThumbnailUpdated, readingProgressChanged } from "../../../store/actions";
import { useAppDispatch, useAppSelector, useAppStore } from "../../../store/store";
import { fetchOpenSeries } from "../../BookReader/openSeriesSlice";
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
  | "openSeries"
  | "readingHistoryChanged";

/**
 * Loads the library (collections, tags, series, the selected collection's books and the reading
 * history) and keeps it, and the volumes of the open book's series, in step with the backend's
 * change events.
 *
 * This hook performs the initial data load and listens for the backend's change events. Each
 * '*-changed' event names one list and is debounced per list type so bursts coalesce into one
 * refetch; 'reading-history-cleared' advances the store's history epoch immediately (even while
 * recording is off) so stale debounced progress writes from before the clear are dropped; the
 * finer 'reading-progress-changed' (a page turn) patches the affected book in place
 * synchronously, and refetches the history only when that book is not listed yet.
 * 'book-opened' and 'book-thumbnail-updated' patch the lists in place too; a list fetch already in
 * flight may have read the database before the change, so one debounced refetch follows it.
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
  const refetchBooks = useCallback(() => {
    dispatch(fetchBooksInSelectedCollection(store.getState().collection.selectedId));
  }, [dispatch, store]);
  const refetchHistory = useCallback(() => {
    if (store.getState().settings.history.recordReadingHistory) {
      dispatch(fetchRecentlyReadBooks());
    }
  }, [dispatch, store]);

  const refetchOpenSeries = useCallback(() => {
    const { seriesId } = store.getState().openSeries;
    if (seriesId !== null) {
      dispatch(fetchOpenSeries(seriesId));
    }
  }, [dispatch, store]);

  useTauriEvent(events.booksChanged, () => {
    schedule("booksChanged", refetchBooks);
    // A timer of its own: selecting another collection drops the one of the books.
    schedule("openSeries", refetchOpenSeries);
  });
  useTauriEvent(events.readingHistoryChanged, () => {
    schedule("readingHistoryChanged", refetchHistory);
  });
  // Always sync the epoch even while recording is off so re-enabling recording sends the new epoch.
  useTauriEvent(events.readingHistoryCleared, (event) => {
    store.syncReadingHistoryEpoch(event.payload.epoch);
  });

  // A books fetch in flight may answer with the list from before the change, and a failed
  // one left no list to patch.
  const refetchBooksIfInFlight = useCallback(() => {
    const { status, isRefreshing } = store.getState().collection;
    if (status === "loading" || status === "failed" || isRefreshing) {
      schedule("booksChanged", refetchBooks);
    }
  }, [refetchBooks, schedule, store]);

  const refetchOpenSeriesIfInFlight = useCallback(() => {
    const { status } = store.getState().openSeries;
    if (status === "loading" || status === "failed") {
      schedule("openSeries", refetchOpenSeries);
    }
  }, [refetchOpenSeries, schedule, store]);

  const refetchHistoryIfInFlight = useCallback(() => {
    const { status } = store.getState().history;
    if (status === "loading" || status === "failed") {
      schedule("readingHistoryChanged", refetchHistory);
    }
  }, [refetchHistory, schedule, store]);

  const applyBookOpened = useCallback(
    (book: BookWithState, updateHistory: boolean) => {
      dispatch(bookOpened({ book, updateHistory }));
      refetchBooksIfInFlight();
      refetchOpenSeriesIfInFlight();
      if (updateHistory) {
        refetchHistoryIfInFlight();
      }
    },
    [dispatch, refetchBooksIfInFlight, refetchOpenSeriesIfInFlight, refetchHistoryIfInFlight],
  );

  useTauriEvent(events.bookOpened, (event) => {
    const updateHistory =
      event.payload.recordedHistory && store.getState().settings.history.recordReadingHistory;
    applyBookOpened(event.payload.book, updateHistory);
  });

  // The restore starts before the first render, so its `book-opened` event can arrive before
  // the listener above is registered. When a restore seen running here settles with a book,
  // apply it as opened once; applying it twice changes nothing. A book the user opened during
  // the restore is left alone: `reader.book` is as it was when opened.
  const isRestoringLastBook = useAppSelector((state) => state.reader.isRestoringLastBook);
  const wasRestoringRef = useRef(isRestoringLastBook);
  useEffect(() => {
    const settled = wasRestoringRef.current && !isRestoringLastBook;
    wasRestoringRef.current = isRestoringLastBook;
    const { reader, settings } = store.getState();
    if (settled && reader.book && reader.origin?.kind === "startup") {
      applyBookOpened(reader.book, settings.history.recordReadingHistory);
    }
  }, [applyBookOpened, isRestoringLastBook, store]);
  useTauriEvent(events.bookThumbnailUpdated, (event) => {
    dispatch(bookThumbnailUpdated(event.payload));
    refetchBooksIfInFlight();
    refetchOpenSeriesIfInFlight();
    refetchHistoryIfInFlight();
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
