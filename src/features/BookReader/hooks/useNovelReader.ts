import { useTheme } from "@mui/material";
import { debug, error } from "@tauri-apps/plugin-log";
import type { TOCItem } from "foliate-js/epub.js";
import { Paginator } from "foliate-js/paginator.js";
import type { Book, View, ViewLocation } from "foliate-js/view.js";
// Defines <foliate-view>; nothing else here imports the module for its values.
import "foliate-js/view.js";
import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import BundledNotoSerifJP from "../../../assets/fonts/NotoSerifJP-VariableFont_wght.woff2";
import { errorReported } from "../../../store/errorNotificationSlice";
import { useAppDispatch, useAppSelector } from "../../../store/store";
import { CommandError, ErrorCode } from "../../../types/Error";
import { isOpenableUrl, openExternalUrl } from "../../../utils/externalUrl";
import {
  notifyFocusVisibleKeyDown,
  notifyFocusVisiblePointerDown,
} from "../../../utils/focusVisibleShim";
import { useSidePaneFocus } from "../../SidePane/SidePaneFocusContext";
import { mouseButtonName } from "../input/combo";
import { createMouseReleaseGuard, windowMouseReleaseGuard } from "../input/dispatch";
import { useReaderInput, useRegisterReaderActions } from "../input/ReaderInputContext";
import { trackRightClicks } from "../input/rightClick";
import { novelLoadFailed, novelRelocated, setEntries, setNovelDirection } from "../slice";
import { blockSectionScripts } from "../utils/epubContentPolicy";
import { NovelEntryLoader } from "../utils/novelLoader";
import { isRangeTooLong, jumpTarget } from "../utils/novelPosition";
import { holdWheelGesture } from "../utils/wheelGesture";
import { usePageNavigation } from "./usePageNavigation";

/**
 * Builds a mapping of section indices to their corresponding Table of Contents (TOC) labels.
 * If multiple TOC items point to the same section, the first encountered label is kept.
 *
 * @param book - The parsed Book instance from foliate-js.
 * @returns A Map where the key is the section index and the value is the TOC label.
 */
const buildTocMap = (book: Book): Map<number, string> => {
  const map = new Map<number, string>();
  if (!book.toc || !book.resolveHref) return map;

  const traverse = (items: TOCItem[]) => {
    for (const item of items) {
      const resolved = book.resolveHref?.(item.href);
      if (resolved && resolved.index !== undefined && !map.has(resolved.index)) {
        map.set(resolved.index, item.label);
      }
      if (item.subitems && item.subitems.length > 0) {
        traverse(item.subitems);
      }
    }
  };

  traverse(book.toc);
  return map;
};

/**
 * Reads the spine section index out of a foliate-js location.
 * The view's `lastLocation` is the very object the `relocate` event carries, so
 * both sides must derive the index the same way; `lastLocation` has no `index`
 * of its own, only `section.current`.
 *
 * @param location - A foliate-js location, or null when the view has none yet.
 * @returns The section index, or undefined if the location carries none.
 */
const sectionIndexOf = (location: ViewLocation | null | undefined): number | undefined =>
  location?.section?.current ?? location?.index;

/**
 * The share of the text up to the end of the page shown, 0–1, or null when unknown: foliate-js
 * may give no finite number, and rounding may take the last page past 1.
 */
const progressOf = ({ fraction }: ViewLocation): number | null =>
  fraction !== undefined && Number.isFinite(fraction) ? Math.min(1, Math.max(0, fraction)) : null;

/**
 * Closes and detaches a `foliate-view` element.
 *
 * `foliate-js@1.0.1`'s `Paginator.destroy()` calls `this.#view.destroy()` without
 * optional chaining, which throws a `TypeError` when closed before the first section
 * finishes loading. Catching teardown errors ensures `view.remove()` and subsequent
 * cleanup (such as `book.destroy()`) still run, at the cost of logging any other
 * close-time error at debug level only.
 */
const disposeView = (view: View | null): void => {
  if (!view) {
    return;
  }
  try {
    view.close();
  } catch (e) {
    debug(`Ignoring foliate-js close error during teardown: ${e}`);
  }
  view.remove();
};

/** Sends one view's section jumps one at a time. */
interface SectionJumper {
  /** Jumps to a CFI or section index, or keeps it as the next jump while one is in flight. */
  jump: (target: string | number) => void;
  /** Drops the pending jump and ignores the one in flight: the view is gone. */
  cancel: () => void;
}

