import { error } from "@tauri-apps/plugin-log";
import { createCommandError, type ErrorCode } from "../../../types/Error";
import type { Image } from "../../../types/Image";
import type { DisplaySize } from "../hooks/useDisplaySize";
import {
  createImageCacheItem,
  fetchImageBlob,
  fetchImagePreviewBlob,
  type ImageCacheItem,
  revokeCacheItemUrls,
  SINGLE_UNIT,
  type UnitChain,
} from "./ImageUtils";
import { HALF_WIDTH, type SlotBox, slotBox, WHOLE_WIDTH } from "./pageSlots";
import { containingUnitStart, nextUnitStart } from "./spreadPairing";

/** A page to load, and the box it is drawn into. */
export interface PageRequest {
  /** The page's entry name. */
  entry: string;
  /** The box the page is drawn into, in device pixels. */
  box: SlotBox;
}

/**
 * The slot width of the page at an index: half in a spread, whole when it is shown alone.
 *
 * @param pairing The pairing that lays the book out.
 * @param index The page's index, a unit start or not.
 * @returns {@link HALF_WIDTH} when the unit containing `index` is a spread, else {@link WHOLE_WIDTH}.
 */
export const slotWidthOf = (pairing: UnitChain, index: number): number => {
  const start = containingUnitStart(pairing, index) ?? index;
  return (pairing.units.get(start) ?? SINGLE_UNIT).isSpread ? HALF_WIDTH : WHOLE_WIDTH;
};

/**
 * The pages of the unit containing an index, from its start, each with its slot box.
 *
 * @param entries The list of entry names.
 * @param index The current index, a unit start or not.
 * @param pairing The pairing that lays the book out.
 * @param area The reader area, in device pixels.
 * @returns One request for a single-page unit, two for a spread.
 */
export const unitPages = (
  entries: string[],
  index: number,
  pairing: UnitChain,
  area: DisplaySize,
): PageRequest[] => {
  const start = containingUnitStart(pairing, index) ?? index;
  const unit = pairing.units.get(start) ?? SINGLE_UNIT;
  const box = slotBox(area, unit.isSpread ? HALF_WIDTH : WHOLE_WIDTH);
  const pages = [{ entry: entries[start], box }];
  if (unit.isSpread && start + 1 < entries.length) {
    pages.push({ entry: entries[start + 1], box });
  }
  return pages;
};

/**
 * The pages to preload around an index, each with its own slot box.
 *
 * @param entries The list of entry names.
 * @param index The current index, a unit start or not.
 * @param buffer How many pages to preload on each side.
 * @param pairing The pairing that lays the book out.
 * @param area The reader area, in device pixels.
 * @returns The pages after the current unit and before it, in reading order, clipped to the book.
 */
export const preloadWindow = (
  entries: string[],
  index: number,
  buffer: number,
  pairing: UnitChain,
  area: DisplaySize,
): { ahead: PageRequest[]; behind: PageRequest[] } => {
  const request = (i: number): PageRequest => ({
    entry: entries[i],
    box: slotBox(area, slotWidthOf(pairing, i)),
  });
  // From the unit's start: on a spread's second page, the first is the current unit's, not behind it.
  const start = containingUnitStart(pairing, index) ?? index;
  const own = unitPages(entries, start, pairing, area).length;
  const last = Math.min(start + buffer, entries.length - 1);
  const ahead: PageRequest[] = [];
  for (let i = start + own; i <= last; i++) {
    ahead.push(request(i));
  }
  const behind: PageRequest[] = [];
  for (let i = Math.max(0, start - buffer); i < start; i++) {
    behind.push(request(i));
  }
  return { ahead, behind };
};

/**
 * The pages the viewer loads for an index: the page itself and, in spread view, the one
 * after it.
 *
 * Built from the index and the two-page setting, never from the unit, so both pages of a
 * spread are already decoded when the pairing lands.
 *
 * @param entries The list of entry names.
 * @param index The current index.
 * @param isTwoPagedView Whether the viewer pairs pages.
 * @returns The entry names to load.
 */
export const pagesToLoad = (
  entries: string[],
  index: number,
  isTwoPagedView: boolean,
): string[] => {
  const pages = [entries[index]];
  if (isTwoPagedView && index + 1 < entries.length) {
    pages.push(entries[index + 1]);
  }
  return pages;
};

