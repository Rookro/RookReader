import { beforeEach, describe, expect, it } from "vitest";
import { isShelfBook, rememberShelfBook } from "./shelfBook";

describe("shelfBook", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("knows the book opened from the bookshelf, and no other", () => {
    expect(isShelfBook(7)).toBe(false);

    rememberShelfBook(7);

    expect(isShelfBook(7)).toBe(true);
    expect(isShelfBook(8)).toBe(false);
  });

  it("forgets it", () => {
    rememberShelfBook(7);
    rememberShelfBook(null);

    expect(isShelfBook(7)).toBe(false);
    expect(localStorage).toHaveLength(0);
  });

  it.each(["", "{", "null", "[7]", "7.5", '"7"'])("takes a stored %j for no book", (stored) => {
    localStorage.setItem("reader-shelf-book", stored);

    expect([0, 7].filter(isShelfBook)).toEqual([]);
  });
});
