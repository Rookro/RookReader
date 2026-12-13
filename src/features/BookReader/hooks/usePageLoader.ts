import { warn } from "@tauri-apps/plugin-log";
import { useEffect, useRef, useState } from "react";
import { api } from "../../../bindings/api";
import type { PreloadPage } from "../../../bindings/bindings";
import type { ErrorCode } from "../../../types/Error";
import { perf, perfSince, perfStart } from "../../../utils/perf";
import {
  buildSinglePageLayout,
  buildUnitLayout,
  type ImageCacheItem,
  isLoadedFor,
  SINGLE_UNIT,
  type UnitChain,
  type ViewerSettings,
  type ViewLayout,
} from "../utils/ImageUtils";
import {
  loadPageIntoCache,
  type PageRequest,
  pagesAhead,
  preloadWindow,
  unitPages,
} from "../utils/pageLoading";
import { slotBox, WHOLE_WIDTH } from "../utils/pageSlots";
import type { DisplaySize } from "./useDisplaySize";

/** The last display generation handed out; seeded so a hot reload never goes back below one the backend has seen. */
let lastGeneration = Date.now();

/**
 * Delay before sending a preload request so rapid page turns coalesce into one; it also
 * delays the viewer's own loading ahead.
 */
const PRELOAD_DEBOUNCE_MS = 100;

/** How many display units after the current one the viewer loads ahead. */
const PRELOAD_UNITS = 2;

/** A page request as the preload command takes it. */
const toPreloadPage = ({ entry, box }: PageRequest): PreloadPage => ({
  entryName: entry,
  width: box.width,
  height: box.height,
});

/** What {@link usePageLoader} needs to load and lay out the current pages. */
export interface PageLoaderOptions {
  /** The path of the container file. */
  containerPath: string;
  /** Entries in the container. */
  entries: string[];
  /** Index of the current image. */
  index: number;
  /** Viewer settings. */
  settings: ViewerSettings;
  /** Whether the open book can send a page's preview more cheaply than the page. */
  hasPreviews: boolean;
  /** The page cache from {@link usePageCache}. */
  cache: Map<string, ImageCacheItem>;
  /** Lets go of a cache entry a load replaced. Must be stable. */
  retire: (item: ImageCacheItem) => void;
  /** The reader area in device pixels; nothing loads until it has been measured. */
  displaySize: DisplaySize;
  /** The book's own chain; null until it has been measured. */
  chain: UnitChain | null;
  /** The pairing to display; null while the viewer is still waiting for one. */
  pairing: UnitChain | null;
  /** The pairing that sizes the pages loaded: `chain`, or the assumed one until it is known. */
  sizing: UnitChain;
  /**
   * The unit start the index is about to be moved to; nothing is loaded or preloaded for
   * the current index while it is set.
   */
  snapTarget: number | null;
  /** Records a loaded page's shape while the book is unmeasured. Must be stable. */
  recordLoadedPage: (entry: string, isLandscape: boolean) => void;
}

/** The layout the viewer shows, and whether it is still loading one. */
export interface PageLoader {
  /** Layout to display. */
  displayedLayout: ViewLayout | null;
  /** Is loading a image. */
  isImageLoading: boolean;
}

/**
 * Loads the current unit's pages into the cache, each fitted to its own slot, publishes the
 * layout once the pairing allows it, loads the next units ahead once a measured book's
 * current unit is shown (unless preloading is off), and asks the backend to preload around
 * it.
 *
 * @param options See {@link PageLoaderOptions}.
 * @returns See {@link PageLoader}.
 */
