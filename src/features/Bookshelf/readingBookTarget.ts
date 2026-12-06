import type { RootState } from "../../store/store";
import { buildGridItems } from "./utils/BookshelfUtils";

/** Where "go to the reading book" takes the bookshelf. */
export interface ReadingBookTarget {
  /** The grid item key to focus (`itemKey`). */
  key: string;
  /** The series to open, or null for the top level. */
  seriesId: number | null;
  /** Whether the collection, tag and search must be reset because they hide the book. */
  resetFilters: boolean;
}

/**
 * Decides where "go to the reading book" goes: the reading book, in its series, under the current
 * filters when they show it, else under All Books with no search or tag.
 *
 * @param state - The store's state.
 * @returns The target, or null when no book is open or one is still loading.
 */
export const readingBookTarget = (state: RootState): ReadingBookTarget | null => {
  const { book: readerBook, isLoading } = state.reader;
  if (!readerBook || isLoading) {
    return null;
  }
  const { books, status, booksCollection, selectedId, searchText } = state.collection;
  // The library's copy is newer than the reader's (series or tags changed after opening).
  const book = books.find((b) => b.id === readerBook.id) ?? readerBook;
  const seriesId = book.seriesId ?? null;
  const booksAreCurrent = status === "succeeded" && booksCollection?.id === selectedId;
  const shown =
    booksAreCurrent &&
    buildGridItems({
      books,
      allSeries: state.series.series,
      tagId: state.tag.selectedId,
      selectedSeriesId: seriesId,
      searchText,
      sortOrder: state.settings.bookshelf.sortOrder,
    }).some((item) => item.type === "book" && item.data.id === book.id);
  return { key: `book:${book.id}`, seriesId, resetFilters: !shown };
};