/**
 * Makes the jumper of one view. foliate-js does not cancel a `goTo` in flight, so a slider
 * drag would otherwise queue a section load per step; only the latest target waiting
 * while one loads is sent.
 */
const createSectionJumper = (view: View): SectionJumper => {
  let pending: string | number | null = null;
  let inFlight = false;
  let cancelled = false;
  const send = (target: string | number) => {
    inFlight = true;
    view
      .goTo(target)
      .catch((e) => {
        const kind = typeof target === "string" ? "CFI" : "index";
        error(`Failed to navigate to ${kind}(${target}): ${e}`);
      })
      .finally(() => {
        inFlight = false;
        if (cancelled || pending === null) {
          return;
        }
        const next = pending;
        pending = null;
        send(next);
      });
  };
  return {
    jump: (target) => {
      if (cancelled) {
        return;
      }
      if (inFlight) {
        pending = target;
      } else {
        send(target);
      }
    },
    cancel: () => {
      cancelled = true;
      pending = null;
    },
  };
};

/** Options for the useNovelReader hook */
export interface UseNovelReaderOptions {
  /** Path to the local EPUB file */
  filePath: string;
}

/**
 * Hook containing the logic for the NovelReader component.
 * Handles loading EPUB files, setting up the view, applying themes, and handling navigation.
 *
 * @param options - Configuration options including the file path.
 * @returns The viewer reference, the viewer's click, context menu and wheel handlers, the
 *   load error, and whether the first section is still loading.
 */
