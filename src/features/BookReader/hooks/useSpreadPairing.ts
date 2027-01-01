import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { AppDispatch } from "../../../store/store";
import { setImageIndex, spreadStartShown } from "../slice";
import type { UnitChain, ViewerSettings } from "../utils/ImageUtils";
import {
  assumedChainFrom,
  chainFrom,
  containingUnitStart,
  shiftToggleTarget,
} from "../utils/spreadPairing";

/**
 * How long the viewer holds the loading state waiting to be told how the book pairs.
 *
 * Only a book being measured for the first time can reach it: after that the pairing
 * arrives with the book, and a measured 200-page book scans in 8 ms (ZIP) to 434 ms (a
 * solid RAR). One second is the limit for a flow of thought — past it, being able to read
 * beats being paired, so the viewer pairs from the setting alone and corrects itself if
 * the measurement disagrees.
 *
 * The cap is what keeps that correction rare, which is why it is not simply zero: showing
 * the assumed pairing immediately would guarantee a visible correction on the first open
 * of every book that has a landscape page.
 */
const CHAIN_WAIT_CAP_MS = 1000;

/** How the open book pairs its pages, as far as the viewer knows it. */
export interface SpreadPairing {
  /** The book's own chain; null until it has been measured. */
  chain: UnitChain | null;
  /** What display, navigation and the snap use; null only while a spread view waits. */
  pairing: UnitChain | null;
  /**
   * What sizes the pages loaded: the book's own chain, or the assumed one until it is
   * measured. Never null, so pages load at their slot box while display still waits.
   */
  sizing: UnitChain;
  /** The unit start the index is about to be moved to; null when it stays. Loading waits while it is set. */
  snapTarget: number | null;
  /** Records a loaded page's shape while the book is unmeasured. Stable across renders. */
  recordLoadedPage: (entry: string, isLandscape: boolean) => void;
}

/** What the last snap effect committed, read on the next render to recognise a toggle. */
interface Committed {
  containerPath: string;
  entries: string[];
  isSpreadShifted: boolean;
  pairing: UnitChain | null;
  /** The last toggle, kept only while nothing but that toggle has happened since. */
  shiftMemory: { before: number; after: number; pairing: UnitChain } | null;
}

/** What {@link useSpreadPairing} needs to decide the pairing. */
export interface SpreadPairingOptions {
  /** The path of the container file. */
  containerPath: string;
  /** Entries in the container. */
  entries: string[];
  /** The book's measured page shapes, or null until it has been measured. */
  landscape: boolean[] | null;
  /** Viewer settings. */
  settings: ViewerSettings;
  /** Whether this book's spread pairing is shifted by one. */
  isSpreadShifted: boolean;
  /** Index of the current image. */
  index: number;
  /** Dispatch function from Redux. */
  dispatch: AppDispatch;
}

/**
 * Decides how the open book pairs its pages: from its measurement once it has one, and
 * from the settings and the pages already loaded once the wait cap has passed, or at once
 * in single-page view. Keeps the current index on a unit start.
 *
 * @param options See {@link SpreadPairingOptions}.
 * @returns See {@link SpreadPairing}.
 */
