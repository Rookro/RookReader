import { describe, expect, it } from "vitest";
import { createMockBookWithState, createMockSeries } from "../../test/factories";
import { type GridView, nextPendingFocusStep, type PendingFocus } from "./pendingFocus";
import type { GridItem } from "./utils/BookshelfUtils";

const book = (id: number, seriesId: number | null = null) =>
  createMockBookWithState({ id, seriesId });
const items: GridItem[] = [
  { type: "book", data: book(1) },
  { type: "book", data: book(2) },
  { type: "series", data: createMockSeries({ id: 50 }), books: [book(3, 50)], matches: null },
];

const view = (overrides: Partial<GridView> = {}): GridView => ({
  items,
  hasGrid: true,
  status: "succeeded",
  booksAreCurrent: true,
  seriesId: null,
  getBooks: () => [book(1), book(2), book(3, 50)],
  ...overrides,
});

const wait = { type: "wait" };
const finish = (index: number | null) => ({ type: "finish", index });

describe("nextPendingFocusStep", () => {
  describe("an item asked for by key", () => {
    const target = (key: string, isSeriesChecked = false): PendingFocus => ({
      kind: "item",
      key,
      isSeriesChecked,
    });

    it.each([
      ["the item once it is listed", target("book:2"), view(), finish(1)],
      [
        "nothing before the collection's books",
        target("book:2"),
        view({ booksAreCurrent: false }),
        wait,
      ],
      ["nothing before the grid", target("book:2"), view({ hasGrid: false }), wait],
      ["the first item when the book is gone", target("book:9"), view(), finish(0)],
      [
        "nothing before the grid when the book is gone",
        target("book:9"),
        view({ hasGrid: false }),
        wait,
      ],
      ["the first item when the book stays hidden", target("book:3", true), view(), finish(0)],
      ["no item in an empty list", target("book:9"), view({ items: [] }), finish(null)],
      ["no item after a failed load", target("book:2"), view({ status: "failed" }), finish(null)],
    ])("focuses %s", (_name, pending, shown, step) => {
      expect(nextPendingFocusStep(pending, shown)).toEqual(step);
    });

    it("opens the book's series once", () => {
      expect(nextPendingFocusStep(target("book:3"), view())).toEqual({
        type: "changeSeries",
        seriesId: 50,
        next: target("book:3", true),
      });
    });

    it("opens the book's series from an empty list", () => {
      expect(nextPendingFocusStep(target("book:3"), view({ items: [] }))).toEqual(
        expect.objectContaining({ type: "changeSeries", seriesId: 50 }),
      );
    });

    it("closes the open series for a book in none", () => {
      const inSeries = view({ items: [{ type: "book", data: book(3, 50) }], seriesId: 50 });
      expect(nextPendingFocusStep(target("book:1"), inSeries)).toEqual({
        type: "changeSeries",
        seriesId: null,
        next: target("book:1", true),
      });
    });
  });

  const firstVolume: PendingFocus = { kind: "firstVolume" };
  const seriesCard: PendingFocus = { kind: "seriesCard", seriesId: 50 };

  it.each([
    ["the first volume", firstVolume, view(), finish(0)],
    ["the series' card", seriesCard, view(), finish(2)],
    [
      "the first item when the card is not listed",
      { ...seriesCard, seriesId: 51 },
      view(),
      finish(0),
    ],
    ["nothing before the grid", seriesCard, view({ hasGrid: false }), wait],
    ["nothing while the list is empty", firstVolume, view({ items: [] }), wait],
    ["no item after a failed load", seriesCard, view({ status: "failed" }), finish(null)],
  ])("after a change of the series, focuses %s", (_name, pending, shown, step) => {
    expect(nextPendingFocusStep(pending, shown)).toEqual(step);
  });
});
