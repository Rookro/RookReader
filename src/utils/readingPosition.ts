import type { BookWithState } from "../domain/entities";

type PositionFields = Pick<BookWithState, "progress" | "lastReadPageIndex" | "totalPages">;

/** Where the reader stopped: on a page of a comic, or at a share of a novel's text. */
export type ReadingPosition =
  | { kind: "page"; page: number; total: number }
  | { kind: "percent"; percent: number };

/**
 * Tells how much of a book has been read.
 *
 * @param book - The book.
 * @returns The share, 0–1: of a novel's text, or of a comic's pages.
 */
export const readShare = ({ progress, lastReadPageIndex, totalPages }: PositionFields): number => {
  if (progress !== null) {
    return progress;
  }
  return totalPages === 0 ? 0 : Math.min(1, ((lastReadPageIndex ?? -1) + 1) / totalPages);
};

/**
 * Tells where the reader stopped in a book.
 *
 * @param book - The book.
 * @returns The position, or null when none is recorded.
 */
export const readingPosition = ({
  progress,
  lastReadPageIndex,
  totalPages,
}: PositionFields): ReadingPosition | null => {
  if (progress !== null) {
    return { kind: "percent", percent: Math.floor(progress * 100) };
  }
  if (totalPages === 0 || lastReadPageIndex === null) {
    return null;
  }
  return { kind: "page", page: Math.min(lastReadPageIndex + 1, totalPages), total: totalPages };
};
