import type { ErrorCode } from "../../../types/Error";
import type { DisplaySize } from "../hooks/useDisplaySize";
import type { ViewLayout } from "./ImageUtils";

/** The slot width of a page shown alone, as a fraction of the reader's width. */
export const WHOLE_WIDTH = 1;

/** The slot width of each page of a spread, as a fraction of the reader's width. */
export const HALF_WIDTH = 0.5;

/**
 * CSS custom property on the reader container holding the live CSS pixel width of one
 * half of a spread. Written imperatively by `useDisplaySize` so spread slots resize on
 * the same frame without React re-renders.
 */
export const HALF_SLOT_WIDTH_VAR = "--reader-half-slot-width";

/** The box a page is drawn into, in device pixels. */
export interface SlotBox {
  /** The box's width. */
  width: number;
  /** The box's height. */
  height: number;
}

/**
 * Converts a CSS box to device pixels, rounded to the nearest pixel.
 *
 * Exact, not rounded to a coarser step. A page even a few percent larger than its box is
 * scaled by the browser at a ratio just under 1, and on a screentone that is a beat: the
 * sample phase drifts across the page, so the tone's contrast rises and falls every
 * 1 / (1 / ratio - 1) pixels — 42 px at 1536 / 1500 — as visible bands. At the exact
 * size the same drift takes the whole page to complete once.
 *
 * @param css The element's CSS box dimensions.
 * @param ratio The device pixel ratio (must be > 0; callers normalize 0 or unset to 1).
 * @returns The box in whole device pixels.
 */
export const deviceArea = (css: { width: number; height: number }, ratio: number): DisplaySize => ({
  width: Math.round(css.width * ratio),
  height: Math.round(css.height * ratio),
});

/**
 * The box of a slot `width` of the reader area wide.
 *
 * @param area The reader area, in device pixels.
 * @param width The slot's width as a fraction of the area's ({@link WHOLE_WIDTH} or {@link HALF_WIDTH}).
 * @returns The slot's box, never narrower than one pixel.
 */
export const slotBox = (area: DisplaySize, width: number): SlotBox => ({
  // floor: an image a pixel wider than its slot would be scaled down to fit.
  width: Math.max(1, Math.floor(area.width * width)),
  height: area.height,
});

/**
 * Computes a slot's live horizontal placement (`left` and `width`) in CSS pixels.
 *
 * Shared by `useDisplaySize` (which publishes the spread half width as
 * {@link HALF_SLOT_WIDTH_VAR}) and `lensDraws` (which places pages inside the loupe),
 * guaranteeing both match the whole-device-pixel {@link slotBox} width at rest and track
 * resizes together.
 *
 * Reusing `slotBox(area, slot.left).width` as the right slot's `left` relies on the two
 * spread slots sitting side-by-side from `0` with no gap (`right.left === left.width`,
 * including when `area.width === 1`).
 *
 * @param slot The slot's fractional `left` and `width`.
 * @param reader The reader area's CSS dimensions.
 * @param ratio The device pixel ratio (must be > 0; callers normalize 0 or unset to 1).
 * @returns The slot's `left` edge and `width` in CSS pixels.
 */
export const slotRect = (
  slot: Pick<PageSlot, "left" | "width">,
  reader: { width: number; height: number },
  ratio: number,
): { left: number; width: number } => {
  if (slot.width === WHOLE_WIDTH) {
    return { left: 0, width: reader.width };
  }
  const area = deviceArea(reader, ratio);
  return {
    left: slot.left === 0 ? 0 : slotBox(area, slot.left).width / ratio,
    width: slotBox(area, slot.width).width / ratio,
  };
};

/**
 * Whether two boxes are the same size.
 *
 * @param a A box, or undefined when there is none.
 * @param b The box to compare with.
 * @returns True when `a` exists and matches `b` on both sides.
 */
export const sameBox = (a: SlotBox | undefined, b: SlotBox): boolean =>
  a !== undefined && a.width === b.width && a.height === b.height;

/** The screen position a page slot occupies. Also its React key and alt-text lookup. */
export type SlotRole = "single" | "left" | "right";

/** Horizontal alignment of a page image within its slot. */
export type SlotAlign = "start" | "center" | "end";

/** One slot on screen: what page or error sits there, and where the reader lays it out. */
export interface PageSlot {
  /** Screen position (`single`, `left`, or `right`). */
  role: SlotRole;
  /** Archive/folder entry name of the page in this slot, when known. */
  entry?: string;
  /** Displayed image URL, once the page has loaded. */
  url?: string;
  /** Failure code when the page could not be loaded. */
  error?: ErrorCode;
  /** Left edge, as a fraction of the reader's width. */
  left: number;
  /** Width, as a fraction of the reader's width. */
  width: number;
  /** Horizontal alignment inside the slot (`start` = left, `end` = right). */
  align: SlotAlign;
}

/** Accessible `alt` text for each slot role. */
export const SLOT_ALT: Record<SlotRole, string> = {
  single: "Single Page",
  left: "Left Page",
  right: "Right Page",
};

/** CSS `object-position` matching each {@link SlotAlign}. */
export const OBJECT_POSITION: Record<SlotAlign, string> = {
  start: "left center",
  center: "center center",
  end: "right center",
};

/**
 * Resolves a {@link ViewLayout} into screen-order slots (left to right).
 *
 * Shared by the reader pane and the loupe canvas so the two cannot disagree on where
 * each page sits.
 *
 * @param layout The displayed layout.
 * @param direction Reading direction (`ltr` puts the first page on the left, `rtl` on the right).
 * @returns One slot for a single page, or two slots (`left`, `right`) for a spread.
 */
export const pageSlots = (layout: ViewLayout, direction: "ltr" | "rtl"): PageSlot[] => {
  const first = {
    entry: layout.firstEntry,
    url: layout.firstImage?.url,
    error: layout.firstError,
  };
  if (!layout.isSpread) {
    return [
      {
        role: "single",
        ...first,
        left: 0,
        width: WHOLE_WIDTH,
        align: "center",
      },
    ];
  }
  const second = {
    entry: layout.secondEntry,
    url: layout.secondImage?.url,
    error: layout.secondError,
  };
  // The pair is in reading order, the screen is not: in RTL the first page is the right one.
  const [left, right] = direction === "ltr" ? [first, second] : [second, first];
  return [
    { role: "left", ...left, left: 0, width: HALF_WIDTH, align: "end" },
    { role: "right", ...right, left: HALF_WIDTH, width: HALF_WIDTH, align: "start" },
  ];
};
