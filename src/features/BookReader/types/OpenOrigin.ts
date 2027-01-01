/**
 * Describes where the currently opened book was launched from.
 *
 * Used to resolve the "adjacent book" (next/previous): a book opened from the bookshelf goes on
 * along the bookshelf, any other one in its folder.
 */
export type OpenOrigin =
  | { kind: "fileNavigator" }
  | { kind: "bookshelf" }
  | { kind: "history" }
  | { kind: "dragDrop" }
  /** The last book, restored; `fromBookshelf` when it had been opened from the bookshelf. */
  | { kind: "startup"; fromBookshelf?: true };

/**
 * Tells whether a book was opened from the bookshelf, now or before a restart.
 *
 * @param origin - Where the book was opened from.
 * @returns Whether it goes on along the bookshelf.
 */
export const isFromBookshelf = (origin: OpenOrigin | null): boolean =>
  origin?.kind === "bookshelf" || (origin?.kind === "startup" && origin.fromBookshelf === true);
