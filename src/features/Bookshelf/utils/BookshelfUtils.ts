import type { BookWithState, Series } from "../../../domain/entities";
import type { SortOrder } from "../../../types/AppSettings";
import { compareCreatedAt, sortBySeriesOrder } from "../../../utils/BookSortUtils";
import { andSearchBy } from "../../../utils/SearchUtils";

/** Represents an item that can be displayed in the book grid. */
export type GridItem =
  | { type: "book"; data: BookWithState }
  | { type: "series"; data: Series; books: BookWithState[] };

/**
 * Filters an array of BookWithState objects to find entries whose 'displayName' property contains ALL specified keywords (AND search).
 * Keywords are derived from the user's input string, separated by whitespace (including full-width spaces).
 *
 * The search is case-insensitive.
 *
 * @param entries - The array of BookWithState objects to be searched.
 * @param query - The user's input string containing one or more space-separated keywords.
 * @returns A new array containing only the BookWithState objects whose 'displayName' property matches all provided keywords.
 * Returns the original array if the query is empty or contains only whitespace.
 *
 * @example
 * const entries = [{ displayName: "test_dir", ... }, { displayName: "test_file", ... }];
 * andSearch(entries, "test file"); // Returns [{ displayName: "test_file", ... }]
 * andSearch(entries, "example"); // Returns []
 */
export const andSearch = (entries: BookWithState[], query: string) =>
  andSearchBy(entries, query, (entry) => entry.displayName);

/**
 * Filters an array of GridItem objects based on their names.
 * For 'book' items, it checks 'displayName'.
 * For 'series' items, it checks the series 'name'.
 *
 * @param items - The array of GridItem objects to be searched.
 * @param query - The space-separated keywords for AND search.
 * @returns A filtered array of GridItem objects.
 */
export const andSearchGridItems = (items: GridItem[], query: string) =>
  andSearchBy(items, query, (item) =>
    item.type === "series" ? item.data.name : item.data.displayName,
  );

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
  sortOrder: SortOrder;
}

/**
 * Builds the grid items: books grouped into series, filtered by tag and search text, sorted.
 *
 * In drill-down mode (a series is selected) only that series' books are shown, in series
 * order. Otherwise books are grouped by series before searching, so a series matches by
 * its own name rather than by its volumes' names.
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
    return andSearch(taggedBooks, searchText)
      .filter((book) => book.seriesId === selectedSeriesId)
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
      groupedItems.push({ type: "series", data: seriesObj, books: booksInSeries });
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

  // Perform search on the grouped items (Search by Series name or Standalone Book name)
  const searchedItems = andSearchGridItems(groupedItems, searchText);

  // Sort the final list
  return searchedItems.sort((a, b) => sortByGridItem(a, b, sortOrder));
};

/** What {@link initialScrollTop} needs to place the grid's first frame. */
export interface InitialScrollTopParams {
  /** The reading book's index in the grid items, or -1 when it is not listed. */
  readingBookIndex: number;
  /** The number of columns in the grid. */
  columnCount: number;
  /** The height of a row, in pixels. */
  rowHeight: number;
  /** The number of rows. */
  rowCount: number;
  /** The height the rows are shown in, in pixels. */
  viewportHeight: number;
  /** The offset to restore, or 0 when there is none for this level. */
  saved: number;
}

/**
 * Picks the offset the grid starts at: the saved one, unless a listed reading book is not
 * fully visible there, in which case its row is centred, as react-window's "smart" alignment
 * would.
 *
 * @param params - The grid's geometry, the reading book's index and the saved offset.
 * @returns The vertical scroll offset, within the grid's scrollable range.
 */
export const initialScrollTop = ({
  readingBookIndex,
  columnCount,
  rowHeight,
  rowCount,
  viewportHeight,
  saved,
}: InitialScrollTopParams): number => {
  const maxScroll = Math.max(0, rowCount * rowHeight - viewportHeight);
  const clamp = (offset: number) => Math.min(Math.max(offset, 0), maxScroll);
  const start = clamp(saved);
  if (readingBookIndex < 0) {
    return start;
  }
  const rowTop = Math.floor(readingBookIndex / columnCount) * rowHeight;
  if (rowTop >= start && rowTop + rowHeight <= start + viewportHeight) {
    return start;
  }
  return clamp(rowTop - (viewportHeight - rowHeight) / 2);
};
