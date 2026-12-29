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
  | { kind: "startup" };
