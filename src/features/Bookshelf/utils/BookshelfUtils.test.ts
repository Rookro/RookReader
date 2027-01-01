import { describe, expect, it } from "vitest";
import { createMockBookWithState, createMockSeries } from "../../../test/factories";
import {
  buildGridItems,
  type GridItem,
  type GridItemsParams,
  sortByGridItem,
} from "./BookshelfUtils";

describe("BookshelfUtils", () => {
  describe("sortByGridItem", () => {
    const book1 = createMockBookWithState({
      id: 1,
      displayName: "Book A",
      createdAt: "2023-11-01T00:00:00Z",
    });
    const book2 = createMockBookWithState({
      id: 2,
      displayName: "Book B",
      createdAt: "2023-12-01T00:00:00Z",
    });
    const series1 = createMockSeries({
      id: 1,
      name: "Series A",
      createdAt: "2023-01-01T00:00:00Z",
    });
    const series2 = createMockSeries({
      id: 2,
      name: "Series B",
      createdAt: "2023-01-02T00:00:00Z",
    });

    const gridBook1: GridItem = { type: "book", data: book1 };
    const gridBook2: GridItem = { type: "book", data: book2 };
    const gridSeries1: GridItem = { type: "series", data: series1, books: [], matches: null };
    const gridSeries2: GridItem = { type: "series", data: series2, books: [], matches: null };

    describe("name sorting", () => {
      it("should sort books by name_asc", () => {
        expect(sortByGridItem(gridBook1, gridBook2, "name_asc")).toBeLessThan(0);
      });

      it("should sort series by name_desc", () => {
        expect(sortByGridItem(gridSeries1, gridSeries2, "name_desc")).toBeGreaterThan(0);
      });

      it("should sort book and series by name_asc", () => {
        expect(sortByGridItem(gridBook1, gridSeries1, "name_asc")).toBeLessThan(0); // "Book A" vs "Series A"
      });

      it("should fall back to id when book names are equal", () => {
        const x: GridItem = {
          type: "book",
          data: createMockBookWithState({ id: 1, displayName: "Same" }),
        };
        const y: GridItem = {
          type: "book",
          data: createMockBookWithState({ id: 2, displayName: "Same" }),
        };
        expect(sortByGridItem(x, y, "name_asc")).toBeLessThan(0);
        expect(sortByGridItem(x, y, "name_desc")).toBeGreaterThan(0);
      });

      // Both id orders, so neither direction can pass on the ids alone.
      it.each([
        [9, 1],
        [1, 9],
      ])(
        "should put series %i before book %i of the same name in both directions",
        (seriesId, bookId) => {
          const series: GridItem = {
            type: "series",
            data: createMockSeries({ id: seriesId, name: "Same" }),
            books: [],
            matches: null,
          };
          const book: GridItem = {
            type: "book",
            data: createMockBookWithState({ id: bookId, displayName: "Same" }),
          };
          expect(sortByGridItem(series, book, "name_asc")).toBeLessThan(0);
          expect(sortByGridItem(series, book, "name_desc")).toBeLessThan(0);
        },
      );
    });

    describe("date sorting", () => {
      it("should sort series by date_asc", () => {
        expect(sortByGridItem(gridSeries1, gridSeries2, "date_asc")).toBeLessThan(0);
      });

      it("should sort series by date_desc", () => {
        expect(sortByGridItem(gridSeries1, gridSeries2, "date_desc")).toBeGreaterThan(0);
      });

      it("should sort books by their real createdAt (date_asc)", () => {
        // book1 createdAt 2023-11-01 is older than book2 2023-12-01.
        expect(sortByGridItem(gridBook1, gridBook2, "date_asc")).toBeLessThan(0);
      });

      it("should interleave books and series by real createdAt, not by type", () => {
        // book1 createdAt 2023-11-01 is newer than series1 2023-01-01, so the
        // older series comes first in date_asc and the newer book first in date_desc.
        expect(sortByGridItem(gridBook1, gridSeries1, "date_asc")).toBeGreaterThan(0);
        expect(sortByGridItem(gridBook1, gridSeries1, "date_desc")).toBeLessThan(0);
      });

      it("should fall back to ID if dates are equal", () => {
        const series3 = createMockSeries({
          id: 3,
          name: "Series C",
          createdAt: "2023-01-01T00:00:00Z",
        });
        const gridSeries3: GridItem = { type: "series", data: series3, books: [], matches: null };

        // gridSeries1 and gridSeries3 have same createdAt
        expect(sortByGridItem(gridSeries1, gridSeries3, "date_asc")).toBeLessThan(0); // 1 - 3
        expect(sortByGridItem(gridSeries1, gridSeries3, "date_desc")).toBeGreaterThan(0); // 3 - 1
      });

      it("should order a series before a book created later in the same second", () => {
        // The ids point the other way, so only the instants can give this order.
        const series = createMockSeries({ id: 9, name: "S", createdAt: "2023-01-01T00:00:05Z" });
        const book = createMockBookWithState({ id: 1, createdAt: "2023-01-01T00:00:05.500Z" });
        const gridSeries: GridItem = { type: "series", data: series, books: [], matches: null };
        const gridBook: GridItem = { type: "book", data: book };

        expect(sortByGridItem(gridSeries, gridBook, "date_asc")).toBeLessThan(0);
        expect(sortByGridItem(gridSeries, gridBook, "date_desc")).toBeGreaterThan(0);
      });

      // Both id orders, so neither direction can pass on the ids alone.
      it.each([
        [9, 1],
        [1, 9],
      ])(
        "should put series %i before book %i of the same createdAt in both directions",
        (seriesId, bookId) => {
          const createdAt = "2023-01-01T00:00:05Z";
          const series: GridItem = {
            type: "series",
            data: createMockSeries({ id: seriesId, name: "S", createdAt }),
            books: [],
            matches: null,
          };
          const book: GridItem = {
            type: "book",
            data: createMockBookWithState({ id: bookId, createdAt }),
          };
          expect(sortByGridItem(series, book, "date_asc")).toBeLessThan(0);
          expect(sortByGridItem(series, book, "date_desc")).toBeLessThan(0);
        },
      );
    });
  });

  describe("buildGridItems", () => {
    const seriesA = createMockSeries({
      id: 10,
      name: "Series A",
      createdAt: "2023-01-01T00:00:00Z",
    });
    const vol2 = createMockBookWithState({
      id: 1,
      displayName: "Vol 2",
      seriesId: 10,
      seriesOrder: 2,
      tagIds: [1],
    });
    const vol1 = createMockBookWithState({
      id: 2,
      displayName: "Vol 1",
      seriesId: 10,
      seriesOrder: 1,
      tagIds: [],
    });
    const orphan = createMockBookWithState({
      id: 3,
      displayName: "Orphan",
      seriesId: 99,
      tagIds: [],
    });
    const standalone = createMockBookWithState({
      id: 4,
      displayName: "Standalone",
      seriesId: null,
      tagIds: [1],
    });

    const params: GridItemsParams = {
      books: [vol2, orphan, standalone, vol1],
      allSeries: [seriesA],
      tagId: null,
      selectedSeriesId: null,
      searchText: "",
      sortOrder: "name_asc",
    };

    const names = (items: GridItem[]) =>
      items.map((item) => (item.type === "series" ? item.data.name : item.data.displayName));

    it("groups books by series and lists them with the standalone books, sorted", () => {
      const items = buildGridItems(params);

      expect(names(items)).toEqual(["Orphan", "Series A", "Standalone"]);
      const series = items.find((item) => item.type === "series");
      expect(series?.type === "series" && series.books).toEqual([vol2, vol1]);
    });

    it("shows a book as standalone when its series is unknown", () => {
      const items = buildGridItems(params);
      expect(
        items.find((item) => item.type === "book" && item.data.id === orphan.id),
      ).toBeDefined();
    });

    it("lists only the selected series' books in series order when drilling down", () => {
      const items = buildGridItems({ ...params, selectedSeriesId: 10 });
      expect(names(items)).toEqual(["Vol 1", "Vol 2"]);
      expect(items.every((item) => item.type === "book")).toBe(true);
    });

    it("filters by tag before grouping", () => {
      const items = buildGridItems({ ...params, tagId: 1 });

      // Vol 1 has no tag, so the series only carries Vol 2.
      expect(names(items)).toEqual(["Series A", "Standalone"]);
      const series = items.find((item) => item.type === "series");
      expect(series?.type === "series" && series.books).toEqual([vol2]);
    });

    describe("search", () => {
      const saga = createMockSeries({ id: 20, name: "Saga" });
      const dawn = createMockBookWithState({
        id: 5,
        displayName: "Dawn",
        seriesId: 20,
        seriesOrder: 1,
        tagIds: [1],
      });
      const dusk = createMockBookWithState({
        id: 6,
        displayName: "Dusk 05",
        seriesId: 20,
        seriesOrder: 2,
        tagIds: [],
      });
      const search = (searchText: string, more: Partial<GridItemsParams> = {}) =>
        buildGridItems({
          ...params,
          books: [dawn, dusk, standalone],
          allSeries: [saga],
          searchText,
          ...more,
        });

      it.each([
        ["a volume's title", "dusk"],
        ["the series' name and a volume's title together", "saga 05"],
      ])("finds a series by %s, and tells which volumes match", (_what, text) => {
        expect(search(text)).toEqual([
          { type: "series", data: saga, books: [dawn, dusk], matches: [dusk] },
        ]);
      });

      it.each([
        ["the text is in the series' name", "saga"],
        ["there is no text", " "],
      ])("tells no matching volumes when %s", (_what, text) => {
        expect(search(text)[0]).toEqual({
          type: "series",
          data: saga,
          books: [dawn, dusk],
          matches: null,
        });
      });

      it("does not put a match together from two volumes", () => {
        expect(search("dawn dusk")).toEqual([]);
      });

      it("looks only at the volumes with the chosen tag", () => {
        expect(search("dusk", { tagId: 1 })).toEqual([]);
      });

      it.each([
        ["saga", ["Dawn", "Dusk 05"]],
        ["dusk", ["Dusk 05"]],
        ["saga dusk", ["Dusk 05"]],
        ["zzz", []],
      ])("lists, inside the series, for %s: %j", (text, volumes) => {
        expect(names(search(text, { selectedSeriesId: 20 }))).toEqual(volumes);
      });
    });

    describe("last_read_desc", () => {
      const read = (id: number, displayName: string, lastOpenedAt: string | null, seriesId = 0) =>
        createMockBookWithState({
          id,
          displayName,
          lastOpenedAt,
          seriesId: seriesId || null,
          seriesOrder: id,
        });
      const sorted = (books: ReturnType<typeof read>[], more: Partial<GridItemsParams> = {}) =>
        names(
          buildGridItems({
            ...params,
            books,
            allSeries: [
              createMockSeries({ id: 20, name: "Saga" }),
              createMockSeries({ id: 21, name: "Epic" }),
            ],
            sortOrder: "last_read_desc",
            ...more,
          }),
        );

      it("puts what was read last first, with and without fractions of a second", () => {
        expect(
          sorted([
            read(1, "Old", "2026-12-01T00:00:00Z"),
            read(2, "Second", "2026-12-05T10:00:05Z"),
            read(3, "First", "2026-12-05T10:00:05.500Z"),
          ]),
        ).toEqual(["First", "Second", "Old"]);
      });

      it("counts a series by its volume read last, among those with the chosen tag", () => {
        const volumes = [
          { ...read(1, "Vol 1", "2026-12-03T00:00:00Z", 20), tagIds: [1] },
          read(2, "Vol 2", "2026-12-09T00:00:00Z", 20),
        ];
        const between = { ...read(3, "Between", "2026-12-06T00:00:00Z"), tagIds: [1] };

        expect(sorted([between, ...volumes])).toEqual(["Saga", "Between"]);
        expect(sorted([between, ...volumes], { tagId: 1 })).toEqual(["Between", "Saga"]);
      });

      it("lists what was never read last, by name", () => {
        expect(
          sorted([
            read(1, "Zebra", null),
            read(2, "Vol 1", null, 21),
            read(3, "Apple", "no date"),
            read(4, "Read", "2026-12-01T00:00:00Z"),
          ]),
        ).toEqual(["Read", "Apple", "Epic", "Zebra"]);
      });

      it("orders equal times by name, and equal names with the series first", () => {
        const at = "2026-12-01T00:00:00Z";
        expect(sorted([read(1, "B", at), read(2, "A", at)])).toEqual(["A", "B"]);
        const items = buildGridItems({
          ...params,
          books: [read(1, "Saga", null), read(2, "Vol 1", null, 20)],
          allSeries: [createMockSeries({ id: 20, name: "Saga" })],
          sortOrder: "last_read_desc",
        });
        expect(items.map((item) => item.type)).toEqual(["series", "book"]);
      });
    });

    it("honours the sort order", () => {
      expect(names(buildGridItems({ ...params, sortOrder: "name_desc" }))).toEqual([
        "Standalone",
        "Series A",
        "Orphan",
      ]);
    });
  });
});
