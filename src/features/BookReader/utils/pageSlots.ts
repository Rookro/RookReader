import type { ErrorCode } from "../../../types/Error";
import type { DisplaySize } from "../hooks/useDisplaySize";
import type { ViewLayout } from "./ImageUtils";

/** The slot width of a page shown alone, as a fraction of the reader's width. */
export const WHOLE_WIDTH = 1;

/** The slot width of each page of a spread, as a fraction of the reader's width. */
export const HALF_WIDTH = 0.5;

/**
 * CSS custom property on the reader container holding the live CSS pixel width of a
 * page shown alone. Written imperatively by `useDisplaySize` so single-page slots stay
 * aligned to whole device pixels without triggering React re-renders.
 */
export const WHOLE_SLOT_WIDTH_VAR = "--reader-whole-slot-width";

/**
 * CSS custom property on the reader container holding the live CSS pixel width of one
 * half of a spread. Written imperatively by `useDisplaySize` so spread slots resize on
 * the same frame without React re-renders.
 */
export const HALF_SLOT_WIDTH_VAR = "--reader-half-slot-width";

/**
 * CSS custom property on the reader container holding the live CSS pixel height of a
 * slot in whole device pixels. Written imperatively by `useDisplaySize` so fractional
 * container heights at HiDPI scales (for example `618.5` device pixels at 175%) never
 * force `object-fit: contain` to scale height-bound pages by a fraction of a pixel.
 */
export const SLOT_HEIGHT_VAR = "--reader-slot-height";

/**
 * Tolerance in device pixels for `Math.floor` in {@link deviceArea}.
 *
 * `getBoundingClientRect()` returns float32-quantized CSS pixels, so an exact integer
 * device-pixel edge can round-trip up to ~`3.7e-4` device pixels below the integer at
 * 175% DPR up to 8K. `1e-3` rescues float32 round-trip error while still flooring every
 * real fractional device pixel (smallest LayoutUnit / quarter-pixel step is >= 0.0156).
 */
const DEVICE_PIXEL_EPSILON = 1e-3;

/** The box a page is drawn into, in device pixels. */
export interface SlotBox {
  /** The box's width. */
  width: number;
  /** The box's height. */
  height: number;
}

/**
 * Converts a CSS box to whole device pixels that fit inside the container.
 *
 * Exact to the pixel, not rounded to a coarser step, and floored rather than rounded up:
 * a page even half a device pixel larger than its slot is scaled down by the browser
 * (`object-fit: contain`), which produces screentone beat bands and asymmetric 1 px
 * horizontal snapping between spread halves at fractional DPR (such as 175%).
 *
 * @param css The element's CSS box dimensions.
 * @param ratio The device pixel ratio (must be > 0; callers normalize 0 or unset to 1).
 * @returns The box in whole device pixels.
 */
export const deviceArea = (css: { width: number; height: number }, ratio: number): DisplaySize => ({
  width: Math.max(0, Math.floor(css.width * ratio + DEVICE_PIXEL_EPSILON)),
  height: Math.max(0, Math.floor(css.height * ratio + DEVICE_PIXEL_EPSILON)),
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
 * Computes a slot's live placement (`left`, `width`, and `height`) in CSS pixels.
 *
 * Shared by `useDisplaySize` (which publishes the live slot dimensions as
 * {@link WHOLE_SLOT_WIDTH_VAR}, {@link HALF_SLOT_WIDTH_VAR}, and {@link SLOT_HEIGHT_VAR})
 * and `lensDraws` (which places pages inside the loupe), guaranteeing both match the
 * whole-device-pixel {@link slotBox} on both axes at rest and track resizes together.
 *
 * Reusing `slotBox(area, slot.left).width` as the right slot's `left` relies on the two
 * spread slots sitting side-by-side from `0` with no gap (`right.left === left.width`,
 * including when `area.width === 1`).
 *
 * @param slot The slot's fractional `left` and `width`.
 * @param reader The reader area's CSS dimensions.
 * @param ratio The device pixel ratio (must be > 0; callers normalize 0 or unset to 1).
 * @returns The slot's `left` edge, `width`, and `height` in CSS pixels.
 */
export const slotRect = (
  slot: Pick<PageSlot, "left" | "width">,
  reader: { width: number; height: number },
  ratio: number,
): { left: number; width: number; height: number } => {
  const area = deviceArea(reader, ratio);
  const height = area.height / ratio;
  if (slot.width === WHOLE_WIDTH) {
    return { left: 0, width: area.width / ratio, height };
  }
  return {
    left: slot.left === 0 ? 0 : slotBox(area, slot.left).width / ratio,
    width: slotBox(area, slot.width).width / ratio,
    height,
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
