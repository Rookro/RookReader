import { error } from "@tauri-apps/plugin-log";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNotification } from "../../../components/ui/Notification/NotificationContext";
import { type RootState, useAppDispatch, useAppSelector } from "../../../store/store";
import { openBook } from "../slice";
import {
  type AdjacentBook,
  type Direction,
  resolveAdjacentBook,
} from "../utils/AdjacentBookResolver";

/** A pending adjacent-book transition awaiting user confirmation ("ask" mode). */
interface PendingAdjacentBook {
  book: AdjacentBook;
  direction: Direction;
  /** Whether the book is the adjacent volume of the open book's series. */
  fromSeries: boolean;
}

/**
 * Hook that opens the next/previous book when the user pages past the last/first page.
 *
 * Returns boundary callbacks to wire into the viewer, plus the confirm-dialog state for
 * the "ask" mode. The behavior is controlled by the `reader.autoOpenAdjacentBook`
 * setting ("off" | "ask" | "auto").
 */
export const useAdjacentBookNavigation = () => {
  const dispatch = useAppDispatch();
  const { t } = useTranslation();
  const { showNotification } = useNotification();

  const mode = useAppSelector((s: RootState) => s.settings.reader.autoOpenAdjacentBook);
  const fileNavigatorSortOrder = useAppSelector(
    (s: RootState) => s.settings.fileNavigator.sortOrder,
  );
  // Only what resolving a neighbour needs, each selected on its own: selecting the whole
  // `reader` slice re-rendered the reader view, and rebuilt every callback below, on each
  // page turn.
  const currentPath = useAppSelector(
    (s: RootState) => s.reader.history[s.reader.historyIndex] ?? "",
  );
  const book = useAppSelector((s: RootState) => s.reader.book);
  const origin = useAppSelector((s: RootState) => s.reader.origin);

  // The resolution in flight, if any, and the id handed to the last one started.
  const activeRequestRef = useRef<number | null>(null);
  const lastRequestRef = useRef(0);
  const [pending, setPending] = useState<PendingAdjacentBook | null>(null);

  // A neighbour found for the book the reader has left is not this book's neighbour. The
  // cleanup also runs on unmount, so a resolution still in flight then is dropped too.
  // biome-ignore lint/correctness/useExhaustiveDependencies: forget the pending neighbour whenever currentPath changes.
  useEffect(() => {
    setPending(null);
    return () => {
      activeRequestRef.current = null;
    };
  }, [currentPath]);

  const openAdjacentBook = useCallback(
    (book: AdjacentBook, direction: Direction, fromSeries: boolean) => {
      // Land on a natural entry point of the adjacent book: the first page when moving
      // forward, the last page when moving backward. Preserve the current origin so the
      // series/bookshelf/directory chain continues.
      dispatch(
        openBook({
          path: book.filePath,
          origin,
          initialPosition: direction === "next" ? "first" : "last",
        }),
      );
      const key = fromSeries
        ? direction === "next"
          ? "book-reader.adjacent-book.opening-series-next"
          : "book-reader.adjacent-book.opening-series-previous"
        : direction === "next"
          ? "book-reader.adjacent-book.opening-next"
          : "book-reader.adjacent-book.opening-previous";
      showNotification(t(key, { title: book.displayName }), "info");
    },
    [dispatch, origin, showNotification, t],
  );

  const trigger = useCallback(
    async (direction: Direction) => {
      if (mode === "off" || activeRequestRef.current !== null || pending) {
        return;
      }
      const id = ++lastRequestRef.current;
      activeRequestRef.current = id;
      try {
        const resolution = await resolveAdjacentBook(
          book,
          currentPath,
          origin,
          direction,
          fileNavigatorSortOrder,
        );
        if (activeRequestRef.current !== id) {
          return;
        }
        if (resolution.kind === "none") {
          showNotification(
            t(
              direction === "next"
                ? "book-reader.adjacent-book.no-next"
                : "book-reader.adjacent-book.no-previous",
            ),
            "info",
          );
          return;
        }
        if (resolution.kind === "seriesBoundary") {
          showNotification(
            t(
              direction === "next"
                ? "book-reader.adjacent-book.series-last"
                : "book-reader.adjacent-book.series-first",
            ),
            "info",
          );
          return;
        }
        if (mode === "ask") {
          setPending({ book: resolution.book, direction, fromSeries: resolution.fromSeries });
        } else {
          openAdjacentBook(resolution.book, direction, resolution.fromSeries);
        }
      } catch (e) {
        if (activeRequestRef.current !== id) {
          return;
        }
        error(`Failed to open the adjacent book: ${String(e)}`);
        showNotification(t("book-reader.adjacent-book.error"), "error");
      } finally {
        if (activeRequestRef.current === id) {
          activeRequestRef.current = null;
        }
      }
    },
    [
      mode,
      pending,
      book,
      currentPath,
      origin,
      fileNavigatorSortOrder,
      showNotification,
      t,
      openAdjacentBook,
    ],
  );

  const onForwardBoundary = useCallback(() => {
    void trigger("next");
  }, [trigger]);

  const onBackwardBoundary = useCallback(() => {
    void trigger("previous");
  }, [trigger]);

  const confirmPending = useCallback(() => {
    if (pending) {
      openAdjacentBook(pending.book, pending.direction, pending.fromSeries);
    }
    setPending(null);
  }, [pending, openAdjacentBook]);

  const cancelPending = useCallback(() => {
    setPending(null);
  }, []);

  return { onForwardBoundary, onBackwardBoundary, pending, confirmPending, cancelPending };
};
