import { describe, expect, it } from "vitest";
import { initialScrollTop } from "./ScrollUtils";

describe("initialScrollTop", () => {
  // Rows of 300 px in a 600 px viewport, four columns.
  const geometry = { rowHeight: 300, viewportHeight: 600, columnCount: 4 };

  it.each([
    ["the reading book's row inside the saved window keeps it", 10, 8, 500, 500],
    ["a row below the saved window is centred", 10, 20, 0, 1350],
    ["the centred row is clamped at the top", 10, 0, 900, 0],
    ["the centred row is clamped at the bottom", 10, 39, 0, 2400],
    ["content shorter than the viewport starts at the top", 1, 2, 100, 0],
    ["a saved offset beyond the content is clamped", 10, -1, 5000, 2400],
    ["with no reading book the saved offset is kept", 10, -1, 700, 700],
    ["a reading book with nothing saved is centred", 10, 12, 0, 750],
  ])("%s", (_label, rowCount, targetIndex, saved, expected) => {
    expect(initialScrollTop({ ...geometry, rowCount, targetIndex, saved })).toBe(expected);
  });

  it("treats a list as one column with nothing saved", () => {
    // 36 px rows in a 360 px viewport: row 40 of 50 is centred, row 3 is visible at the top.
    expect(
      initialScrollTop({ targetIndex: 40, rowHeight: 36, rowCount: 50, viewportHeight: 360 }),
    ).toBe(1278);
    expect(
      initialScrollTop({ targetIndex: 3, rowHeight: 36, rowCount: 50, viewportHeight: 360 }),
    ).toBe(0);
  });
});
