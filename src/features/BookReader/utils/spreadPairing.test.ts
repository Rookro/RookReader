import { describe, expect, it } from "vitest";
import type { UnitChain, ViewerSettings } from "./ImageUtils";
import {
  assumedChainFrom,
  chainFrom,
  containingUnitStart,
  nextUnitStart,
  previousUnitStart,
  shiftToggleTarget,
  walkUnits,
} from "./spreadPairing";

const twoPaged: ViewerSettings = {
  isTwoPagedView: true,
  isFirstPageSingleView: false,
  direction: "rtl",
  enablePreview: false,
  preloadPageCount: 10,
};

describe("chainFrom", () => {
  it("lets a landscape page prove the cover over the setting", () => {
    // The setting alone (no cover) would give [0, 1, 2, 3].
    expect(chainFrom([false, true, false, false], twoPaged, false).starts).toEqual([0, 1, 2]);
  });

  it("flips the cover when the book is shifted", () => {
    const cover = { ...twoPaged, isFirstPageSingleView: true };
    expect(chainFrom([false, false, false, false], cover, false).starts).toEqual([0, 1, 3]);
    expect(chainFrom([false, false, false, false], cover, true).starts).toEqual([0, 2]);
  });
});

describe("assumedChainFrom", () => {
  it("assumes unloaded pages are portrait and ignores cover detection", () => {
    expect(assumedChainFrom(["a", "b", "c"], new Map(), twoPaged, false).starts).toEqual([0, 2]);
    // Cover detection would give [0, 1, 2].
    expect(
      assumedChainFrom(["a", "b", "c", "d"], new Map([["b", true]]), twoPaged, false).starts,
    ).toEqual([0, 1, 2, 3]);
  });
});

describe("unit stepping", () => {
  // Starts [0, 1, 3]; unit 1 is a spread.
  const chain = chainFrom(
    [false, false, false, false],
    { ...twoPaged, isFirstPageSingleView: true },
    false,
  );

  it("snaps an index inside a unit to that unit's start", () => {
    expect(containingUnitStart(chain, 2)).toBe(1);
    expect(containingUnitStart(chain, 3)).toBeNull();
    expect(containingUnitStart(chain, 0)).toBeNull();
  });

  it("steps forward by the unit's own increment", () => {
    expect(nextUnitStart(chain, 1, 4)).toBe(3);
    expect(nextUnitStart(chain, 3, 4)).toBeNull();
    expect(nextUnitStart(null, 0, 4)).toBe(1);
  });

  it("steps back to the previous unit start", () => {
    expect(previousUnitStart(chain, 3, true)).toBe(1);
    expect(previousUnitStart(chain, 3, false)).toBe(2);
    expect(previousUnitStart(null, 3, true)).toBe(2);
    expect(previousUnitStart(chain, 0, true)).toBeNull();
  });

  it("walks as many steps as it can", () => {
    expect(walkUnits(0, 3, (i) => (i < 2 ? i + 1 : null))).toEqual({ at: 2, moved: 2 });
    expect(walkUnits(0, 1, () => null)).toEqual({ at: 0, moved: 0 });
  });
});

describe("finding a unit start", () => {
  /** A chain with the given starts; the decisions do not matter to the search. */
  const withStarts = (starts: number[]): UnitChain => ({
    starts,
    units: new Map(starts.map((s) => [s, { isSpread: false, nextIndexIncrement: 1 }] as const)),
  });

  it("steps back to the first start", () => {
    expect(previousUnitStart(withStarts([0, 2]), 2, true)).toBe(0);
    expect(previousUnitStart(withStarts([0]), 1, true)).toBe(0);
  });

  it("steps back to the start just below an index between starts", () => {
    expect(previousUnitStart(withStarts([0, 1, 3, 5, 7]), 4, true)).toBe(3);
    expect(containingUnitStart(withStarts([0, 1, 3, 5, 7]), 4)).toBe(3);
  });

  it("steps back to the last start from past it", () => {
    expect(previousUnitStart(withStarts([0, 1, 3]), 9, true)).toBe(3);
    expect(containingUnitStart(withStarts([0, 1, 3]), 4)).toBe(3);
  });

  it("finds no start below the first one", () => {
    expect(containingUnitStart(withStarts([2, 4]), 1)).toBeNull();
    expect(previousUnitStart(withStarts([2, 4]), 1, true)).toBe(0);
  });

  it("falls back when the chain has no starts", () => {
    expect(containingUnitStart(withStarts([]), 3)).toBeNull();
    expect(previousUnitStart(withStarts([]), 3, true)).toBe(2);
  });
});

