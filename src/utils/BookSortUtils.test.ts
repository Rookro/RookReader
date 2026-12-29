import { describe, expect, it } from "vitest";
import { createMockBookWithState } from "../test/factories";
import { compareCreatedAt, sortBySeriesOrder } from "./BookSortUtils";

describe("BookSortUtils", () => {
  describe("compareCreatedAt", () => {
    it.each([
      ["an earlier day before a later one", "2023-11-01T00:00:00Z", "2023-12-01T00:00:00Z"],
      [
        "a whole second before a later fraction",
        "2023-11-01T00:00:05Z",
        "2023-11-01T00:00:05.500Z",
      ],
      // Books carry up to 9 fractional digits.
      [
        "a whole second before nanoseconds",
        "2023-11-01T00:00:05Z",
        "2023-11-01T00:00:05.123456789Z",
      ],
      ["a missing timestamp before any other", null, "2023-11-01T00:00:00Z"],
      ["an unreadable timestamp before any other", "not a date", "2023-11-01T00:00:00Z"],
    ])("orders %s", (_, first, second) => {
      expect(compareCreatedAt(first, second)).toBeLessThan(0);
      expect(compareCreatedAt(second, first)).toBeGreaterThan(0);
    });

    it("finds equal instants equal", () => {
      expect(compareCreatedAt("2023-11-01T00:00:05Z", "2023-11-01T00:00:05.000Z")).toBe(0);
    });
  });

  describe("sortBySeriesOrder", () => {
    it("should sort by seriesOrder ascending", () => {
      const a = createMockBookWithState({ id: 1, seriesOrder: 1, displayName: "A" });
      const b = createMockBookWithState({ id: 2, seriesOrder: 2, displayName: "B" });
      expect(sortBySeriesOrder(a, b)).toBeLessThan(0);
      expect(sortBySeriesOrder(b, a)).toBeGreaterThan(0);
    });

    it("should place null seriesOrder at the end", () => {
      const a = createMockBookWithState({ id: 1, seriesOrder: 1, displayName: "A" });
      const nullBook = createMockBookWithState({ id: 2, seriesOrder: null, displayName: "B" });
      expect(sortBySeriesOrder(a, nullBook)).toBeLessThan(0);
      expect(sortBySeriesOrder(nullBook, a)).toBeGreaterThan(0);
    });

    it("should fallback to displayName ascending if both seriesOrder are null", () => {
      const a = createMockBookWithState({ id: 1, seriesOrder: null, displayName: "Apple" });
      const b = createMockBookWithState({ id: 2, seriesOrder: null, displayName: "Banana" });
      expect(sortBySeriesOrder(a, b)).toBeLessThan(0);
      expect(sortBySeriesOrder(b, a)).toBeGreaterThan(0);
    });

    it("should fallback to displayName ascending if seriesOrders are equal", () => {
      const a = createMockBookWithState({ id: 1, seriesOrder: 1, displayName: "Apple" });
      const b = createMockBookWithState({ id: 2, seriesOrder: 1, displayName: "Banana" });
      expect(sortBySeriesOrder(a, b)).toBeLessThan(0);
      expect(sortBySeriesOrder(b, a)).toBeGreaterThan(0);
    });
  });
});
