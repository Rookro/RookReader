import { useLayoutEffect } from "react";
import type { BookWithState } from "../../../bindings/bindings";
import type { AppDispatch } from "../../../store/store";
import { setSpreadDisplayed } from "../slice";
import type { ViewerSettings, ViewLayout } from "../utils/ImageUtils";
import type { DisplaySize } from "./useDisplaySize";
import { useLandscapeScan } from "./useLandscapeScan";
import { usePageCache } from "./usePageCache";
import { usePageLoader } from "./usePageLoader";
import type { PageMove } from "./usePageNavigation";
import { useSpreadNavigation } from "./useSpreadNavigation";
import { useSpreadPairing } from "./useSpreadPairing";

/**
 * ViewerController hook return type.
 */
export interface ViewerController {
  /** Layout to display. */
  displayedLayout: ViewLayout | null;
  /** Is loading a image. */
  isImageLoading: boolean;
  /** Moves forward by displayed units; returns false when it stopped short. */
  moveForward: PageMove;
  /** Moves back by displayed units; returns false when it stopped short. */
  moveBack: PageMove;
  /** Jumps to the first page, never to the previous book. */
  moveToFirst: () => void;
  /** Jumps to the start of the last displayed unit, never to the next book. */
  moveToLast: () => void;
}

/** What {@link useViewerController} needs to drive the viewer. */
export interface ViewerControllerOptions {
  /** The path of the container file. */
  containerPath: string;
  /** Entries in the container. */
  entries: string[];
  /** Index of the current image. */
  index: number;
  /** Whether this book's spread pairing is shifted by one. */
  isSpreadShifted: boolean;
  /** Viewer settings. */
  settings: ViewerSettings;
  /** Whether the open book can send a page's preview more cheaply than the page. */
  hasPreviews: boolean;
  /**
   * The reader area, in device pixels.
   *
   * Each page is rendered for its slot, a share of this area, so nothing is loaded until
   * it has been measured: a page fetched before that would be fetched again at its slot.
   */
  displaySize: DisplaySize;
  /** Dispatch function from Redux. */
  dispatch: AppDispatch;
  /**
   * The open book's record, when it has one.
   *
   * Carries the measurement that decides how the book pairs, and the id to write a fresh
   * one back under. Null only when the book could not be recorded, in which case the
   * pairing is worked out again next time.
   */
  book?: BookWithState | null;
  /** Called when moving forward past the last page. */
  onForwardBoundary?: () => void;
  /** Called when moving back before the first page. */
  onBackwardBoundary?: () => void;
}

/**
 * Hooks for controlling the image viewer.
 *
 * Takes an options object rather than a positional list: at seven parameters the next
 * one would touch every call site again, and the one after that would too.
 *
 * @param options See {@link ViewerControllerOptions}.
 * @returns ViewerController.
 */
export const useViewerController = ({
  containerPath,
  entries,
  index,
  isSpreadShifted,
  settings,
  hasPreviews,
  displaySize,
  dispatch,
  book,
  onForwardBoundary,
  onBackwardBoundary,
}: ViewerControllerOptions): ViewerController => {
  const { cache, showLayout, retire } = usePageCache({
    containerPath,
    entries,
    index,
    preloadPageCount: settings.preloadPageCount,
  });
  const landscape = useLandscapeScan({ containerPath, pageCount: entries.length, book });
  const { chain, pairing, sizing, snapTarget, recordLoadedPage } = useSpreadPairing({
    containerPath,
    entries,
    landscape,
    settings,
    isSpreadShifted,
    index,
    dispatch,
  });
  const { displayedLayout, isImageLoading } = usePageLoader({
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
  });

  // A layout effect, so the cache knows what this commit put on screen before its own
  // effects let any page go.
  useLayoutEffect(() => {
    showLayout(displayedLayout);
  }, [displayedLayout, showLayout]);

  // Taken from the pairing, not from the layout, which follows only once the pages have
  // loaded: the page number, the slider's keys and the saved position need it with the index.
  // A layout effect, so the new index is never drawn with the old flag.
  const isSpreadDisplayed = pairing?.units.get(snapTarget ?? index)?.isSpread ?? false;
  useLayoutEffect(() => {
    dispatch(setSpreadDisplayed(isSpreadDisplayed));
  }, [isSpreadDisplayed, dispatch]);

  const { moveForward, moveBack, moveToFirst, moveToLast } = useSpreadNavigation({
    pairing,
    pageCount: entries.length,
    index,
    isTwoPagedView: settings.isTwoPagedView,
    dispatch,
    onForwardBoundary,
    onBackwardBoundary,
  });

  return {
    displayedLayout,
    isImageLoading,
    moveForward,
    moveBack,
    moveToFirst,
    moveToLast,
  };
};
