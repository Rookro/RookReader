import type { TFunction } from "i18next";
import { useCallback, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useNotification } from "../../../components/ui/Notification/NotificationContext";
import { useAppDispatch, useAppSelector } from "../../../store/store";
import {
  type AdjacentBookNotice,
  adjacentBookCancelled,
  adjacentBookConfirmed,
  adjacentBookNoticesShown,
} from "../adjacentBook/adjacentBookSlice";
import AdjacentBookConfirmDialog from "./AdjacentBookConfirmDialog";

const messageOf = (notice: AdjacentBookNotice, t: TFunction): string => {
  switch (notice.kind) {
    case "opening": {
      const key = notice.fromSeries
        ? notice.direction === "next"
          ? "book-reader.adjacent-book.opening-series-next"
          : "book-reader.adjacent-book.opening-series-previous"
        : notice.direction === "next"
          ? "book-reader.adjacent-book.opening-next"
          : "book-reader.adjacent-book.opening-previous";
      return t(key, { title: notice.title });
    }
    case "none":
      return t(
        notice.direction === "next"
          ? "book-reader.adjacent-book.no-next"
          : "book-reader.adjacent-book.no-previous",
      );
    case "seriesBoundary":
      return t(
        notice.direction === "next"
          ? "book-reader.adjacent-book.series-last"
          : "book-reader.adjacent-book.series-first",
      );
    case "error":
      return t("book-reader.adjacent-book.error");
  }
};

/**
 * Shows what adjacent-book navigation has for the user: the "ask" dialog for the offered
 * book, and the notices, each once.
 */
export default function AdjacentBookHost() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { showNotification } = useNotification();
  const notices = useAppSelector((state) => state.adjacentBook.notices);
  const offer = useAppSelector((state) => state.adjacentBook.pendingConfirm);

  useEffect(() => {
    for (const notice of notices) {
      showNotification(messageOf(notice, t), notice.kind === "error" ? "error" : "info");
    }
    // Up to the last one shown: a notice pushed meanwhile stays for the next run.
    const last = notices.at(-1);
    if (last) {
      dispatch(adjacentBookNoticesShown(last.id));
    }
  }, [notices, showNotification, t, dispatch]);

  const confirm = useCallback(() => dispatch(adjacentBookConfirmed()), [dispatch]);
  const cancel = useCallback(() => dispatch(adjacentBookCancelled()), [dispatch]);

  return (
    <AdjacentBookConfirmDialog
      request={
        offer
          ? {
              title: offer.book.displayName,
              direction: offer.direction,
              fromSeries: offer.fromSeries,
            }
          : null
      }
      onConfirm={confirm}
      onCancel={cancel}
    />
  );
}
