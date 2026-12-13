import { describe, expect, it } from "vitest";
import { ErrorCode } from "../../../types/Error";
import { ImageCacheItem, type ViewLayout } from "./ImageUtils";
import {
  deviceArea,
  HALF_WIDTH,
  pageSlots,
  sameBox,
  slotBox,
  slotRect,
  WHOLE_WIDTH,
} from "./pageSlots";

const image = (url: string) => new ImageCacheItem(100, 200, undefined, url);

describe("pageSlots", () => {
  it("puts a single page in the full width, centred", () => {
    const layout: ViewLayout = {
      firstImage: image("blob:a"),
      firstEntry: "a.jpg",
      isSpread: false,
      nextIndexIncrement: 1,
    };

    expect(pageSlots(layout, "rtl")).toEqual([
      {
        role: "single",
        entry: "a.jpg",
        url: "blob:a",
        error: undefined,
        left: 0,
        width: 1,
        align: "center",
      },
    ]);
  });

  it("puts the first page right in a right-to-left spread, each pushed to the spine", () => {
    const layout: ViewLayout = {
      firstImage: image("blob:a"),
      firstEntry: "a.jpg",
      secondImage: image("blob:b"),
      secondEntry: "b.jpg",
      isSpread: true,
      nextIndexIncrement: 2,
    };

    expect(pageSlots(layout, "rtl")).toEqual([
      {
        role: "left",
        entry: "b.jpg",
        url: "blob:b",
        error: undefined,
        left: 0,
        width: 0.5,
        align: "end",
      },
      {
        role: "right",
        entry: "a.jpg",
        url: "blob:a",
        error: undefined,
        left: 0.5,
        width: 0.5,
        align: "start",
      },
    ]);
    expect(pageSlots(layout, "ltr").map((slot) => slot.entry)).toEqual(["a.jpg", "b.jpg"]);
  });

  it("keeps a failed page's place with its error and no image", () => {
    const layout: ViewLayout = {
      firstImage: image("blob:a"),
      firstEntry: "a.jpg",
      secondError: ErrorCode.image,
      secondEntry: "b.jpg",
      isSpread: true,
      nextIndexIncrement: 2,
    };

    const [left] = pageSlots(layout, "rtl");
    expect(left).toMatchObject({
      role: "left",
      entry: "b.jpg",
      url: undefined,
      error: ErrorCode.image,
    });
  });
});

describe("slotBox", () => {
  it.each([
    [{ width: 1000, height: 800 }, WHOLE_WIDTH, { width: 1000, height: 800 }],
    [{ width: 1000, height: 800 }, HALF_WIDTH, { width: 500, height: 800 }],
    [{ width: 1001, height: 800 }, HALF_WIDTH, { width: 500, height: 800 }],
    [{ width: 1, height: 800 }, HALF_WIDTH, { width: 1, height: 800 }],
  ])("fits %o at %d to %o", (area, width, expected) => {
    expect(slotBox(area, width)).toEqual(expected);
  });

  it("sameBox compares both sides and treats undefined as different", () => {
    expect(sameBox({ width: 1, height: 2 }, { width: 1, height: 2 })).toBe(true);
    expect(sameBox({ width: 1, height: 3 }, { width: 1, height: 2 })).toBe(false);
    expect(sameBox(undefined, { width: 1, height: 2 })).toBe(false);
  });
});

