import { useEffect, useRef } from "react";
import { useAppDispatch, useAppSelector } from "../../../store/store";
import { setSelectedSeriesId } from "../seriesSlice";
import { setSearchText } from "../slice";
import { buildGridItems } from "../utils/BookshelfUtils";

/**
 * Moves the bookshelf to the level that holds the book being read, once per mount (the grid
 * mounts once per visit to the bookshelf): opens the book's series, or returns to the top
 * level when the book is not in a series.
 *
 * Only a book the top level shows under the current collection, tag and search is revealed,
 * so going back with the breadcrumb sticks until the user leaves the bookshelf.
 *
 * @param enabled - Whether this visit follows the reading book; false gives up for the mount.
 */
export function useRevealReadingBook(enabled: boolean): void {
  const dispatch = useAppDispatch();
  const readingBook = useAppSelector((state) => state.reader.book);
  const isReaderLoading = useAppSelector((state) => state.reader.isLoading);
  const books = useAppSelector((state) => state.collection.books);
  const booksStatus = useAppSelector((state) => state.collection.status);
  const isBooksRefreshing = useAppSelector((state) => state.collection.isRefreshing);
  const searchText = useAppSelector((state) => state.collection.searchText);
  const allSeries = useAppSelector((state) => state.series.series);
  const seriesStatus = useAppSelector((state) => state.series.status);
  const selectedSeriesId = useAppSelector((state) => state.series.selectedId);
  const tagId = useAppSelector((state) => state.tag.selectedId);
  const sortOrder = useAppSelector((state) => state.settings.bookshelf.sortOrder);
  const hasRevealedRef = useRef(false);

  useEffect(() => {
    if (hasRevealedRef.current) {
      return;
    }
    if (!enabled) {
      hasRevealedRef.current = true;
      return;
    }
    // Deciding on a list that is still loading would miss the book or its series.
    const isLoading = (status: string) => status === "idle" || status === "loading";
    // The reader forgets its book while the next one opens.
    if (isLoading(booksStatus) || isLoading(seriesStatus) || isBooksRefreshing || isReaderLoading) {
      return;
    }
    hasRevealedRef.current = true;
    if (!readingBook) {
      return;
    }

    const topLevelItem = buildGridItems({
      books,
      allSeries,
      tagId,
      selectedSeriesId: null,
      searchText,
      sortOrder,
    }).find((item) =>
      item.type === "series"
        ? item.books.some((book) => book.id === readingBook.id)
        : item.data.id === readingBook.id,
    );
    if (!topLevelItem) {
      return;
    }

    const targetSeriesId = topLevelItem.type === "series" ? topLevelItem.data.id : null;
    if (targetSeriesId !== selectedSeriesId) {
      dispatch(setSelectedSeriesId(targetSeriesId));
    }
    // A search that found the series by other volumes would hide the reading book in it.
    if (
      topLevelItem.type === "series" &&
      topLevelItem.matches?.some((book) => book.id === readingBook.id) === false
    ) {
      dispatch(setSearchText(""));
    }
  }, [
    enabled,
    dispatch,
    readingBook,
    books,
    booksStatus,
    isBooksRefreshing,
    isReaderLoading,
    searchText,
    allSeries,
    seriesStatus,
    selectedSeriesId,
    tagId,
    sortOrder,
  ]);
}
