import type { BookWithState, Series } from "../../../domain/entities";
import type { BookshelfSortOrder, SortOrder } from "../../../types/AppSettings";
import { compareCreatedAt, sortBySeriesOrder, timestampMs } from "../../../utils/BookSortUtils";
import { andSearchBy } from "../../../utils/SearchUtils";

/** Represents an item that can be displayed in the book grid. */
export type GridItem =
  | { type: "book"; data: BookWithState }
  | {
      type: "series";
      data: Series;
      /** The volumes in the chosen collection and tag. */
      books: BookWithState[];
      /** Those of `books` the search found the series by, or null when it did not need them. */
      matches: BookWithState[] | null;
    };

/**
 * Finds the volumes of a series whose title, taken together with the series' name, has every
 * keyword. So a keyword from the name and one from the title find a volume together.
 *
 * @param series - The series, or undefined when it is not known.
 * @param books - Its volumes.
 * @param query - The space-separated keywords for AND search.
 * @returns The volumes that match; all of them when the query is blank.
 */
const searchVolumes = (series: Series | undefined, books: BookWithState[], query: string) =>
  andSearchBy(books, query, (book) => `${series?.name ?? ""} ${book.displayName}`);

/**
 * Searches the items of the main bookshelf: a book by its title, a series by its name or by its
 * volumes.
 *
 * @param items - The items, with every series' `matches` null.
 * @param query - The space-separated keywords for AND search.
 * @returns The items found; `matches` tells the volumes that a series was found by.
 */
const searchGridItems = (items: GridItem[], query: string): GridItem[] => {
  if (query.trim() === "") {
    return items;
  }
  return items.flatMap((item): GridItem[] => {
    const name = item.type === "series" ? item.data.name : item.data.displayName;
    if (andSearchBy([name], query, (text) => text).length > 0) {
      return [item];
    }
    if (item.type === "book") {
      return [];
    }
    const matches = searchVolumes(item.data, item.books, query);
    return matches.length > 0 ? [{ ...item, matches }] : [];
  });
};

/**
 * Comparison function for sorting an array of GridItem objects based on a specified criterion and order.
 *
 * Items that tie on the name or creation date put a series before a book in either
 * direction, then follow their ids in the sort direction.
 *
 * @param a - The first GridItem for comparison.
 * @param b - The second GridItem for comparison.
 * @param sortOrder - The specified criterion for sorting.
 * @returns A number indicating the sort order.
 */
export const sortByGridItem = (a: GridItem, b: GridItem, sortOrder: SortOrder) => {
  const getComparisonValues = (item: GridItem) => {
    if (item.type === "series") {
      return {
        kind: 0,
        name: item.data.name,
        date: item.data.createdAt,
        id: item.data.id,
      };
    }
    return {
      kind: 1,
      name: item.data.displayName,
      // Series and standalone books interleave by creation date.
      date: item.data.createdAt,
      id: item.data.id,
    };
  };

  const valA = getComparisonValues(a);
  const valB = getComparisonValues(b);
  // Series first, so ids from the two tables are never compared with each other.
  const tieBreak = (byId: number) => valA.kind - valB.kind || byId;

  switch (sortOrder) {
    case "name_asc":
      return valA.name.localeCompare(valB.name) || tieBreak(valA.id - valB.id);
    case "name_desc":
      return valB.name.localeCompare(valA.name) || tieBreak(valB.id - valA.id);
    case "date_asc":
      return compareCreatedAt(valA.date, valB.date) || tieBreak(valA.id - valB.id);
    case "date_desc":
      return compareCreatedAt(valB.date, valA.date) || tieBreak(valB.id - valA.id);
  }
};

/** Sorts items by when they were last read, newest first, then those never read by name. */
const sortByLastRead = (items: GridItem[]): GridItem[] => {
  const lastRead = new Map(
    items.map((item) => {
      const books = item.type === "series" ? item.books : [item.data];
      return [item, Math.max(...books.map((book) => timestampMs(book.lastOpenedAt)))];
    }),
  );
  const at = (item: GridItem) => lastRead.get(item) ?? 0;
  return items.sort((a, b) => at(b) - at(a) || sortByGridItem(a, b, "name_asc"));
};

/** The inputs that decide what the book grid shows. */
export interface GridItemsParams {
  /** The books of the selected collection. */
  books: BookWithState[];
  /** Every series, to group books by. */
  allSeries: Series[];
  /** The selected tag, or null for no tag filter. */
  tagId: number | null;
  /** The series being drilled into, or null for the main bookshelf. */
  selectedSeriesId: number | null;
  /** The search box text. */
  searchText: string;
  /** The sort order of the main bookshelf. */
  sortOrder: BookshelfSortOrder;
}

/**
 * Builds the grid items: books grouped into series, filtered by tag and search text, sorted.
 *
 * In drill-down mode (a series is selected) only that series' books are shown, in series
 * order. Otherwise books are grouped by series before searching, so a series is one item,
 * found by its own name or by its volumes.
 *
 * @param params - The inputs that decide what the grid shows.
 * @returns The items in display order.
 */
export const buildGridItems = ({
  books,
  allSeries,
  tagId,
  selectedSeriesId,
  searchText,
  sortOrder,
}: GridItemsParams): GridItem[] => {
  // Filter books based on selected tag
  const taggedBooks = tagId === null ? books : books.filter((book) => book.tagIds.includes(tagId));

  // Drill-down mode logic: if a series is selected, show only books in that series
  if (selectedSeriesId !== null) {
    const volumes = taggedBooks.filter((book) => book.seriesId === selectedSeriesId);
    const series = allSeries.find((s) => s.id === selectedSeriesId);
    return [...searchVolumes(series, volumes, searchText)]
      .sort(sortBySeriesOrder)
      .map((book) => ({ type: "book" as const, data: book }));
  }

  // Main Bookshelf logic: Group books by seriesId BEFORE searching
  const seriesMap = new Map<number, BookWithState[]>();
  const standaloneBooks: BookWithState[] = [];

  taggedBooks.forEach((book) => {
    if (book.seriesId !== null) {
      if (!seriesMap.has(book.seriesId)) {
        seriesMap.set(book.seriesId, []);
      }
      seriesMap.get(book.seriesId)?.push(book);
    } else {
      standaloneBooks.push(book);
    }
  });

  const groupedItems: GridItem[] = [];

  // Index series by id once, instead of an O(S) find per grouped series (O(S²)).
  const seriesById = new Map(allSeries.map((s) => [s.id, s]));

  // Add series items
  seriesMap.forEach((booksInSeries, id) => {
    const seriesObj = seriesById.get(id);
    if (seriesObj) {
      groupedItems.push({ type: "series", data: seriesObj, books: booksInSeries, matches: null });
    } else {
      // Fallback for missing series data
      booksInSeries.forEach((book) => {
        standaloneBooks.push(book);
      });
    }
  });

  // Add standalone book items
  standaloneBooks.forEach((book) => {
    groupedItems.push({ type: "book", data: book });
  });

  const searchedItems = searchGridItems(groupedItems, searchText);

  // Sort the final list
  if (sortOrder === "last_read_desc") {
    return sortByLastRead(searchedItems);
  }
  return searchedItems.sort((a, b) => sortByGridItem(a, b, sortOrder));
};