export const usePageLoader = ({
  containerPath,
  entries,
  index,
  settings,
  hasPreviews,
  cache,
  retire,
  displaySize,
  chain,
  pairing,
  sizing,
  snapTarget,
  recordLoadedPage,
}: PageLoaderOptions): PageLoader => {
  const [isImageLoading, setIsImageLoading] = useState(false);
  const [layoutState, setLayoutState] = useState<{ layout: ViewLayout; path: string } | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  // Only turning preloading on or off re-runs the load; a new count leaves it in flight.
  const loadsAhead = settings.preloadPageCount > 0;

  // When the reader last asked for a different page, and whether they have been shown
  // one since.
  //
  // The layout effect below re-runs whenever the pairing changes as well, and on a book
  // whose measurement arrives late that re-run is the one that publishes — so a span
  // started there would time the re-run and miss the wait that preceded it, which is the
  // whole of what the reader experienced. Declared above that effect so it is reset
  // first on the render where the index changes.
  const askedRef = useRef<number | null>(null);
  const shownRef = useRef(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: restart the wait whenever the reader asks for a different page or the book's pages arrive.
  useEffect(() => {
    askedRef.current = perfStart();
    shownRef.current = false;
  }, [containerPath, index, entries]);

  // Loads the missing images and updates the layout.
  useEffect(() => {
    // The next book is still opening: nothing to load, and nothing of the last one to show.
    if (entries.length === 0) {
      setIsImageLoading(false);
      setLayoutState(null);
      return;
    }

    // Every page is fitted to its slot, which is a share of the area: nothing to ask for
    // until the area has been measured.
    if (displaySize.width === 0 || displaySize.height === 0) {
      setIsImageLoading(true);
      return;
    }
    // The index is about to move; a page loaded for it now would be loaded again for the
    // unit it moves to.
    if (snapTarget !== null) {
      return;
    }

    const updateLayout = async () => {
      // Cancels previous request.
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      const requests = unitPages(entries, index, sizing, displaySize);

      /** Reports the first page shown since the reader asked for this one. */
      const reportDisplayed = () => {
        if (shownRef.current) {
          return;
        }
        shownRef.current = true;
        const source = chain ? "chain" : "assumed";
        perf("display", `index=${index} pairing=${source}`, perfSince(askedRef.current) ?? 0);
      };

      // Why each page this run asked for could not be loaded, for the pages that failed.
      // The reader is told in the failed page's own place, which is what says *which*
      // page failed, so this travels in the layout rather than as viewer-wide state.
      const failures = new Map<string, ErrorCode>();

      /**
       * Builds the layout for the current index, once a pairing is available.
       *
       * Display is gated on the pairing; loading is not. `requests` above come from
       * `sizing` — the book's own chain, or the assumed one until it is measured — so the
       * pages are already decoded at their slot when the chain lands and the hold costs
       * waiting, not latency.
       *
       * The unit is the one the viewer is showing, which is also the unit navigation
       * steps by. A single page is the answer for an index that is not a unit start —
       * the snap is what normally settles that.
       */
      const layoutForCurrentIndex = (): ViewLayout | null =>
        pairing
          ? buildUnitLayout(
              pairing.units.get(index) ?? SINGLE_UNIT,
              index,
              entries,
              cache,
              failures,
            )
          : null;

      // Tracks whether a full layout was resolved this run, so the post-settle
      // fallback only fires when no layout ever came out.
      let layoutResolved = false;

      /** Shows the current index's unit as soon as every page in it is settled. */
      const publishLayout = () => {
        const layout = layoutForCurrentIndex();
        if (layout) {
          layoutResolved = true;
          reportDisplayed();
          setLayoutState({ layout, path: containerPath });
          // Shown, even if only by stand-ins whose replacements are still being read.
          setIsImageLoading(false);
        }
      };

      const loadAndUpdate = async (
        request: PageRequest,
        isPreview: boolean,
        generation: number,
      ) => {
        const path = request.entry;
        const result = await loadPageIntoCache(
          cache,
          containerPath,
          request,
          isPreview,
          generation,
          controller.signal,
          retire,
        );
        // The load settled a microtask ago, and a render in between may have moved the
        // reader on; a run it aborted must not publish over the new one.
        if (result.status === "failed") {
          // A preview is answered by the full image that follows it, so only the page
          // itself failing is worth putting on screen.
          if (!isPreview && !controller.signal.aborted) {
            failures.set(path, result.code);
            publishLayout();
          }
        } else if (result.status === "loaded") {
          // A full page's own dimensions are the one thing the viewer can know about an
          // unmeasured book. A preview is not that page: its format chose its size.
          if (!isPreview && !chain) {
            recordLoadedPage(path, result.isLandscape);
          }
          if (!controller.signal.aborted) {
            publishLayout();
          }
        }
      };

      /**
       * Loads the next units' pages into the cache one at a time, neither publishing nor
       * recording them. Only for a measured book: recording an unmeasured one's pages
       * would re-run this effect. Nothing loads ahead while preloading is off.
       *
       * @param generation The run's generation, or null when the run took none.
       */
      const loadAhead = async (generation: number | null): Promise<void> => {
        if (!chain || !loadsAhead || controller.signal.aborted) {
          return;
        }
        // Page turns in a burst load nothing ahead of the pages passed through.
        await new Promise<void>((resolve) => {
          const onAbort = () => {
            clearTimeout(timer);
            resolve();
          };
          const timer = setTimeout(() => {
            controller.signal.removeEventListener("abort", onAbort);
            resolve();
          }, PRELOAD_DEBOUNCE_MS);
          controller.signal.addEventListener("abort", onAbort, { once: true });
        });
        if (controller.signal.aborted) {
          return;
        }
        const next = pagesAhead(chain, index, entries, PRELOAD_UNITS, displaySize);
        // Pages loaded ahead and then jumped past are never shown, so nothing else
        // releases them.
        const wanted = new Set([...requests, ...next].map(({ entry }) => entry));
        for (const [entry, item] of cache) {
          if (!wanted.has(entry)) {
            item.decoded = undefined;
          }
        }
        const ahead = next.filter((request) => !isLoadedFor(cache.get(request.entry), request.box));
        if (ahead.length === 0) {
          return;
        }
        // A new generation supersedes only the queued requests of runs already aborted.
        const g = generation ?? ++lastGeneration;
        for (const request of ahead) {
          if (controller.signal.aborted) {
            break;
          }
          await loadPageIntoCache(
            cache,
            containerPath,
            request,
            false,
            g,
            controller.signal,
            retire,
          );
        }
      };

      const missingFull = requests.filter((r) => !isLoadedFor(cache.get(r.entry), r.box));
      if (missingFull.length === 0) {
        setIsImageLoading(pairing === null);
        const layout = layoutForCurrentIndex();
        // No pairing yet: keep what is on screen while the loading state shows the wait.
        if (layout) {
          reportDisplayed();
          setLayoutState({ layout, path: containerPath });
        }
        void loadAhead(null);
        return;
      }

      const generation = ++lastGeneration;
      // Pages cached for another box stand in at once, so a resize never blanks the
      // screen; their replacements are fetched below.
      publishLayout();
      setIsImageLoading(!layoutResolved);

      // A preview only for a page with nothing to show: an image of another box is already
      // a better stand-in than a preview.
      const missingPreview =
        settings.enablePreview && hasPreviews
          ? requests.filter((r) => !cache.get(r.entry)?.url)
          : [];

      const previewPromises = missingPreview.map((request) =>
        loadAndUpdate(request, true, generation),
      );
      const fullPromises = missingFull.map((request) => loadAndUpdate(request, false, generation));

      // Wait for previews first (if any are needed) to display something quickly
      if (previewPromises.length > 0) {
        await Promise.all(previewPromises);

        if (!controller.signal.aborted) {
          setIsImageLoading(pairing === null);
        }
      }

      // Continue fetching full-res images in the background
      await Promise.all(fullPromises);

      if (!controller.signal.aborted) {
        // Loading has settled. If no full layout resolved (e.g. a spread's second page
        // failed to load), degrade to a single-page layout for the first image instead of
        // leaving the viewer blank. Only once the pairing is known, though: a single page
        // published while it is not is exactly the guess the hold exists to avoid.
        let fallback: PageRequest | null = null;
        if (!layoutResolved && pairing) {
          const firstImg = cache.get(entries[index]);
          if (firstImg) {
            reportDisplayed();
            setLayoutState({
              layout: buildSinglePageLayout(firstImg, entries[index]),
              path: containerPath,
            });
            // Shown alone, the page has the whole area: what is on screen is its stand-in.
            const whole = slotBox(displaySize, WHOLE_WIDTH);
            if (!isLoadedFor(firstImg, whole)) {
              fallback = { entry: entries[index], box: whole };
            }
          }
        }
        if (previewPromises.length === 0) {
          setIsImageLoading(pairing === null);
        }
        if (fallback) {
          const upgrade = await loadPageIntoCache(
            cache,
            containerPath,
            fallback,
            false,
            generation,
            controller.signal,
            retire,
          );
          const upgraded = cache.get(fallback.entry);
          if (upgrade.status === "loaded" && upgraded && !controller.signal.aborted) {
            setLayoutState({
              layout: buildSinglePageLayout(upgraded, fallback.entry),
              path: containerPath,
            });
          }
        }
        await loadAhead(generation);
      }
    };

    updateLayout();

    return () => {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
    };
  }, [
    containerPath,
    index,
    entries,
    settings.enablePreview,
    loadsAhead,
    hasPreviews,
    pairing,
    chain,
    sizing,
    snapTarget,
    displaySize,
    recordLoadedPage,
    cache,
    retire,
  ]);

  const hasShownPage = layoutState?.path === containerPath;
  /** The book whose first preload request has gone out. */
  const preloadedPathRef = useRef<string | null>(null);
  /** The area the last preload request was sized for. */
  const preloadedSizeRef = useRef<DisplaySize | null>(null);

  // Request preloading around the current index in the backend.
  //
  // Waits for the book's first page to be shown, so that page's read does not share the
  // link with the window. The book's first request goes out at once, and so does one for
  // a new area: the pages queued for the old one are wanted at the new size, and the new
  // request is what drops them. Later ones (turns, setting) wait for a burst to settle. The
  // refs are set when a request goes out: a run cleaned up before its timer fires sent
  // nothing.
  useEffect(() => {
    if (!hasShownPage) {
      preloadedPathRef.current = null;
      return;
    }
    if (entries.length === 0 || displaySize.width === 0 || displaySize.height === 0) {
      return;
    }
    // As the load effect: the index is about to move.
    if (snapTarget !== null) {
      return;
    }
    // The pages the load effect fetches itself are left out, so the backend leaves them
    // to the foreground requests already on their way.
    const { ahead, behind } = preloadWindow(
      entries,
      index,
      settings.preloadPageCount,
      sizing,
      displaySize,
    );
    const sent = preloadedSizeRef.current;
    const resized =
      sent !== null && (sent.width !== displaySize.width || sent.height !== displaySize.height);
    const delay = preloadedPathRef.current === containerPath && !resized ? PRELOAD_DEBOUNCE_MS : 0;
    const timer = setTimeout(() => {
      preloadedPathRef.current = containerPath;
      preloadedSizeRef.current = displaySize;
      api
        .requestPreload(containerPath, ahead.map(toPreloadPage), behind.map(toPreloadPage))
        .catch((e) => {
          warn(`Failed to request preload: ${String(e)}`);
        });
    }, delay);
    return () => {
      clearTimeout(timer);
    };
  }, [
    containerPath,
    index,
    settings.preloadPageCount,
    entries,
    displaySize,
    sizing,
    snapTarget,
    hasShownPage,
  ]);

  const displayedLayout = layoutState?.path === containerPath ? layoutState?.layout : null;

  // Derived, not left to the effect: the render that empties the entries already shows no
  // loading state.
  return { displayedLayout, isImageLoading: isImageLoading && entries.length > 0 };
};
