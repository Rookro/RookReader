import { describe, expect, it } from "vitest";
import { readingPosition, readShare } from "./readingPosition";

const comic = (lastReadPageIndex: number | null, totalPages: number) => ({
  progress: null,
  lastReadPageIndex,
  totalPages,
});
const novel = (progress: number | null) => ({ progress, lastReadPageIndex: 3, totalPages: 0 });

describe("readingPosition", () => {
  it("counts a comic's page from 1", () => {
    expect(readingPosition(comic(12, 200))).toEqual({ kind: "page", page: 13, total: 200 });
  });

  it("does not go past the last page", () => {
    expect(readingPosition(comic(250, 200))).toEqual({ kind: "page", page: 200, total: 200 });
  });

  it.each([
    [0, 0],
    [0.426, 42],
    [0.999, 99],
    [1, 100],
  ])("rounds a novel's progress of %d down to %d percent", (progress, percent) => {
    expect(readingPosition(novel(progress))).toEqual({ kind: "percent", percent });
  });

  it.each([
    ["a comic without a page index", comic(null, 200)],
    ["a novel without a recorded progress", novel(null)],
  ])("is null for %s", (_, book) => {
    expect(readingPosition(book)).toBeNull();
  });
});

describe("readShare", () => {
  it.each([
    ["half of a comic", comic(49, 100), 0.5],
    ["the first of ten pages", comic(0, 10), 0.1],
    ["a page past the end", comic(250, 200), 1],
    ["an unread comic", comic(null, 100), 0],
    ["a book without pages", comic(0, 0), 0],
    ["a novel", novel(0.426), 0.426],
  ])("is the share of %s", (_, book, share) => {
    expect(readShare(book)).toBe(share);
  });
});