/**
 * The pages of the display units after the one at an index, in reading order.
 *
 * @param pairing The pairing being displayed.
 * @param index The start of the current unit.
 * @param entries The list of entry names.
 * @param units How many units after the current one to list.
 * @returns The entry names of those units' pages, ending at the end of the book.
 */
export const pagesAhead = (
  pairing: UnitChain,
  index: number,
  entries: string[],
  units: number,
): string[] => {
  const pages: string[] = [];
  let start = nextUnitStart(pairing, index, entries.length);
  for (let i = 0; i < units && start !== null; i++) {
    pages.push(entries[start]);
    if ((pairing.units.get(start) ?? SINGLE_UNIT).isSpread && start + 1 < entries.length) {
      pages.push(entries[start + 1]);
    }
    start = nextUnitStart(pairing, start, entries.length);
  }
  return pages;
};

/**
 * Decodes an image URL into an element that holds the decoded bitmap.
 *
 * @param url The URL of the image.
 * @returns The decoded element, or undefined if the image could not be decoded.
 */
export const decodeImage = async (url: string): Promise<HTMLImageElement | undefined> => {
  const element = document.createElement("img");
  element.src = url;
  try {
    await element.decode();
    return element;
  } catch {
    // A broken page still reaches the reader as a broken image, and decode() also
    // rejects for reasons that are not errors.
    return undefined;
  }
};

/** What loading one page into the cache came to. */
export type PageLoadResult =
  /** The page is in the cache; `isLandscape` is the loaded image's own shape. */
  | { status: "loaded"; isLandscape: boolean }
  /** The backend could not produce the page. */
  | { status: "failed"; code: ErrorCode }
  /** Nothing was loaded: the load was aborted, or there was nothing to ask for. */
  | { status: "skipped" };

/**
 * Loads a page, or its preview, and adds it to the cache entry for that page. The image is
 * decoded before it is stored, and the entry keeps the decoded element in `decoded`; a
 * preview arriving behind its full page is stored undecoded.
 *
 * @param cache The page cache, edited in place.
 * @param containerPath The path of the container file.
 * @param entry The entry name of the page.
 * @param isPreview Whether to load the page's preview instead of the page.
 * @param generation The reader's display generation; a newer one cancels older queued requests.
 * @param signal Aborts the load; a load aborted at any point stores nothing.
 * @returns What the load came to; see {@link PageLoadResult}.
 */
export const loadPageIntoCache = async (
  cache: Map<string, ImageCacheItem>,
  containerPath: string,
  entry: string,
  isPreview: boolean,
  generation: number,
  signal: AbortSignal,
): Promise<PageLoadResult> => {
  if (signal.aborted) return { status: "skipped" };
  let img: Image | null | undefined;
  try {
    img = await (isPreview ? fetchImagePreviewBlob : fetchImageBlob)(
      containerPath,
      entry,
      generation,
    );
  } catch (e) {
    if (signal.aborted) {
      return { status: "skipped" };
    }
    const commandError = createCommandError(e);
    error(
      `Failed to load ${isPreview ? "a preview" : "an image"} of ${entry}: ` +
        `${commandError.message} (code ${commandError.code})`,
    );
    return { status: "failed", code: commandError.code };
  }
  if (!img || signal.aborted) {
    return { status: "skipped" };
  }
  const newItem = createImageCacheItem(img, isPreview);
  const url = isPreview ? newItem.previewUrl : newItem.fullUrl;
  // A preview behind its full page is never displayed, so it is not worth decoding.
  const image =
    url && !(isPreview && cache.get(entry)?.fullUrl) ? await decodeImage(url) : undefined;
  if (signal.aborted) {
    revokeCacheItemUrls(newItem);
    return { status: "skipped" };
  }
  // Read again: the entry may have changed during the decode.
  const existingItem = cache.get(entry);
  if (existingItem) {
    if (isPreview) {
      existingItem.previewUrl = newItem.previewUrl;
      if (!existingItem.fullUrl) {
        existingItem.decoded = image;
      }
    } else {
      existingItem.fullUrl = newItem.fullUrl;
      existingItem.decoded = image;
    }
  } else {
    newItem.decoded = image;
    cache.set(entry, newItem);
  }
  // The new item's own dimensions: an entry its preview created keeps the preview's.
  return { status: "loaded", isLandscape: newItem.width > newItem.height };
};
