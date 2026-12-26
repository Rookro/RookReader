import type { Middleware } from "@reduxjs/toolkit";
import { error } from "@tauri-apps/plugin-log";
import { api } from "../../bindings/api";
import { novelRelocated, setImageIndex } from "../../features/BookReader/slice";
import { setActiveView } from "../../features/MainView/slice";
import type { RootState } from "../store";

type PendingUpdate = {
  bookId: number;
  pageIndex: number;
  cfi: string | null;
  progress: number | null;
  historyEpoch: number;
  shouldRecord: () => boolean;
};

/** How long page turns are coalesced before the position is written. */
const DEBOUNCE_MS = 500;

/**
 * Builds the middleware that persists the reading position, debounced per store.
 *
 * A factory rather than module state, so every store — the app's, and each test's — owns
 * its own pending write and timer.
 *
 * Writes are sent one at a time, each after the previous one landed, so a caller that waits
 * on `flush` or `discard` runs its own command after every write already sent.
 *
 * @returns The middleware; `flush`, which sends whatever is still pending; `discard`, which
 * drops the pending write (any, or only one for the given books); and `syncHistoryEpoch`, which
 * monotonically advances the reading-history epoch and drops any pending write from an earlier
 * epoch. `flush` and `discard` resolve once every write sent so far has landed.
 */
export const createReadingStateMiddleware = () => {
  let pending: PendingUpdate | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let written: Promise<void> = Promise.resolve();
  let historyEpoch = 0;

  const clearTimer = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const send = (update: PendingUpdate) => {
    // The handler sits on the outer promise, so even a call that throws synchronously
    // leaves the chain resolved.
    written = written
      .then(() => {
        if (update.historyEpoch < historyEpoch) {
          return;
        }
        return api.updateReadingProgress(
          update.bookId,
          update.pageIndex,
          update.cfi,
          update.progress,
          update.historyEpoch,
        );
      })
      .then(
        () => undefined,
        (e) => {
          error(
            `Failed to update the reading progress (book ${update.bookId}, page ${update.pageIndex}): ${e}`,
          );
        },
      );
  };

  const flush = (): Promise<void> => {
    clearTimer();
    const update = pending;
    pending = null;
    // Re-check at fire time: the user may have disabled history during the window.
    if (update?.shouldRecord()) {
      send(update);
    }
    return written;
  };

  const discard = (bookIds?: readonly number[]): Promise<void> => {
    if (pending && (bookIds === undefined || bookIds.includes(pending.bookId))) {
      clearTimer();
      pending = null;
    }
    return written;
  };

  const syncHistoryEpoch = (epoch: number) => {
    if (epoch > historyEpoch) {
      historyEpoch = epoch;
    }
    if (pending && pending.historyEpoch < historyEpoch) {
      clearTimer();
      pending = null;
    }
  };

  const queue = (update: PendingUpdate) => {
    // Flush immediately when the pending write belongs to a different book, so a
    // book switch never silently replaces the previous book's final position.
    if (pending && pending.bookId !== update.bookId) {
      void flush();
    }
    pending = update;
    if (timer) {
      clearTimeout(timer);
    }
    timer = setTimeout(() => void flush(), DEBOUNCE_MS);
  };

  const middleware: Middleware<object, RootState> = (store) => (next) => (action: unknown) => {
    const result = next(action);

    if (typeof action !== "object" || action === null || !("type" in action)) {
      return result;
    }
    // Leaving the reader shows the position elsewhere, so it is written now.
    if (setActiveView.match(action)) {
      if (action.payload !== "reader") {
        void flush();
      }
      return result;
    }
    const report = novelRelocated.match(action) ? action.payload : null;
    if (!report && !setImageIndex.match(action)) {
      return result;
    }
    const { settings, reader } = store.getState();
    // A novel reports every place it shows; a jump asked of it is only a request.
    const isPosition = reader.isNovel ? report?.isSaved : !report;
    if (isPosition && settings.history.recordReadingHistory) {
      const { history, historyIndex, index, cfi, book } = reader;

      if (history[historyIndex] && index > -1 && book) {
        queue({
          bookId: book.id,
          pageIndex: index,
          // foliate-js occasionally emits an empty CFI; store null instead of "".
          cfi: cfi || null,
          progress: report?.progress ?? null,
          historyEpoch,
          shouldRecord: () => store.getState().settings.history.recordReadingHistory,
        });
      }
    }

    return result;
  };

  return { middleware, flush, discard, syncHistoryEpoch };
};
