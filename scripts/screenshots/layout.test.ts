import { describe, expect, it } from "vitest";
import { type BookshelfLayoutSnapshot, isBookshelfGridLaidOut } from "./layout";

function makeRowSnapshot(
  overrides: Partial<BookshelfLayoutSnapshot> = {},
): BookshelfLayoutSnapshot {
  return {
    rootWidth: 1280,
    gridWidth: 1080,
    cardRects: [
      { left: 257, top: 120, width: 174, height: 284 },
      { left: 447, top: 120, width: 174, height: 284 },
      { left: 637, top: 120, width: 174, height: 284 },
      { left: 827, top: 120, width: 174, height: 284 },
    ],
    ...overrides,
  };
}

describe("isBookshelfGridLaidOut", () => {
  it("accepts a settled single-row layout with four horizontally separated cards", () => {
    expect(isBookshelfGridLaidOut(makeRowSnapshot(), 4)).toBe(true);
  });

  it("tolerates subpixel vertical differences within 2px", () => {
    const snapshot = makeRowSnapshot({
      cardRects: [
        { left: 257, top: 120.0, width: 174, height: 284 },
        { left: 447, top: 120.5, width: 174, height: 284 },
        { left: 637, top: 119.5, width: 174, height: 284 },
        { left: 827, top: 120.2, width: 174, height: 284 },
      ],
    });
    expect(isBookshelfGridLaidOut(snapshot, 4)).toBe(true);
  });

  it("rejects single-column stacked cards before ResizeObserver updates columnCount", () => {
    const singleColumn = makeRowSnapshot({
      cardRects: [
        { left: 208, top: 120, width: 174, height: 284 },
        { left: 208, top: 420, width: 174, height: 284 },
        { left: 208, top: 720, width: 174, height: 284 },
        { left: 208, top: 1020, width: 174, height: 284 },
      ],
    });
    expect(isBookshelfGridLaidOut(singleColumn, 4)).toBe(false);
  });

  it("rejects wrapped multi-row layouts while Allotment is still resizing", () => {
    const twoByTwo = makeRowSnapshot({
      cardRects: [
        { left: 257, top: 120, width: 174, height: 284 },
        { left: 447, top: 120, width: 174, height: 284 },
        { left: 257, top: 420, width: 174, height: 284 },
        { left: 447, top: 420, width: 174, height: 284 },
      ],
    });
    expect(isBookshelfGridLaidOut(twoByTwo, 4)).toBe(false);
  });

  it("rejects when the grid pane has not expanded beside the sidebar", () => {
    expect(isBookshelfGridLaidOut(makeRowSnapshot({ gridWidth: 600 }), 4)).toBe(false);
    expect(isBookshelfGridLaidOut(makeRowSnapshot({ rootWidth: 0, gridWidth: 0 }), 4)).toBe(false);
  });

  it("rejects when fewer cards are rendered or any card has zero dimensions", () => {
    expect(
      isBookshelfGridLaidOut(
        makeRowSnapshot({ cardRects: makeRowSnapshot().cardRects.slice(0, 3) }),
        4,
      ),
    ).toBe(false);

    const zeroSized = makeRowSnapshot({
      cardRects: makeRowSnapshot().cardRects.map((rect, i) =>
        i === 0 ? { ...rect, width: 0 } : rect,
      ),
    });
    expect(isBookshelfGridLaidOut(zeroSized, 4)).toBe(false);
  });
});
