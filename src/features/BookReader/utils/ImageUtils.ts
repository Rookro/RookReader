import { getImage, getImageMagnified, getImagePreview } from "../../../bindings/binaryApi";
import type { ErrorCode } from "../../../types/Error";
import { Image } from "../../../types/Image";
import { type SlotBox, sameBox } from "./pageSlots";

/**
 * Cache for an image.
 */
export class ImageCacheItem {
  constructor(
    /** Width of the image. */
    public width: number,
    /** Height of the image. */
    public height: number,
    /** URL of the preview image. */
    public previewUrl?: string,
    /** URL of the image. */
    public fullUrl?: string,
  ) {}

  /**
   * The decoded element for the URL the item displays now; it keeps the decoded bitmap
   * alive until the page is shown.
   */
  decoded?: HTMLImageElement;

  /** The box `fullUrl` was fitted for, in device pixels. */
  box?: SlotBox;

  /**
   * Returns the full URL if available, otherwise the preview URL.
   */
  get url(): string | undefined {
    return this.fullUrl || this.previewUrl;
  }
}

/**
 * Whether a cache item holds the full page fitted to a box.
 *
 * @param item The cache item, or undefined when the page has none.
 * @param box The box the page is drawn into.
 * @returns True when the item has a full image fitted to `box`.
 */
export const isLoadedFor = (item: ImageCacheItem | undefined, box: SlotBox): boolean =>
  item?.fullUrl !== undefined && sameBox(item.box, box);

/**
 * Revokes the object URLs (preview and full) held by a single cache item.
 *
 * @param item - The cache item whose `previewUrl`/`fullUrl` object URLs should be revoked.
 */
export const revokeCacheItemUrls = (item: ImageCacheItem) => {
  if (item.previewUrl) {
    URL.revokeObjectURL(item.previewUrl);
  }
  if (item.fullUrl) {
    URL.revokeObjectURL(item.fullUrl);
  }
  item.decoded = undefined;
};

/**
 * Layout for displaying images.
 */
export interface ViewLayout {
  /** First image in the layout. */
  firstImage?: ImageCacheItem;
  /** Entry name of the first page in the layout. */
  firstEntry?: string;
  /** Second image in the layout. */
  secondImage?: ImageCacheItem;
  /** Entry name of the second page in the layout, for a spread. */
  secondEntry?: string;
  /**
   * Why the first page has no image, when it failed. Carried in the layout so the reader
   * sees the reason in that page's own place, which is what says *which* page failed.
   */
  firstError?: ErrorCode;
  /** Why the second page has no image, when it failed. */
  secondError?: ErrorCode;
  /** Is the layout a spread (two pages). */
  isSpread: boolean;
  /** Increment for the next index. */
  nextIndexIncrement: number;
}
/**
 * Decision for a single display unit, independent of whether its images are loaded.
 */
export interface UnitDecision {
  /** Is the unit a spread (two pages). */
  isSpread: boolean;
  /** Increment for the next index. */
  nextIndexIncrement: number;
}

/**
 * Settings for the viewer.
 */
export interface ViewerSettings {
  /** Is the viewer in two-page view mode. */
  isTwoPagedView: boolean;
  /** Is the first page displayed in single view mode. */
  isFirstPageSingleView: boolean;
  /** Direction of the viewer. */
  direction: "ltr" | "rtl";
  /** Enable preview. */
  enablePreview: boolean;
  /** The number of pages to preload in each direction. */
  preloadPageCount: number;
}

/**
 * Fetches an image blob from the backend, fitted to the box it is drawn into.
 *
 * @param containerPath The path of the container file.
 * @param entryName The name of the entry to fetch.
 * @param box The box the page is drawn into, in device pixels.
 * @param generation The reader's display generation; a newer one cancels older queued requests.
 * @returns The fetched image, or undefined when there was nothing to ask for.
 * @throws {CommandError} When the backend could not produce the image. Swallowing it here
 *   is what left the viewer on the previous page with nothing to say about this one.
 */
export const fetchImageBlob = async (
  containerPath: string,
  entryName: string,
  box: SlotBox,
  generation: number,
): Promise<Image | undefined> => {
  if (!containerPath || !entryName || containerPath.length === 0 || entryName.length === 0) {
    return undefined;
  }
  const response = await getImage(containerPath, entryName, box.width, box.height, generation);
  return new Image(response);
};