export const useSpreadPairing = ({
  containerPath,
  entries,
  landscape,
  settings,
  isSpreadShifted,
  index,
  dispatch,
}: SpreadPairingOptions): SpreadPairing => {
  // The book the viewer has waited CHAIN_WAIT_CAP_MS for without a chain. Keyed by path,
  // so the next book starts its own wait from its first render.
  const [waitElapsedFor, setWaitElapsedFor] = useState<string | null>(null);
  const chainWaitElapsed = waitElapsedFor === containerPath;
  // The shape of the pages the viewer has loaded, which is all it knows about a book the
  // measurement has not described yet. Recorded only while that is the case, so a
  // measured book — every book after its first open — never pays for it.
  const [loadedLandscape, setLoadedLandscape] = useState<ReadonlyMap<string, boolean>>(new Map());

  // biome-ignore lint/correctness/useExhaustiveDependencies: forget the loaded shapes whenever containerPath changes.
  useEffect(() => {
    // The same empty map when there is nothing to forget: a new one would change the
    // assumed chain's identity and restart the first page's load on every open.
    setLoadedLandscape((known) => (known.size === 0 ? known : new Map()));
  }, [containerPath]);

  // Landscape pages only: the assumed chain reads an absent page as portrait, so recording
  // a portrait one would change nothing but the chain's identity — and re-run the loads
  // sized by it.
  const recordLoadedPage = useCallback((entry: string, isLandscape: boolean) => {
    setLoadedLandscape((known) =>
      !isLandscape || known.has(entry) ? known : new Map(known).set(entry, true),
    );
  }, []);

  const { isTwoPagedView, isFirstPageSingleView } = settings;
  const pairingSettings = useMemo(
    () => ({ isTwoPagedView, isFirstPageSingleView }),
    [isTwoPagedView, isFirstPageSingleView],
  );

  const chain = useMemo(() => {
    if (!landscape) {
      return null;
    }
    return chainFrom(landscape, pairingSettings, isSpreadShifted);
  }, [landscape, isSpreadShifted, pairingSettings]);

  /**
   * The pairing to show when the measurement has not arrived and either the wait cap has
   * passed or the view is single-page.
   *
   * The book has offered no evidence *yet*, which is the case the settings tier of the
   * evidence order already covers: assume no page is landscape and let
   * `isFirstPageSingleView` decide, exactly as it would for a book that turns out to have
   * none. For such a book — most of them — this is already the final answer and the
   * measurement changes nothing when it lands.
   *
   * Where the book does have landscape pages, the measurement can move a spread boundary,
   * and the facing page changes under the reader. That is the cost of pairing at all
   * before the book has been measured; the page the reader is on stays on screen either
   * way, because the chain effect snaps to the unit containing it rather than past it.
   */
  const assumedChain = useMemo(
    () => assumedChainFrom(entries, loadedLandscape, pairingSettings, isSpreadShifted),
    [entries, loadedLandscape, isSpreadShifted, pairingSettings],
  );

  /**
   * The pairing everything downstream uses: the book's own once it is known, and the one
   * the settings imply once the viewer has waited long enough for it, or at once in
   * single-page view.
   *
   * Null only while a spread view is still measuring the book inside the wait cap, which
   * is when the viewer holds rather than show a pairing it would have to correct. A
   * single-page view has nothing to correct: every unit is one page whatever the
   * measurement says.
   *
   * Display, navigation and the boundary snap all read *this*, never `chain` directly.
   * They have to agree: a viewer that displays the spread {0,1} but steps forward by one
   * page shows page 1 again on its own, and the reader turns the page to re-read what
   * they just read.
   */
  const pairing = useMemo(
    () => chain ?? (chainWaitElapsed || !isTwoPagedView ? assumedChain : null),
    [chain, chainWaitElapsed, isTwoPagedView, assumedChain],
  );

  // Hold the loading state until the book's pairing is known, then give up. Only a book
  // being measured for the first time can reach the cap. The wait starts when the book's
  // pages are known, not while it opens.
  const hasEntries = entries.length > 0;
  useEffect(() => {
    setWaitElapsedFor(null);
    if (chain || !hasEntries) {
      return;
    }
    const timer = setTimeout(() => setWaitElapsedFor(containerPath), CHAIN_WAIT_CAP_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [chain, containerPath, hasEntries]);

  // The chain is the book's own pairing, so a page reached by a restore or a jump
  // (slider, bookmark, page list) may sit inside a unit rather than start one. Snap to
  // the unit that contains it: the page on screen stays on screen and only gains its
  // facing page. Never the other way round — where the reader entered the book must not
  // decide how the book is paired.
  //
  // The reader's own toggle of the shift is the exception: ON keeps the unit's first page,
  // OFF its last, and pressing it again right away returns to where the reader was.
  const committedRef = useRef<Committed | null>(null);
  const prev = committedRef.current;
  const toggleTarget =
    prev?.pairing &&
    pairing &&
    isTwoPagedView &&
    entries.length > 0 &&
    prev.containerPath === containerPath &&
    prev.entries === entries &&
    prev.isSpreadShifted !== isSpreadShifted
      ? shiftToggleTarget(
          prev.pairing,
          pairing,
          index,
          isSpreadShifted,
          prev.shiftMemory?.after === index ? prev.shiftMemory.before : null,
        )
      : null;
  const target = toggleTarget ?? (pairing ? containingUnitStart(pairing, index) : null);
  const snapTarget = target !== null && target !== index ? target : null;

  // A layout effect: a book closed in a spread opens at its second page, which must not show.
  useLayoutEffect(() => {
    const last = committedRef.current;
    // Survives only the toggle's own move: same book, same pairing, the index it moved to.
    const memory =
      last?.shiftMemory &&
      last.containerPath === containerPath &&
      last.entries === entries &&
      last.shiftMemory.after === index &&
      last.shiftMemory.pairing === pairing
        ? last.shiftMemory
        : null;
    committedRef.current = {
      containerPath,
      entries,
      isSpreadShifted,
      pairing,
      shiftMemory:
        toggleTarget !== null && pairing ? { before: index, after: toggleTarget, pairing } : memory,
    };
    if (snapTarget !== null) {
      dispatch(toggleTarget !== null ? setImageIndex(snapTarget) : spreadStartShown(snapTarget));
    }
  }, [containerPath, entries, isSpreadShifted, pairing, index, toggleTarget, snapTarget, dispatch]);

  return { chain, pairing, sizing: chain ?? assumedChain, snapTarget, recordLoadedPage };
};