export const useNovelReader = ({ filePath }: UseNovelReaderOptions) => {
  const theme = useTheme();
  const viewerRef = useRef<HTMLDivElement>(null);
  /** Why the book's text could not be loaded, if it could not. */
  const [loadError, setLoadError] = useState<{ code: ErrorCode } | null>(null);
  /** Whether the first section is still loading; true from the first render, so no frame is empty. */
  const [isLoading, setIsLoading] = useState(true);
  /** Bumped to reopen the book after a read error left foliate-js unable to turn pages. */
  const [reopenToken, setReopenToken] = useState(0);
  const viewRef = useRef<View | null>(null);
  const bookRef = useRef<Book | null>(null);
  const jumperRef = useRef<SectionJumper | null>(null);
  /**
   * Whether the open book's page direction is final. A novel pages one way as a whole, so
   * the declared page progression direction, or the first vertically written section,
   * settles it; a horizontally written section (a horizontal table of contents in a
   * vertical novel) only fills in until the body text is reached.
   */
  const isDirectionSettledRef = useRef(false);
  const index = useAppSelector((state) => state.reader.index);
  const cfi = useAppSelector((state) => state.reader.cfi);
  const novelStart = useAppSelector((state) => state.reader.novelStart);
  const isNovel = useAppSelector((state) => state.reader.isNovel);
  const fontFamily = useAppSelector((state) => state.settings.reader.novel.fontFamily);
  const fontSize = useAppSelector((state) => state.settings.reader.novel.fontSize);
  const dispatch = useAppDispatch();

  // The novel reader has no adjacent-book hand-off, so once a section is shown its moves count
  // as moved. Before that foliate-js has no renderer, and its next() and prev() reject.
  const onMoveForward = useCallback((): boolean => {
    if (!viewRef.current?.lastLocation) return false;
    viewRef.current.next().catch((e) => {
      error(`Failed to turn to the next page: ${e}`);
    });
    return true;
  }, []);

  const onMoveBack = useCallback((): boolean => {
    if (!viewRef.current?.lastLocation) return false;
    viewRef.current.prev().catch((e) => {
      error(`Failed to turn to the previous page: ${e}`);
    });
    return true;
  }, []);

  // foliate-js's goToFraction needs an opened book and, unlike goTo, catches nothing itself.
  const goToFraction = useCallback((fraction: number) => {
    if (viewRef.current?.lastLocation) {
      viewRef.current.goToFraction(fraction).catch((e) => {
        error(`Failed to navigate to fraction(${fraction}): ${e}`);
      });
    }
  }, []);
  const onFirstPage = useCallback(() => goToFraction(0), [goToFraction]);
  const onLastPage = useCallback(() => goToFraction(1), [goToFraction]);

  const applyThemeToView = useCallback(
    (view: View) => {
      // foliate-js renders sections inside blob: iframes, where a root-relative asset URL
      // cannot be resolved; turn it into a same-origin absolute URL first.
      const bundledFontUrl = new URL(BundledNotoSerifJP, window.location.href).href;
      const resolvedFontFamily = fontFamily === "default-font" ? "BundledNotoSerifJP" : fontFamily;
      const fontFamilyCss = JSON.stringify(resolvedFontFamily);
      const css = `
        @font-face {
          font-family: "BundledNotoSerifJP";
          src: url(${JSON.stringify(bundledFontUrl)}) format('woff2');
          font-weight: normal;
          font-style: normal;
        }
        * {
          font-family: ${fontFamilyCss} !important;
        }
        body {
          font-family: ${fontFamilyCss} !important;
          font-size: ${fontSize}px !important;
          color: ${theme.palette.text.primary} !important;
          user-select: none;
        }
        a { color: ${theme.palette.primary.main} !important; }
        .introduction { color: ${theme.palette.text.secondary} !important; }
        .postscript { color: ${theme.palette.text.secondary} !important; }
        ${
          navigator.userAgent.indexOf("Linux") !== -1
            ? `
          .vrtl { font-feature-settings: "vert"; }
          `
            : ""
        }
      `;
      if (view.renderer && view.renderer instanceof Paginator) {
        view.renderer.setStyles(css);
      }
    },
    [theme, fontFamily, fontSize],
  );

  useRegisterReaderActions(
    {
      nextPage: onMoveForward,
      previousPage: onMoveBack,
      firstPage: onFirstPage,
      lastPage: onLastPage,
    },
    viewerRef,
  );
  const { dispatchInput } = useReaderInput();
  const { handleClicked, handleContextMenu, handleWheeled } = usePageNavigation();
  const { releaseKeyboard } = useSidePaneFocus();

  // Use a ref to hold the latest callbacks and context to avoid re-triggering loadBook
  const contextRef = useRef({
    applyThemeToView,
    cfi,
    index,
    novelStart,
    dispatch,
    handleClicked,
    handleContextMenu,
    handleWheeled,
    dispatchInput,
    releaseKeyboard,
  });

  // Always keep the ref updated with the latest context values
  useEffect(() => {
    contextRef.current = {
      applyThemeToView,
      cfi,
      index,
      novelStart,
      dispatch,
      handleClicked,
      handleContextMenu,
      handleWheeled,
      dispatchInput,
      releaseKeyboard,
    };
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: `reopenToken` reopens the same book.
  useEffect(() => {
    let isMounted = true;
    /** Whether the first section is on screen; read errors before it go to `loadError`. */
    let isShown = false;
    let isReopening = false;
    setLoadError(null);
    let loader: NovelEntryLoader | null = null;
    setIsLoading(true);
    const stopLoading = () => {
      if (isMounted) {
        setIsLoading(false);
      }
    };

    const loadBook = async () => {
      if (!filePath || !viewerRef.current) {
        stopLoading();
        return;
      }

      // Cleanup previous book instance if it exists.
      disposeView(viewRef.current);
      viewRef.current = null;
      jumperRef.current?.cancel();
      jumperRef.current = null;
      bookRef.current?.destroy?.();
      bookRef.current = null;
      isDirectionSettledRef.current = false;

      // Defensive check: route on the backend's isNovel contract, not the extension,
      // so this guard cannot disagree with the slice's routing decision.
      if (!isNovel) {
        error(`Attempted to load non-novel file in NovelReader: ${filePath}`);
        stopLoading();
        return;
      }

      // foliate-js swallows a section that fails to load and stops turning pages, so the
      // first read error after the book is shown is reported and the book reopened.
      loader = new NovelEntryLoader(filePath, (readError) => {
        if (!isMounted || !isShown || isReopening) {
          return;
        }
        isReopening = true;
        contextRef.current.dispatch(errorReported({ context: "load-novel", code: readError.code }));
        setReopenToken((token) => token + 1);
      });
      // The backend reports a missing file as pathNotFound and any other failure as io.
      const book = await loader.open();
      // Unmounted while parsing: this book's direction belongs to no reader any more.
      if (!isMounted) {
        book.destroy?.();
        return;
      }
      blockSectionScripts(book);
      bookRef.current = book;

      // The spine's page-progression-direction states how the whole book pages, so it
      // settles the direction before a single section is rendered.
      if (book.dir === "rtl" || book.dir === "ltr") {
        contextRef.current.dispatch(setNovelDirection(book.dir));
        isDirectionSettledRef.current = true;
      }

      if (book.sections) {
        const tocMap = buildTocMap(book);
        contextRef.current.dispatch(
          setEntries(
            book.sections.map((section, sectionIndex) => {
              return tocMap.get(sectionIndex) || section?.id || sectionIndex.toString();
            }),
          ),
        );
      }

      const view = document.createElement("foliate-view") as View;
      viewerRef.current.appendChild(view);
      viewRef.current = view;
      const jumper = createSectionJumper(view);
      jumperRef.current = jumper;

      await view.open(book);

      if (!isMounted) {
        disposeView(view);
        jumper.cancel();
        if (viewRef.current === view) {
          viewRef.current = null;
        }
        return;
      }

      contextRef.current.applyThemeToView(view);

      view.addEventListener("load", (e) => {
        const { doc } = e.detail;

        const writingMode = doc.defaultView
          ? doc.defaultView.getComputedStyle(doc.body).writingMode
          : "horizontal-tb";
        const isVertical = writingMode.includes("vertical");

        // Only vertical-rl runs pages right to left, and it settles the book: a novel
        // whose body is vertical must not flip back on a horizontally written section
        // such as its table of contents.
        if (!isDirectionSettledRef.current) {
          if (writingMode === "vertical-rl") {
            contextRef.current.dispatch(setNovelDirection("rtl"));
            isDirectionSettledRef.current = true;
          } else {
            contextRef.current.dispatch(setNovelDirection("ltr"));
          }
        }

        if (view.renderer && view.renderer instanceof Paginator) {
          if (isVertical) {
            // Force the content to occupy the maximum available height of the container in vertical mode.
            view.renderer.setAttribute("max-inline-size", "10000px");
          } else {
            view.renderer.removeAttribute("max-inline-size");
          }
        }

        // The section's iframe has no border, padding or transform, so its rect moves the
        // click into the top document's coordinates.
        const toReader = (ev: MouseEvent) => {
          const rect = doc.defaultView?.frameElement?.getBoundingClientRect();
          return rect
            ? { clientX: rect.left + ev.clientX, clientY: rect.top + ev.clientY }
            : undefined;
        };
        const rightClicks = trackRightClicks(doc);
        doc.addEventListener("click", (ev: MouseEvent) => {
          // A click that ends a text selection does not turn the page.
          if (doc.defaultView?.getSelection?.()?.isCollapsed === false) {
            return;
          }
          // Ignore click events on links.
          const target = ev.target as HTMLElement;
          if (target.closest("a")) {
            return;
          }
          contextRef.current.handleClicked(ev, toReader(ev));
        });
        doc.addEventListener("contextmenu", (ev: MouseEvent) => {
          contextRef.current.handleContextMenu(ev, toReader(ev), rightClicks.isRightClick(ev));
        });
        doc.addEventListener("wheel", (ev: WheelEvent) => {
          contextRef.current.handleWheeled(ev);
        });
        doc.addEventListener("keydown", (ev: KeyboardEvent) => {
          notifyFocusVisibleKeyDown(ev);
          contextRef.current.dispatchInput({ kind: "key", event: ev });
        });
        const releaseGuard = createMouseReleaseGuard();
        doc.addEventListener("mousedown", (ev: MouseEvent) => {
          releaseGuard.clearHandledMiddle();
          windowMouseReleaseGuard.clearHandledMiddle();
          const name = mouseButtonName(ev.button);
          if (name === null) {
            return;
          }
          const handled = contextRef.current.dispatchInput({
            kind: "button",
            event: ev,
            inReadingArea: true,
          });
          // The window's guard too: a press that switches the view is released outside the book.
          if (handled && name === "MouseMiddle") {
            releaseGuard.markHandledMiddle();
            windowMouseReleaseGuard.markHandledMiddle();
          }
        });
        // The book's pointer events do not reach the window, where the side pane and shim listen.
        doc.addEventListener("pointerdown", () => {
          notifyFocusVisiblePointerDown();
          contextRef.current.releaseKeyboard();
        });
        doc.addEventListener("mouseup", releaseGuard.onMouseUp);
        doc.addEventListener("auxclick", releaseGuard.onAuxClick);
      });

      view.addEventListener("external-link", (e) => {
        // foliate-js would open a window, which the app does not allow.
        e.preventDefault();
        // Not the address in the event, which foliate-js has stripped of its query.
        const href = e.detail.a.getAttribute("href");
        if (isOpenableUrl(href)) {
          openExternalUrl(href);
        }
      });

      if (isMounted) {
        const { cfi, index, novelStart } = contextRef.current;
        let isSaved = novelStart === null;
        // On the renderer, whose event has the reason; the view, which listens to it first, has
        // the new place by then, unless it failed on it.
        view.renderer?.addEventListener("relocate", (e) => {
          const location = view.lastLocation;
          if (!isMounted || isReopening || !location) {
            return;
          }
          // A turn into another section first shows the blank page before or behind this one,
          // whose CFI is the section's start. The other section's own report follows.
          const { renderer } = view;
          if (
            renderer instanceof Paginator &&
            (renderer.page <= 0 || renderer.page >= renderer.pages - 1)
          ) {
            return;
          }
          if (isShown && (e as CustomEvent<{ reason: string | null }>).detail.reason !== "anchor") {
            isSaved = true;
          }
          contextRef.current.dispatch(
            novelRelocated({
              index: sectionIndexOf(location) ?? 0,
              cfi: location.cfi ?? "",
              progress: progressOf(location),
              isSaved,
              isTooLong: isRangeTooLong(location.range),
            }),
          );
        });

        const section = Math.max(0, Math.min(index, (book.sections?.length ?? 0) - 1));
        // The file may have been replaced since the CFI was stored. Asked now, since a missing
        // `lastLocation` afterwards can also mean that the reader is hidden.
        const isCfiInBook = !!cfi && (view.resolveNavigation(cfi)?.index ?? -1) >= 0;
        const start = novelStart === "last" ? { fraction: 1 } : section;
        try {
          await view.init({ lastLocation: isCfiInBook ? jumpTarget(cfi) : start });
        } catch (e) {
          // The CFI's section is in the book, but no longer the place in it.
          if (!isCfiInBook || loader.lastError || !isMounted) {
            throw e;
          }
          await view.goTo(section);
        }
        isShown = true;
        stopLoading();
      }
    };

    loadBook().catch((ex) => {
      // A load this effect abandoned fails on purpose: its loader was disposed.
      if (!isMounted) {
        return;
      }
      stopLoading();
      error(`Error loading EPUB file: ${ex}`);
      // foliate-js turns a failed read into an unrelated error, so the read's own code
      // comes from the loader; anything else means the book cannot be read.
      setLoadError({
        code: ex instanceof CommandError ? ex.code : (loader?.lastError?.code ?? ErrorCode.epub),
      });
      contextRef.current.dispatch(novelLoadFailed(filePath));
    });

    return () => {
      isMounted = false;
      disposeView(viewRef.current);
      viewRef.current = null;
      jumperRef.current?.cancel();
      jumperRef.current = null;
      loader?.dispose();
      bookRef.current?.destroy?.();
      bookRef.current = null;
    };
  }, [filePath, isNovel, reopenToken]);

  useEffect(() => {
    if (viewRef.current) {
      applyThemeToView(viewRef.current);
    }
  }, [applyThemeToView]);

  useEffect(() => {
    if (!viewRef.current) {
      return;
    }

    const currentCfi = viewRef.current.lastLocation?.cfi;
    const currentIndex = sectionIndexOf(viewRef.current.lastLocation);

    if (cfi && cfi !== currentCfi) {
      jumperRef.current?.jump(jumpTarget(cfi));
    } else if (index !== undefined && index !== currentIndex) {
      jumperRef.current?.jump(index);
    }
  }, [cfi, index]);

  // Until a section is shown no iframe takes the wheel, so the viewer continues the gesture;
  // afterwards wheel events here come from the margins around the iframe and do nothing.
  const handleViewerWheel = useCallback((e: React.WheelEvent) => {
    if (!viewRef.current?.lastLocation) {
      holdWheelGesture(e);
    }
  }, []);

  // Clicks on the margins around the section's iframe bubble to the viewer.
  return {
    viewerRef,
    handleViewerClick: handleClicked,
    handleViewerContextMenu: handleContextMenu,
    handleViewerWheel,
    loadError,
    isLoading,
  };
};
