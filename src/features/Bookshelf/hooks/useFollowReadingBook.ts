import { type RefObject, useLayoutEffect, useState } from "react";
import type { BookshelfVisitMemory } from "../BookshelfKeyboardContext";

/**
 * Whether this visit to the bookshelf follows the reading book: true when it changed since the
 * bookshelf was last shown (or on the first visit), false when not, null until the reader has
 * finished loading. Decided once per mount. While mounted and not loading, records the reading
 * book as seen.
 *
 * @param memory - The bookshelf's memory across visits.
 * @param readingBookId - The reading book's id, or null when none is open.
 * @param isReaderLoading - Whether the reader is opening a book (it has none meanwhile).
 * @returns Whether to follow the reading book, or null while undecided.
 */
export function useFollowReadingBook(
  memory: RefObject<BookshelfVisitMemory>,
  readingBookId: number | null,
  isReaderLoading: boolean,
): boolean | null {
  const decide = () => {
    const seen = memory.current.lastSeenReadingBookId;
    return seen === undefined || seen !== readingBookId;
  };
  const [follow, setFollow] = useState<boolean | null>(() => (isReaderLoading ? null : decide()));
  if (follow === null && !isReaderLoading) {
    setFollow(decide());
  }
  useLayoutEffect(() => {
    if (!isReaderLoading) {
      memory.current.lastSeenReadingBookId = readingBookId;
    }
  }, [memory, readingBookId, isReaderLoading]);
  return follow;
}