/**
 * Fetches a page fitted to its box times `zoom`, for the loupe.
 *
 * The pair of {@link fetchImageBlob}: that one asks for the page fitted to its box, this
 * one for the same box scaled by `zoom`.
 *
 * @param containerPath The path of the container file.
 * @param entryName The name of the entry to fetch.
 * @param box The box the page is drawn into, in device pixels.
 * @param zoom The loupe's magnification factor.
 * @returns The fetched image, or undefined when there was nothing to ask for.
 * @throws {CommandError} When the backend could not produce the image.
 */
export const fetchImageMagnifiedBlob = async (
  containerPath: string,
  entryName: string,
  box: SlotBox,
  zoom: number,
): Promise<Image | undefined> => {
  if (!containerPath || !entryName || containerPath.length === 0 || entryName.length === 0) {
    return undefined;
  }
  const response = await getImageMagnified(containerPath, entryName, box.width, box.height, zoom);
  return new Image(response);
};

/**
 * Fetches an image preview blob from the backend.
 *
 * The backend distinguishes "no preview was made" (an empty response) from "the request
 * failed" (an error), and so does this: a caller that stops asking for previews after an
 * empty answer must not also stop after a transient failure.
 *
 * @param containerPath The path of the container file.
 * @param entryName The name of the entry to fetch.
 * @param box The box the page is drawn into: a page already cached for it needs no preview.
 * @param generation The reader's display generation; a newer one cancels older queued requests.
 * @returns The fetched image, null if the backend produced no preview, or undefined when
 *   there was nothing to ask for.
 * @throws {CommandError} When the request itself failed.
 */
export const fetchImagePreviewBlob = async (
  containerPath: string,
  entryName: string,
  box: SlotBox,
  generation: number,
): Promise<Image | null | undefined> => {
  if (!containerPath || !entryName || containerPath.length === 0 || entryName.length === 0) {
    return undefined;
  }
  const response = await getImagePreview(
    containerPath,
    entryName,
    box.width,
    box.height,
    generation,
  );
  if (response.byteLength === 0) {
    return null;
  }
  return new Image(response);
};

/**
 * Creates a blob URL from an image.
 *
 * @param image The image to create a blob URL for.
 * @returns The blob URL.
 */
export const createBlobUrl = (image: Image): string => {
  // `data` is already a view past the header; the blob copies it once, so no second copy here.
  const blob = new Blob([image.data]);
  return URL.createObjectURL(blob);
};

/**
 * Creates an ImageCacheItem from an image.
 *
 * @param image The image to create an ImageCacheItem from.
 * @param isPreview Whether the image is a preview.
 * @returns The created ImageCacheItem.
 */
export const createImageCacheItem = (image: Image, isPreview: boolean): ImageCacheItem => {
  const url = createBlobUrl(image);
  return new ImageCacheItem(
    image.width,
    image.height,
    isPreview ? url : undefined,
    !isPreview ? url : undefined,
  );
};

/**
 * Builds a single-page (non-spread) layout for an already-loaded first image.
 *
 * @param firstImage The cached first image to display alone.
 * @param firstEntry The entry name of the first page.
 * @returns A single-page ViewLayout that advances by one index.
 */
export const buildSinglePageLayout = (
  firstImage: ImageCacheItem,
  firstEntry: string,
): ViewLayout => ({
  firstImage,
  firstEntry,
  isSpread: false,
  nextIndexIncrement: 1,
});

/**
 * Decision shared by every single-page unit.
 *
 * Exported because it is also the viewer's fallback while a book is still being measured:
 * a guessed pairing would be a coin flip on parity, and correcting one swaps the facing
 * page under the reader, where single pages can only gain one.
 */
export const SINGLE_UNIT: UnitDecision = { isSpread: false, nextIndexIncrement: 1 };
/**
 * Attaches cached images, and the reasons the missing ones are missing, to a unit decision.
 *
 * A page is settled once it has either an image or a reason it has none, so a page that
 * failed no longer holds the whole unit back: its facing page is shown as usual and the
 * failure is named in the failed page's own place.
 *
 * @param unit The decided unit.
 * @param currentIndex The index the unit starts at.
 * @param entries The list of entry names.
 * @param cache The image cache.
 * @param failures Why each page that failed could not be loaded, by entry name.
 * @returns The layout, or null while a page is neither cached nor failed.
 */
