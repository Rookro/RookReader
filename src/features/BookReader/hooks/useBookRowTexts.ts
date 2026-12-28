import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { BookWithState } from "../../../domain/entities";
import { readingPosition } from "../../../utils/readingPosition";

/** What the row of a book says beside its title. */
export interface BookRowTexts {
  /** Where the reader stopped, for the row's accessible name; null when none is recorded. */
  position: string | null;
  /** When the book was last opened; null when it never was. */
  lastOpened: string | null;
}

/**
 * Words the reading position of a book and the time it was last opened.
 *
 * @param book - The book.
 * @returns The texts in the app's language.
 */
export const useBookRowTexts = (book: BookWithState): BookRowTexts => {
  const { t, i18n } = useTranslation();

  const lastOpenedAt = useMemo(() => {
    const stored = book.lastOpenedAt;
    if (!stored) {
      return null;
    }
    const parsed = new Date(stored);
    return Number.isNaN(parsed.getTime()) ? stored : parsed.toLocaleString(i18n.language);
  }, [book.lastOpenedAt, i18n.language]);

  const position = readingPosition(book);
  return {
    position:
      position &&
      (position.kind === "page"
        ? t("book-reader.history-viewer.position-page", position)
        : t("book-reader.history-viewer.position-percent", position)),
    lastOpened:
      lastOpenedAt && t("book-reader.history-viewer.last-opened-at", { date: lastOpenedAt }),
  };
};
