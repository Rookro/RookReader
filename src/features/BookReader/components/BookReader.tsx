import AutoAwesomeMotion from "@mui/icons-material/AutoAwesomeMotion";
import Bookmarks from "@mui/icons-material/Bookmarks";
import Folder from "@mui/icons-material/Folder";
import History from "@mui/icons-material/History";
import MenuBookOutlined from "@mui/icons-material/MenuBookOutlined";
import PhotoLibrary from "@mui/icons-material/PhotoLibrary";
import { Box, CircularProgress, Stack, type SxProps, type Theme } from "@mui/material";
import { Allotment } from "allotment";
import { useCallback, useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import DropOverlay from "../../../components/ui/DropOverlay";
import ErrorBoundary from "../../../components/ui/ErrorBoundary/ErrorBoundary";
import ErrorScreen from "../../../components/ui/ErrorBoundary/ErrorScreen";
import { usePaneSizes } from "../../../hooks/usePaneSizes";
import { useViewShown } from "../../../hooks/useViewShown";
import { useWindowDrop } from "../../../hooks/useWindowDrop";
import { useAppDispatch, useAppSelector } from "../../../store/store";
import SidePanels from "../../SidePane/components/SidePanels";
import SideTabs from "../../SidePane/components/SideTabs";
import { SidePaneFocusProvider } from "../../SidePane/SidePaneFocusContext";
import type { SideTab } from "../../SidePane/types";
import { useBookmarkSync } from "../hooks/useBookmarkSync";
import { useFileNavigatorWatcher } from "../hooks/useFileNavigatorWatcher";
import { useOpenSeriesSync } from "../hooks/useOpenSeriesSync";
import { ReaderInputProvider } from "../input/ReaderInputContext";
import { selectOpenSeriesId } from "../openSeriesSlice";
import { openBook } from "../slice";
import { pageThumbnails } from "../utils/pageThumbnails";
import { holdWheelGesture } from "../utils/wheelGesture";
import AdjacentBookHost from "./AdjacentBookHost";
import BookmarkViewer from "./BookmarkViewer/BookmarkViewer";
import ComicReader from "./ComicReader";
import ControlSlider from "./ControlSlider";
import FileNavigator from "./FileNavigator/FileNavigator";
import HistoryViewer from "./HistoryViewer/HistoryViewer";
import ImageEntriesViewer from "./ImageEntriesViewer/ImageEntriesViewer";
import NovelReader from "./NovelReader";
import ReaderEmptyState from "./ReaderEmptyState";
import ReaderToolbar from "./ReaderToolbar";
import SeriesViewer from "./SeriesViewer/SeriesViewer";

/** The Series tab's own number; see `SideTab.id`. */
const SERIES_TAB_ID = 4;

/**
 * Props for the BookReader component
 */
export interface BookReaderProps {
  /** Styles for the BookReader component */
  sx?: SxProps<Theme>;
}

/**
 * Component for rendering a book reader.
 */
export default function BookReader({ sx }: BookReaderProps) {
  const { t } = useTranslation();
  useBookmarkSync();
  useOpenSeriesSync();
  useFileNavigatorWatcher();
  const isReaderShown = useViewShown();
  const isHidden = useAppSelector((state) => state.settings.layout.sidePane.isHidden);
  const tabIndex = useAppSelector((state) => state.settings.layout.sidePane.tabIndex);
  const containerPath = useAppSelector((state) => state.reader.history[state.reader.historyIndex]);
  const isNovel = useAppSelector((state) => state.reader.isNovel);
  const isLoading = useAppSelector((state) => state.reader.isLoading);
  const entries = useAppSelector((state) => state.reader.entries);
  const recordReadingHistory = useAppSelector(
    (state) => state.settings.history.recordReadingHistory,
  );
  const dispatch = useAppDispatch();

  // The images of a book go with it, also when no list of pages is shown then.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `entries` stands for the open book.
  useEffect(() => () => pageThumbnails.clear(), [entries]);

  const { paneSizes, setPaneSizes } = usePaneSizes("book-reader-left-pane-sizes");

  const handlePaneSizeChanged = useCallback(
    (sizes: number[]) => {
      // Only update if the side pane is visible and has a non-zero size.
      // This prevents saving 0 sizes when the pane is hidden or in the process of being hidden.
      if (!isHidden && sizes.length > 0 && sizes[0] > 0) {
        setPaneSizes(sizes);
      }
    },
    [setPaneSizes, isHidden],
  );

  const handleDropped = useCallback(
    (paths: string[]) => {
      if (paths && paths.length > 0) {
        dispatch(openBook({ path: paths[0], origin: { kind: "dragDrop" } }));
      }
    },
    [dispatch],
  );
  const isDragging = useWindowDrop(handleDropped, isReaderShown);

  const isRestoring = useAppSelector((state) => state.reader.isRestoringLastBook);
  // None was opened, or the last one could not be. Blank while the last book is looked up, so the
  // guidance does not flash before it opens.
  const isWithoutBook = useAppSelector(
    ({ reader }) =>
      reader.entries.length === 0 &&
      !reader.isNovel &&
      !reader.isLoading &&
      !reader.isRestoringLastBook,
  );
  const isInSeries = useAppSelector((state) => selectOpenSeriesId(state) !== null);
  // While the last book is looked up, the chosen tab waits for it: the first one would appear
  // for a moment and read its folder.
  const showsSeries = isInSeries || (isRestoring && tabIndex === SERIES_TAB_ID);

  // The labels double as the tabs' accessible names and tooltips, so they reuse the
  // same titles the panels show in their headers.
  const tabs: SideTab[] = useMemo(() => {
    const tabs: SideTab[] = [
      {
        id: 0,
        label: t("book-reader.file-navigator.title"),
        icon: <Folder />,
        panel: <FileNavigator />,
      },
      {
        id: 1,
        label: t("book-reader.pages-viewer.title"),
        icon: <PhotoLibrary />,
        panel: <ImageEntriesViewer />,
      },
    ];

    if (recordReadingHistory) {
      tabs.push({
        id: 2,
        label: t("book-reader.history-viewer.title"),
        icon: <History />,
        panel: <HistoryViewer />,
      });
    }
    tabs.push({
      id: 3,
      label: t("book-reader.bookmark-viewer.title"),
      icon: <Bookmarks />,
      panel: <BookmarkViewer />,
    });
    if (showsSeries) {
      tabs.push({
        id: SERIES_TAB_ID,
        label: t("book-reader.series-viewer.title"),
        icon: <AutoAwesomeMotion />,
        panel: <SeriesViewer />,
      });
    }
    return tabs;
  }, [recordReadingHistory, showsSeries, t]);
  const tabIds = useMemo(() => tabs.map((tab) => tab.id), [tabs]);
  // The first tab stands in for a saved one that is not shown (History while it is off, Series
  // while the open book is in none).
  const shownTab = Math.max(0, tabIds.indexOf(tabIndex));

  return (
    <SidePaneFocusProvider tabIds={tabIds}>
      <ReaderInputProvider>
        <Stack
          direction="column"
          sx={{ width: "100%", height: "100%", ...sx }}
          data-testid="book-reader"
        >
          <ReaderToolbar />
          <Stack direction="row" sx={{ width: "100%", height: "100%" }}>
            <SideTabs tabs={tabs} index={shownTab} isHidden={isHidden} />
            <Box sx={{ flex: 1 }}>
              <Allotment
                defaultSizes={paneSizes}
                proportionalLayout={false}
                onChange={handlePaneSizeChanged}
              >
                <Allotment.Pane preferredSize={320} minSize={210} visible={!isHidden}>
                  <SidePanels tabs={tabs} index={shownTab} isHidden={isHidden} />
                </Allotment.Pane>
                <Allotment.Pane>
                  <Box
                    sx={{
                      position: "relative",
                      width: "100%",
                      height: "100%",
                      backgroundColor: (theme) => theme.palette.background.default,
                    }}
                  >
                    {/* The end of a load counts too: only then is it known whether the book
                        is a novel. */}
                    <ErrorBoundary
                      name="page area"
                      resetKey={`${containerPath}|${isLoading}`}
                      fallback={(retry) => (
                        <ErrorScreen message={t("error-screen.page")} onRetry={retry} />
                      )}
                    >
                      {/* The comic viewer stays mounted underneath, so the next book needs no
                          new measurement. A novel is not kept: it would start reading the
                          incoming file. */}
                      {isNovel ? (
                        !isLoading && <NovelReader filePath={containerPath} />
                      ) : (
                        <ComicReader />
                      )}
                      {isWithoutBook && <ReaderEmptyState />}
                    </ErrorBoundary>
                    {isLoading && (
                      // Continues a wheel gesture while the book loads, so the rest of a spin
                      // does not turn pages in the new book.
                      <Box
                        onWheel={holdWheelGesture}
                        sx={{
                          position: "absolute",
                          inset: 0,
                          zIndex: 2,
                          display: "flex",
                          justifyContent: "center",
                          alignItems: "center",
                        }}
                      >
                        <CircularProgress />
                      </Box>
                    )}
                    <DropOverlay
                      open={isDragging}
                      message={t("book-reader.drop-to-open")}
                      icon={MenuBookOutlined}
                    />
                  </Box>
                </Allotment.Pane>
              </Allotment>
            </Box>
          </Stack>
          <ControlSlider />
        </Stack>
        {/* Outside the reader content: the dialog renders through a portal, but React events
            bubble along the component tree, so inside it its clicks and wheel would turn the
            page behind it. */}
        <AdjacentBookHost />
      </ReaderInputProvider>
    </SidePaneFocusProvider>
  );
}
