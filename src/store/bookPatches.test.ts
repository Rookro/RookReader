import { describe, expect, it } from "vitest";
import { createMockBookWithState } from "../test/factories";
import { patchReadingState, patchThumbnail } from "./bookPatches";

describe("bookPatches", () => {
  const state = {
    bookId: 2,
    lastReadPageIndex: 7,
    cfi: "epubcfi(/6/4)",
    progress: 0.5,
    lastOpenedAt: "2026-12-28T00:00:00Z",
  };
  const list = () => [createMockBookWithState({ id: 1 }), createMockBookWithState({ id: 2 })];

  it("takes over a reading state", () => {
    const books = list();
    patchReadingState(books, state);
    expect(books).toEqual([
      createMockBookWithState({ id: 1 }),
      createMockBookWithState({
        id: 2,
        lastReadPageIndex: 7,
        cfi: "epubcfi(/6/4)",
        progress: 0.5,
        lastOpenedAt: "2026-12-28T00:00:00Z",
      }),
    ]);
  });

  it("keeps the time of a reading state that brings none", () => {
    const books = list();
    patchReadingState(books, { ...state, lastOpenedAt: null });
    expect(books[1].lastReadPageIndex).toBe(7);
    expect(books[1].lastOpenedAt).toBe("2026-03-18T12:00:00Z");
  });

  it("takes over a cover", () => {
    const books = list();
    patchThumbnail(books, { bookId: 2, thumbnailPath: "2.jpg" });
    expect(books.map((book) => book.thumbnailPath)).toEqual([null, "2.jpg"]);
  });

  it("changes nothing for a book that is not listed", () => {
    const books = list();
    patchReadingState(books, { ...state, bookId: 3 });
    patchThumbnail(books, { bookId: 3, thumbnailPath: "3.jpg" });
    expect(books).toEqual(list());
  });
});
