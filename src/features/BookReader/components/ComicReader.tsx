import { Box, CircularProgress } from "@mui/material";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAppDispatch, useAppSelector } from "../../../store/store";
import { useAdjacentBookNavigation } from "../hooks/useAdjacentBookNavigation";
import { useDisplaySize } from "../hooks/useDisplaySize";
import { useLoupe } from "../hooks/useLoupe";
import { useMagnifiedPages } from "../hooks/useMagnifiedPages";
import { usePageNavigation } from "../hooks/usePageNavigation";
import { useReadingDirection } from "../hooks/useReadingDirection";
import { useViewerController } from "../hooks/useViewerController";
import { useRegisterReaderActions } from "../input/ReaderInputContext";
import type { ViewerSettings } from "../utils/ImageUtils";
import type { PageRequest } from "../utils/pageLoading";
import {
  HALF_SLOT_WIDTH_VAR,
  OBJECT_POSITION,
  type PageSlot,
  pageSlots,
  SLOT_ALT,
  SLOT_HEIGHT_VAR,
  type SlotRole,
  slotBox,
  WHOLE_SLOT_WIDTH_VAR,
  WHOLE_WIDTH,
} from "../utils/pageSlots";
import AdjacentBookConfirmDialog from "./AdjacentBookConfirmDialog";
import Loupe, { type LensPage } from "./Loupe";
import PageErrorMessage from "./PageErrorMessage";

/**
 * The CSS width of a slot.
 *
 * Both single-page and spread slots read their live whole-device-pixel width published by
 * `useDisplaySize` via {@link WHOLE_SLOT_WIDTH_VAR} / {@link HALF_SLOT_WIDTH_VAR} (falling
 * back to `100%` / `50%` before the first measurement), avoiding both fractional-pixel
 * scaling at HiDPI scales and 150 ms resize lag.
 *
 * @param slot The slot being laid out.
 * @returns The CSS `width` value.
 */
const slotCssWidth = (slot: PageSlot): string =>
  slot.width === WHOLE_WIDTH
    ? `var(${WHOLE_SLOT_WIDTH_VAR}, 100%)`
    : `var(${HALF_SLOT_WIDTH_VAR}, 50%)`;

/** Live whole-device-pixel CSS height of a slot, falling back to `100%` before measurement. */
const SLOT_CSS_HEIGHT = `var(${SLOT_HEIGHT_VAR}, 100%)`;

/**
 * Draws one slot of the reader: the image, or the reason it could not be loaded.
 *
 * @param slot The slot describing the page's place and alignment.
 * @param imageRefs Map populated with each slot's mounted `<img>` element for the loupe.
 * @param onImageLoad Called when the displayed `<img>` finishes loading, so the loupe can redraw.
 * @returns The page element, or null while it is still loading.
 */
const renderPage = (
  slot: PageSlot,
  imageRefs: Map<SlotRole, HTMLImageElement>,
  onImageLoad: () => void,
) => {
  const width = slotCssWidth(slot);
  if (slot.url) {
    return (
      <Box
        key={slot.role}
        component="img"
        ref={(element: HTMLImageElement | null) => {
          if (element) imageRefs.set(slot.role, element);
          else imageRefs.delete(slot.role);
        }}
        src={slot.url}
        alt={SLOT_ALT[slot.role]}
        onLoad={onImageLoad}
        sx={{
          width,
          height: SLOT_CSS_HEIGHT,
          flexShrink: 0,
          objectPosition: OBJECT_POSITION[slot.align],
          objectFit: "contain",
        }}
      />
    );
  }
  if (slot.error !== undefined) {
    return <PageErrorMessage key={slot.role} code={slot.error} width={width} />;
  }
  return null;
};

/**
 * Component for displaying images of comics.
 */