describe("shiftToggleTarget", () => {
  const portrait = (n: number) => Array.from({ length: n }, () => false);
  const cover = { ...twoPaged, isFirstPageSingleView: true };

  it("keeps the first page on ON and the last page on OFF", () => {
    // base [0,1][2,3][4,5][6,7]; shifted [0][1,2][3,4][5,6][7]
    const base = chainFrom(portrait(8), twoPaged, false);
    const shifted = chainFrom(portrait(8), twoPaged, true);
    expect(shiftToggleTarget(base, shifted, 4, true, null)).toBe(3);
    expect(shiftToggleTarget(shifted, base, 3, false, null)).toBe(4);
  });

  it("reads the unit containing an index that sits inside one", () => {
    const base = chainFrom(portrait(8), twoPaged, false);
    const shifted = chainFrom(portrait(8), twoPaged, true);
    expect(shiftToggleTarget(base, shifted, 5, true, null)).toBe(3);
  });

  it("returns to the cover only with the return point", () => {
    // base [0][1,2][3,4][5]; shifted [0,1][2,3][4,5]
    const base = chainFrom(portrait(6), cover, false);
    const shifted = chainFrom(portrait(6), cover, true);
    expect(shiftToggleTarget(base, shifted, 0, true, null)).toBe(0);
    expect(shiftToggleTarget(shifted, base, 0, false, 0)).toBe(0);
    expect(shiftToggleTarget(shifted, base, 0, false, null)).toBe(1);
    expect(shiftToggleTarget(shifted, base, 2, false, null)).toBe(3);
  });

  it("returns to a last page shown alone only with the return point", () => {
    // base [0,1][2,3]; shifted [0][1,2][3]
    const base = chainFrom(portrait(4), twoPaged, false);
    const shifted = chainFrom(portrait(4), twoPaged, true);
    expect(shiftToggleTarget(shifted, base, 3, false, null)).toBe(2);
    expect(shiftToggleTarget(base, shifted, 2, true, 3)).toBe(3);
    expect(shiftToggleTarget(base, shifted, 2, true, null)).toBe(1);
  });

  it("leaves a landscape page where it is", () => {
    // Detection gives a cover: base [0][1,2][3L][4,5][6]; shifted [0,1][2][3L][4][5,6]
    const landscape = [false, false, false, true, false, false, false];
    const base = chainFrom(landscape, twoPaged, false);
    const shifted = chainFrom(landscape, twoPaged, true);
    expect(shiftToggleTarget(base, shifted, 3, true, null)).toBe(3);
    expect(shiftToggleTarget(shifted, base, 3, false, null)).toBe(3);
  });

  it("round-trips a portrait page left alone next to a landscape page", () => {
    const landscape = [false, false, false, true, false, false, false];
    const base = chainFrom(landscape, twoPaged, false);
    const shifted = chainFrom(landscape, twoPaged, true);
    expect(shiftToggleTarget(shifted, base, 2, false, null)).toBe(1);
    expect(shiftToggleTarget(base, shifted, 1, true, 2)).toBe(2);
    expect(shiftToggleTarget(base, shifted, 1, true, null)).toBe(0);
  });
});