describe("deviceArea", () => {
  it("floors CSS dimensions to whole device pixels that fit inside the container", () => {
    expect(deviceArea({ width: 999.6, height: 1399.5 }, 1)).toEqual({ width: 999, height: 1399 });
    // Real 175% layout: 353.4285888671875 * 1.75 = 618.50003 -> must floor to 618, not 619.
    expect(deviceArea({ width: 574.419677734375, height: 353.4285888671875 }, 1.75)).toEqual({
      width: 1005,
      height: 618,
    });
    expect(deviceArea({ width: 801.8, height: 640 }, 1.25)).toEqual({ width: 1002, height: 800 });
  });

  it("rescues float32 round-trip error just below an integer device pixel", () => {
    // Math.fround(619 / 1.75) * 1.75 can land ~0.00037 below 619.
    expect(
      deviceArea({ width: Math.fround(1005 / 1.75), height: Math.fround(619 / 1.75) }, 1.75),
    ).toEqual({ width: 1005, height: 619 });
  });

  it("rounds sub-device-pixel sides down to zero", () => {
    expect(deviceArea({ width: 0.3, height: 800 }, 1.25)).toEqual({ width: 0, height: 1000 });
  });
});

describe("slotRect", () => {
  const left = { left: 0, width: HALF_WIDTH };
  const right = { left: HALF_WIDTH, width: HALF_WIDTH };

  it("gives a single page the floored whole-device-pixel width and height", () => {
    // 574.419677734375 * 1.75 = 1005.23 -> 1005 dev px; 353.4285888671875 * 1.75 = 618.5 -> 618 dev px.
    expect(
      slotRect(
        { left: 0, width: WHOLE_WIDTH },
        { width: 574.419677734375, height: 353.4285888671875 },
        1.75,
      ),
    ).toEqual({
      left: 0,
      width: 1005 / 1.75,
      height: 618 / 1.75,
    });
  });

  it("sizes spread halves to whole device pixels on both axes and places right immediately after left", () => {
    // 800.8 * 1.25 = 1001 dev px -> floor(1001 / 2) = 500 dev px = 400 CSS px
    expect(slotRect(left, { width: 800.8, height: 640 }, 1.25)).toEqual({
      left: 0,
      width: 400,
      height: 640,
    });
    expect(slotRect(right, { width: 800.8, height: 640 }, 1.25)).toEqual({
      left: 400,
      width: 400,
      height: 640,
    });

    // 800 * 1.25 = 1000 dev px -> 500 dev px = 400 CSS px
    expect(slotRect(left, { width: 800, height: 640 }, 1.25)).toEqual({
      left: 0,
      width: 400,
      height: 640,
    });
    expect(slotRect(right, { width: 800, height: 640 }, 1.25)).toEqual({
      left: 400,
      width: 400,
      height: 640,
    });

    // 801.8 * 1.25 = 1002.25 -> floor = 1002 dev px -> 501 dev px = 400.8 CSS px
    expect(slotRect(left, { width: 801.8, height: 640 }, 1.25)).toEqual({
      left: 0,
      width: 400.8,
      height: 640,
    });
    expect(slotRect(right, { width: 801.8, height: 640 }, 1.25)).toEqual({
      left: 400.8,
      width: 400.8,
      height: 640,
    });
  });

  it.each([
    [667.4, 1.5, 500 / 1.5], // 667.4 * 1.5 = 1001.1 -> floor = 1001 -> 500 dev px
    [572, 1.75, 500 / 1.75], // 572 * 1.75 = 1001 -> 500 dev px
  ])("handles fractional DPR (%d CSS px @ %d)", (cssWidth, ratio, expectedWidth) => {
    const leftRect = slotRect(left, { width: cssWidth, height: 600 }, ratio);
    const rightRect = slotRect(right, { width: cssWidth, height: 600 }, ratio);
    expect(leftRect).toEqual({ left: 0, width: expectedWidth, height: 600 });
    expect(rightRect).toEqual({ left: expectedWidth, width: expectedWidth, height: 600 });
    expect(rightRect.left).toBe(leftRect.width);
  });

  it("keeps right.left equal to left.width even when device area width is 1", () => {
    const leftRect = slotRect(left, { width: 1, height: 100 }, 1);
    const rightRect = slotRect(right, { width: 1, height: 100 }, 1);
    expect(leftRect).toEqual({ left: 0, width: 1, height: 100 });
    expect(rightRect).toEqual({ left: 1, width: 1, height: 100 });
  });
});
