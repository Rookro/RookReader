import type { BookWithState, ReadingState } from "../domain/entities";

/**
 * Takes a reading state over into the listed book it belongs to, in place.
 *
 * @param books - The listed books; one that is not among them is not added.
 * @param readingState - The new state. Without a time, the book keeps the one it has.
 */
export const patchReadingState = (books: BookWithState[], readingState: ReadingState): void => {
  const book = books.find((b) => b.id === readingState.bookId);
  if (book) {
    book.lastReadPageIndex = readingState.lastReadPageIndex;
    book.cfi = readingState.cfi;
    book.progress = readingState.progress;
    book.lastOpenedAt = readingState.lastOpenedAt ?? book.lastOpenedAt;
  }
};

/**
 * Takes a new cover over into the listed book it belongs to, in place.
 *
 * @param books - The listed books; one that is not among them is not added.
 * @param update - The book's id and the path of its cover.
 */
export const patchThumbnail = (
  books: BookWithState[],
  { bookId, thumbnailPath }: { bookId: number; thumbnailPath: string },
): void => {
  const book = books.find((b) => b.id === bookId);
  if (book) {
    book.thumbnailPath = thumbnailPath;
  }
};