export default function ComicReader() {
  const dispatch = useAppDispatch();
  const containerPath = useAppSelector((state) => state.reader.history[state.reader.historyIndex]);
  const entries = useAppSelector((state) => state.reader.entries);
  const index = useAppSelector((state) => state.reader.index);
  const isSpreadShifted = useAppSelector((state) => state.reader.isSpreadShifted);
  const hasPreviews = useAppSelector((state) => state.reader.hasPreviews);
  const book = useAppSelector((state) => state.reader.book);
  const enableSpread = useAppSelector((state) => state.settings.reader.comic.enableSpread);
  const showCoverAsSinglePage = useAppSelector(
    (state) => state.settings.reader.comic.showCoverAsSinglePage,
  );
  const preloadPageCount = useAppSelector(
    (state) => state.settings.reader.comic.cache.preloadPageCount,
  );
  const enableThumbnailPreview = useAppSelector(
    (state) => state.settings.reader.rendering.enableThumbnailPreview,
  );
  const loupeZoom = useAppSelector((state) => state.settings.reader.comic.loupe.zoom);
  const loupeRadius = useAppSelector((state) => state.settings.reader.comic.loupe.radius);

  const readingDirection = useReadingDirection();

  const settings: ViewerSettings = useMemo(
    () => ({
      isTwoPagedView: enableSpread,
      isFirstPageSingleView: showCoverAsSinglePage,
      direction: readingDirection,
      enablePreview: enableThumbnailPreview,
      preloadPageCount,
    }),
    [
      enableSpread,
      showCoverAsSinglePage,
      readingDirection,
      enableThumbnailPreview,
      preloadPageCount,
    ],
  );

  const { onForwardBoundary, onBackwardBoundary, pending, confirmPending, cancelPending } =
    useAdjacentBookNavigation();

  const { isLoupeEnabled, containerRef, handleMouseMove, toggleLoupe, lens } =
    useLoupe(containerPath);
  const displaySize = useDisplaySize(containerRef);
  const imageRefs = useRef(new Map<SlotRole, HTMLImageElement>());

  const { displayedLayout, moveForward, moveBack, moveToFirst, moveToLast, isImageLoading } =
    useViewerController({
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
    });

  const slots = useMemo(
    () => (displayedLayout ? pageSlots(displayedLayout, settings.direction) : []),
    [displayedLayout, settings.direction],
  );
  // Each loaded page on screen, magnified from the box it is drawn into.
  const magnifiedRequests = useMemo<PageRequest[]>(
    () =>
      displaySize.width === 0 || displaySize.height === 0
        ? []
        : slots.flatMap((slot) =>
            slot.entry && slot.url
              ? [{ entry: slot.entry, box: slotBox(displaySize, slot.width) }]
              : [],
          ),
    [slots, displaySize],
  );
  const magnified = useMagnifiedPages(containerPath, magnifiedRequests, loupeZoom, isLoupeEnabled);

  const [showSpinner, setShowSpinner] = useState(false);

  useEffect(() => {
    if (!isImageLoading) {
      setShowSpinner(false);
      return;
    }
    const timer = setTimeout(() => setShowSpinner(true), 300);

    return () => {
      clearTimeout(timer);
    };
  }, [isImageLoading]);

  useRegisterReaderActions(
    {
      nextPage: moveForward,
      previousPage: moveBack,
      firstPage: moveToFirst,
      lastPage: moveToLast,
      toggleLoupe,
    },
    containerRef,
  );
  const { handleClicked, handleContextMenu, handleWheeled } = usePageNavigation();

  // `showSpinner` is cleared only by the effect after loading stops: still true from the
  // last book on the render that opens the next.
  const spinnerOverlay =
    showSpinner && isImageLoading ? (
      <Box
        sx={(theme) => ({
          position: "absolute",
          top: 0,
          left: 0,
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          zIndex: 1,
          pointerEvents: "none",
          backgroundColor:
            theme.palette.mode === "dark" ? "rgba(0, 0, 0, 0.5)" : "rgba(255, 255, 255, 0.5)",
        })}
      >
        <CircularProgress />
      </Box>
    ) : null;

  // The same navigation in both branches: with nothing on screen — a book still opening,
  // or a page that failed — turning the page is how the reader reaches one that works.
  const navigationHandlers = {
    onClick: handleClicked,
    onContextMenu: handleContextMenu,
    onWheel: handleWheeled,
  };

  const confirmDialog = (
    <AdjacentBookConfirmDialog
      request={
        pending
          ? {
              title: pending.book.displayName,
              direction: pending.direction,
              fromSeries: pending.fromSeries,
            }
          : null
      }
      onConfirm={confirmPending}
      onCancel={cancelPending}
    />
  );

  const lensPages = useMemo<LensPage[]>(
    () =>
      slots
        .filter((slot) => slot.url !== undefined)
        .map((slot) => ({
          slot,
          displayed: () => imageRefs.current.get(slot.role),
          magnified: slot.entry ? magnified.get(slot.entry) : undefined,
        })),
    [slots, magnified],
  );

  const pages = () => {
    if (!displayedLayout) {
      return spinnerOverlay;
    }

    return (
      <Loupe
        isLoupeEnabled={isLoupeEnabled}
        lens={lens}
        pages={lensPages}
        zoom={loupeZoom}
        radius={loupeRadius}
      >
        <Box sx={{ display: "flex", width: "100%", height: "100%" }}>
          {spinnerOverlay}
          {slots.map((slot) => renderPage(slot, imageRefs.current, lens.drawNow))}
        </Box>
      </Loupe>
    );
  };

  // One root whether or not a page is on screen: the reader area has to be measured
  // before the first page is asked for, and a second root would leave the size observer
  // watching the node React swapped out. The dialog sits beside that root: it renders
  // through a portal, but React events bubble along the component tree, so inside the
  // root its clicks and wheel would turn the page behind it.
  return (
    <>
      <Box
        tabIndex={0}
        {...navigationHandlers}
        onMouseMove={handleMouseMove}
        ref={containerRef}
        data-testid="comic-reader-area"
        sx={{
          width: "100%",
          height: "100%",
        }}
      >
        {pages()}
      </Box>
      {confirmDialog}
    </>
  );
}