export const buildUnitLayout = (
  unit: UnitDecision,
  currentIndex: number,
  entries: string[],
  cache: Map<string, ImageCacheItem>,
  failures: ReadonlyMap<string, ErrorCode>,
): ViewLayout | null => {
  // An image beats a reason: a page that came out of its preview is on screen, whatever
  // became of the request for the full one.
  const firstEntry = entries[currentIndex];
  const firstImage = cache.get(firstEntry);
  const firstError = firstImage ? undefined : failures.get(firstEntry);

  if (!firstImage && firstError === undefined) {
    return null;
  }

  if (!unit.isSpread) {
    return {
      firstImage,
      firstEntry,
      firstError,
      isSpread: false,
      nextIndexIncrement: unit.nextIndexIncrement,
    };
  }

  const secondEntry = entries[currentIndex + 1];
  const secondImage = cache.get(secondEntry);
  const secondError = secondImage ? undefined : failures.get(secondEntry);

  if (!secondImage && secondError === undefined) {
    return null;
  }

  return {
    firstImage,
    firstEntry,
    secondImage,
    secondEntry,
    firstError,
    secondError,
    isSpread: true,
    nextIndexIncrement: unit.nextIndexIncrement,
  };
};

/**
 * Every display unit of a book, precomputed from a complete set of page dimensions.
 */
export interface UnitChain {
  /** Unit start indices, ascending. */
  starts: number[];
  /** Unit start index to that unit's decision. */
  units: Map<number, UnitDecision>;
}

/**
 * Reports whether an archive's first image is the book's front cover.
 *
 * A landscape image is a photograph of one physical spread, so it always begins on an
 * even page. With `P(i) = P(0) + pagesBefore(i)`, and only two candidates for `P(0)` —
 * 1 with a cover and 2 without — a single landscape image settles which one it is.
 *
 * This holds only while no pages are missing, so landscape images that disagree are
 * proof that one is; detection then gives up rather than guess.
 *
 * @param landscape Whether each page is wider than it is tall, in entry order.
 * @returns Whether the first image is the cover, or null when the archive offers no
 *   evidence or contradicts itself.
 */
export const detectCoverPresence = (landscape: boolean[]): boolean | null => {
  let pagesBefore = 0;
  let detected: boolean | null = null;

  for (const isLandscape of landscape) {
    if (isLandscape) {
      // P(i) has to be even: with P(0) = 1 that needs an odd number of pages before it,
      // with P(0) = 2 an even one.
      const hasCover = pagesBefore % 2 === 1;
      if (detected === null) {
        detected = hasCover;
      } else if (detected !== hasCover) {
        return null;
      }
    }
    pagesBefore += isLandscape ? 2 : 1;
  }

  return detected;
};

/**
 * Builds the unit chain for a whole book from its pages' physical page numbers.
 *
 * The first image is physical page 1 when the archive includes the front cover and page 2
 * when it does not; a landscape image is a photograph of one spread and so occupies two
 * physical pages, a portrait image one. A screen starts at page 1 (the cover, shown alone)
 * and at every even page, which is what makes two facing pages share a screen.
 *
 * @param landscape Whether each page is wider than it is tall, in entry order.
 * @param settings The settings that decide the pairing.
 * @param hasCover Whether the archive's first image is the book's front cover.
 * @returns The chain covering every index from 0 to the last page.
 */
export const buildUnitChain = (
  landscape: boolean[],
  settings: Pick<ViewerSettings, "isTwoPagedView">,
  hasCover: boolean,
): UnitChain => {
  const units = new Map<number, UnitDecision>();
  const starts: number[] = [];
  const isLandscape = (i: number): boolean => landscape[i] === true;

  let page = hasCover ? 1 : 2;
  let index = 0;
  while (index < landscape.length) {
    // Only an even page faces the page after it, and only two portrait images can share
    // a screen — a landscape image is already a whole spread.
    const pairs =
      settings.isTwoPagedView &&
      page % 2 === 0 &&
      !isLandscape(index) &&
      index + 1 < landscape.length &&
      !isLandscape(index + 1);

    const unit = pairs ? { isSpread: true, nextIndexIncrement: 2 } : SINGLE_UNIT;
    units.set(index, unit);
    starts.push(index);
    page += isLandscape(index) ? 2 : unit.nextIndexIncrement;
    index += unit.nextIndexIncrement;
  }

  return { starts, units };
};
