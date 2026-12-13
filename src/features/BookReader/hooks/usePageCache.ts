import { useCallback, useEffect, useRef } from "react";
import { type ImageCacheItem, revokeCacheItemUrls, type ViewLayout } from "../utils/ImageUtils";

/**
 * Revokes every object URL held by the cache entries.
 *
 * @param cache - The image cache whose `previewUrl`/`fullUrl` object URLs should be revoked.
 */
const revokeCacheUrls = (cache: Map<string, ImageCacheItem>) => {
  cache.forEach(revokeCacheItemUrls);
};

/**
 * Retires a page leaving the cache: holds it if it is on screen, or revokes its object URLs
 * at once.
 */
const retirePage = (
  item: ImageCacheItem,
  onScreen: Set<ImageCacheItem>,
  held: Set<ImageCacheItem>,
): void => {
  if (onScreen.has(item)) {
    held.add(item);
  } else {
    revokeCacheItemUrls(item);
  }
};

/** What {@link usePageCache} needs to keep the cache in step with the reader. */
export interface PageCacheOptions {
  /** The path of the container file. */
  containerPath: string;
  /** Entries in the container. */
  entries: string[];
  /** Index of the current image. */
  index: number;
  /** The number of pages preloaded in each direction. */
  preloadPageCount: number;
}

/** The open book's loaded pages. */
export interface PageCache {
  /** The loaded pages by entry name. The same `Map` on every render, edited in place. */
  cache: Map<string, ImageCacheItem>;
  /**
   * Tells the cache which pages are on screen; a page it has let go of is revoked once it
   * is no longer one of them. The pages it puts on screen drop their decoded images.
   * Stable across renders.
   */
  showLayout: (layout: ViewLayout | null) => void;
  /**
   * Lets go of an entry the cache no longer holds: held while it is on screen, revoked
   * at once otherwise. Stable across renders.
   */
  retire: (item: ImageCacheItem) => void;
}

/**
 * Holds the open book's loaded pages and the object URLs behind them: revoked when the
 * book changes and on unmount, and — once off screen — when a page is replaced or leaves
 * the window around the current index.
 *
 * @param options See {@link PageCacheOptions}.
 * @returns See {@link PageCache}.
 */
export const usePageCache = ({
  containerPath,
  entries,
  index,
  preloadPageCount,
}: PageCacheOptions): PageCache => {
  const cacheRef = useRef<Map<string, ImageCacheItem>>(new Map());
  const onScreenRef = useRef<Set<ImageCacheItem>>(new Set());
  const heldRef = useRef<Set<ImageCacheItem>>(new Set());

  const retire = useCallback(
    (item: ImageCacheItem) => retirePage(item, onScreenRef.current, heldRef.current),
    [],
  );

  const showLayout = useCallback((layout: ViewLayout | null) => {
    const onScreen = onScreenRef.current;
    onScreen.clear();
    // The `<img>` on screen holds the image now.
    if (layout?.firstImage) {
      onScreen.add(layout.firstImage);
      layout.firstImage.decoded = undefined;
    }
    if (layout?.secondImage) {
      onScreen.add(layout.secondImage);
      layout.secondImage.decoded = undefined;
    }

    const held = heldRef.current;
    for (const item of held) {
      if (!onScreen.has(item)) {
        revokeCacheItemUrls(item);
        held.delete(item);
      }
    }
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: update the cache whenever containerPath changes.
  useEffect(() => {
    revokeCacheUrls(cacheRef.current);
    cacheRef.current.clear();
  }, [containerPath]);

  // Revoke any remaining object URLs when the component unmounts.
  useEffect(() => {
    const cache = cacheRef.current;
    const held = heldRef.current;
    const onScreen = onScreenRef.current;
    return () => {
      revokeCacheUrls(cache);
      cache.clear();
      held.forEach(revokeCacheItemUrls);
      held.clear();
      onScreen.clear();
    };
  }, []);

  // Evict cached pages outside a window around the current index so long sessions
  // don't retain every visited page's blob URLs (unbounded renderer memory). The
  // window always contains the current spread (index, index + 1) and the backend
  // preload range, so backtrack re-fetches hit the backend LRU cache. It must also reach
  // the farthest page loaded ahead, index + 5 (a spread and two spreads ahead), which the
  // floor of 5 does exactly.
  useEffect(() => {
    const radius = Math.max(preloadPageCount, 5);
    const keep = new Set(entries.slice(Math.max(0, index - radius), index + radius + 1));
    for (const [key, item] of cacheRef.current) {
      if (!keep.has(key)) {
        retirePage(item, onScreenRef.current, heldRef.current);
        cacheRef.current.delete(key);
      }
    }
  }, [index, entries, preloadPageCount]);

  return { cache: cacheRef.current, showLayout, retire };
};
