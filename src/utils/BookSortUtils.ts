import type { BookWithState } from "../domain/entities";

/**
 * Reads a timestamp from the backend.
 *
 * @param timestamp - The timestamp (RFC 3339), if any.
 * @returns The instant in milliseconds; 0, the oldest, when it is missing or unparseable.
 */
export const timestampMs = (timestamp: string | null | undefined): number => {
  const ms = timestamp ? Date.parse(timestamp) : Number.NaN;
  return Number.isNaN(ms) ? 0 : ms;
};

/**
 * Compares two creation timestamps as instants, to the millisecond, oldest first.
 *
 * The backend sends whole seconds for some rows and fractional seconds for others
 * (`…05Z`, `…05.5Z`), which do not order as strings. A missing or unparseable timestamp
 * counts as the oldest.
 *
 * @param a - The first timestamp (RFC 3339), if any.
 * @param b - The second timestamp (RFC 3339), if any.
 * @returns A negative number when `a` is older, a positive one when it is newer, zero when
 * both fall in the same millisecond.
 */
export const compareCreatedAt = (a: string | null | undefined, b: string | null | undefined) =>
  timestampMs(a) - timestampMs(b);

/**
 * Comparison function for sorting an array of BookWithState objects by their seriesOrder.
 * Books with null seriesOrder are placed at the end.
 * Fallback to displayName (locale-aware) if both have null or the same seriesOrder.
 *
 * @param a - The first BookWithState object for comparison.
 * @param b - The second BookWithState object for comparison.
 * @returns A number indicating the sort order.
 */
export const sortBySeriesOrder = (a: BookWithState, b: BookWithState) => {
  if (a.seriesOrder !== null && b.seriesOrder !== null) {
    if (a.seriesOrder !== b.seriesOrder) {
      return a.seriesOrder - b.seriesOrder;
    }
  } else if (a.seriesOrder !== null && b.seriesOrder === null) {
    return -1; // a comes first
  } else if (a.seriesOrder === null && b.seriesOrder !== null) {
    return 1; // b comes first
  }

  // Fallback: name_asc
  return a.displayName.localeCompare(b.displayName);
};
