import { Box, Stack, Typography, useTheme } from "@mui/material";
import { error } from "@tauri-apps/plugin-log";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  List,
  type ListImperativeAPI,
  type RowComponentProps,
  useListCallbackRef,
} from "react-window";
import { useElementSize } from "../../../../hooks/useElementSize";
import { useListKeyboardNavigation } from "../../../../hooks/useListKeyboardNavigation";
import { usePointerFocusRelease } from "../../../../hooks/usePointerFocusRelease";
import { useViewShown } from "../../../../hooks/useViewShown";
import { useAppDispatch, useAppSelector } from "../../../../store/store";
import { initialScrollTop } from "../../../../utils/ScrollUtils";
import PanelLoading from "../../../SidePane/components/PanelLoading";
import SidePanelHeader from "../../../SidePane/components/SidePanelHeader";
import {
  type PanelFocusRequest,
  useRegisterSidePanel,
  useSidePaneFocus,
} from "../../../SidePane/SidePaneFocusContext";
import { type ReaderState, setImageIndex } from "../../slice";
import { ItemRow } from "./ItemRow";
import { PAGE_CELL_HEIGHT, PAGE_CELL_NAME_HEIGHT, PageCell } from "./PageCell";

/** The height of a row with the title of a novel's section. */
const SECTION_ROW_HEIGHT = 36;
/** The narrowest a page's cell gets while there are more than two columns. */
const MIN_CELL_WIDTH = 120;
/** The space around a page's cell. */
const CELL_GAP = 3;

// A spread puts the page after the current one on screen too, so both are selected.
const isPageSelected = (reader: ReaderState, index: number): boolean =>
  reader.entries.length > 0 &&
  reader.index >= 0 &&
  (index === reader.index || (reader.isSpreadDisplayed && index === reader.index + 1));

/** Props for the row components. */
interface RowProps {
  entries: string[];
  /** How many pages stand side by side. */
  columns: number;
  /** Whether the entries are file names to show; a PDF's are not. */
  showsNames: boolean;
  onOpen: (index: number) => void;
  rowId: (index: number) => string;
  isKeyboardActive: (index: number) => boolean;
}

/** The rows react-window reports. */
interface RowRange {
  startIndex: number;
  stopIndex: number;
}

/** Whether a page is on screen in the reader; renders the caller only when that changes. */
const useIsPageSelected = (index: number): boolean =>
  useAppSelector((state) => isPageSelected(state.reader, index));

/** A cell of a row of pages. */
function Page({
  index,
  entries,
  showsNames,
  onOpen,
  rowId,
  isKeyboardActive,
}: RowProps & { index: number }) {
  return (
    <PageCell
      index={index}
      name={showsNames ? entries[index] : null}
      selected={useIsPageSelected(index)}
      id={rowId(index)}
      keyboardActive={isKeyboardActive(index)}
      onClick={onOpen}
    />
  );
}

/** A row of pages of a comic or a PDF, always from left to right. */
function PageRow({
  index: row,
  style,
  ariaAttributes: _ariaAttributes,
  ...props
}: RowComponentProps<RowProps>) {
  const { columns, entries } = props;
  const first = row * columns;
  const count = Math.min(columns, entries.length - first);
  return (
    <Box role="none" style={style} sx={{ display: "flex" }}>
      {Array.from({ length: count }, (_, column) => first + column).map((index) => (
        <Box
          key={index}
          role="none"
          sx={{ width: `${100 / columns}%`, padding: `${CELL_GAP}px`, boxSizing: "border-box" }}
        >
          <Page index={index} {...props} />
        </Box>
      ))}
    </Box>
  );
}

/** The row of a novel's section. */
function SectionRow({
  index,
  entries,
  style,
  onOpen,
  rowId,
  isKeyboardActive,
}: RowComponentProps<RowProps>) {
  const entry = entries[index];
  const selected = useIsPageSelected(index);
  return (
    <ItemRow
      key={entry}
      entry={entry}
      index={index}
      selected={selected}
      id={rowId(index)}
      keyboardActive={isKeyboardActive(index)}
      onClick={onOpen}
      style={style}
    />
  );
}

/**
 * The pages of the open book: a grid of pictures for a comic or a PDF, a list of titles for the
 * sections of a novel.
 */
export default function ImageEntriesViewer() {
  const { t } = useTranslation();
  const entries = useAppSelector((state) => state.reader.entries);
  const index = useAppSelector((state) => state.reader.index);
  const isNovel = useAppSelector((state) => state.reader.isNovel);
  const isPdf = useAppSelector(
    ({ reader }) =>
      !reader.isDirectory &&
      reader.history[reader.historyIndex]?.toLowerCase().endsWith(".pdf") === true,
  );
  // A novel tells its sections some time after it was opened.
  const isAwaitingPages = useAppSelector(
    ({ reader }) =>
      reader.isLoading ||
      reader.isRestoringLastBook ||
      (reader.isNovel && !reader.loadFailed && reader.entries.length === 0),
  );
  const dispatch = useAppDispatch();
  const theme = useTheme();
  const selectedIndex = entries.length > 0 ? index : -1;
  const [list, setList] = useListCallbackRef(null);
  // `list` is still null in the effects of the first render, where a pending focus request runs.
  const listApiRef = useRef<ListImperativeAPI | null>(null);
  const handleListRef = useCallback(
    (api: ListImperativeAPI | null) => {
      listApiRef.current = api;
      setList(api);
    },
    [setList],
  );
  const panelRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  // The reader is hidden behind the bookshelf: measure afresh when it is shown again.
  const isReaderShown = useViewShown();
  const { width: boxWidth, height: listHeight } = useElementSize(
    boxRef,
    100,
    isReaderShown,
    "height",
  );
  // A hidden pane has no width; the columns stay as they are until it is shown again.
  const [width, setWidth] = useState(boxWidth);
  if (boxWidth > 0 && boxWidth !== width) {
    setWidth(boxWidth);
  }
  const panelPointer = usePointerFocusRelease();
  const { isKeyboardInPane, returnToReader, requestPanelFocus } = useSidePaneFocus();

  const columns = isNovel
    ? 1
    : Math.max(2, Math.floor((width - theme.customScrollbar.width) / MIN_CELL_WIDTH));
  const rowHeight = isNovel
    ? SECTION_ROW_HEIGHT
    : PAGE_CELL_HEIGHT + (isPdf ? 0 : PAGE_CELL_NAME_HEIGHT) + 2 * CELL_GAP;
  const rowCount = Math.ceil(entries.length / columns);
  /** The columns the list was last laid out with. */
  const shownColumnsRef = useRef(columns);
  /** The list's offset; the element's own may be cut already when the columns have changed. */
  const scrollTopRef = useRef(0);

  const rowKeys = useMemo(() => entries.map((_, i) => i), [entries]);
  const scrollToIndex = useCallback((index: number) => {
    try {
      const row = Math.floor(index / shownColumnsRef.current);
      listApiRef.current?.scrollToRow({ align: "smart", behavior: "instant", index: row });
    } catch (e) {
      error(`Failed to scroll to row ${index}: ${e}`);
    }
  }, []);
  const nav = useListKeyboardNavigation({
    rowKeys,
    currentKey: entries.length > 0 ? index : null,
    label: t("book-reader.pages-viewer.title"),
    scrollToIndex,
    pageSize: () =>
      Math.max(1, Math.floor((listApiRef.current?.element?.clientHeight ?? 0) / rowHeight)),
    columns,
    onOpen: (_key, index) => {
      returnToReader();
      dispatch(setImageIndex(index));
    },
    onBecameEmpty: () => {
      panelRef.current?.focus();
      // After another book was opened, its pages are still to come.
      if (isAwaitingPages) {
        requestPanelFocus("current", isKeyboardInPane);
      }
    },
    isKeyboardInUse: isKeyboardInPane,
  });
  const keyboardHasList = nav.hasFocus && isKeyboardInPane;

  useRegisterSidePanel(
    (request: PanelFocusRequest) => {
      if (!nav.focusList(request)) {
        panelRef.current?.focus();
      }
    },
    entries.length === 0 ? !isAwaitingPages : list?.element != null,
  );

  // A list starts at an offset of its own.
  useLayoutEffect(() => {
    scrollTopRef.current = list?.element?.scrollTop ?? 0;
  }, [list]);

  // Another number of columns moves every page to another row. The current page stays at its
  // height, or the first page in view when the current one is not in view.
  useLayoutEffect(() => {
    const shownColumns = shownColumnsRef.current;
    if (shownColumns === columns) {
      return;
    }
    shownColumnsRef.current = columns;
    // A list that has just mounted, as for another book, starts at the current page.
    const element = list?.element;
    if (!element) {
      return;
    }
    const scrollTop = scrollTopRef.current;
    const currentTop = Math.floor(selectedIndex / shownColumns) * rowHeight;
    const isCurrentInView =
      currentTop + rowHeight > scrollTop && currentTop < scrollTop + element.clientHeight;
    const kept = isCurrentInView ? selectedIndex : Math.floor(scrollTop / rowHeight) * shownColumns;
    const movedRows = Math.floor(kept / columns) - Math.floor(kept / shownColumns);
    element.scrollTop = scrollTop + movedRows * rowHeight;
    scrollTopRef.current = element.scrollTop;
  }, [columns, list, rowHeight, selectedIndex]);

  // Scroll to make the selected item visible before the browser paints.
  useLayoutEffect(() => {
    if (selectedIndex !== -1 && list?.element && !keyboardHasList) {
      scrollToIndex(selectedIndex);
    }
  }, [selectedIndex, list, keyboardHasList, scrollToIndex]);

  const { setActiveKey, rowId, isKeyboardActive, onRowsRendered } = nav;
  const handleRowsRendered = useCallback(
    (visible: RowRange, all: RowRange) => {
      const inPages = ({ startIndex, stopIndex }: RowRange): RowRange => ({
        startIndex: startIndex * columns,
        stopIndex: stopIndex * columns + columns - 1,
      });
      onRowsRendered(inPages(visible), inPages(all));
    },
    [columns, onRowsRendered],
  );
  const handlePageOpened = useCallback(
    (index: number) => {
      setActiveKey(index);
      dispatch(setImageIndex(index));
    },
    [dispatch, setActiveKey],
  );

  const rowData: RowProps = useMemo(
    () => ({
      entries,
      columns,
      showsNames: !isPdf,
      onOpen: handlePageOpened,
      rowId,
      isKeyboardActive,
    }),
    [entries, columns, isPdf, handlePageOpened, rowId, isKeyboardActive],
  );

  return (
    <Stack
      ref={panelRef}
      tabIndex={-1}
      onPointerDown={panelPointer.onPointerDown}
      onFocus={panelPointer.onFocus}
      sx={{
        width: "100%",
        height: "100%",
      }}
    >
      <SidePanelHeader title={t("book-reader.pages-viewer.title")} />
      <Box ref={boxRef} sx={{ flexGrow: 1, overflow: "auto" }}>
        {entries.length === 0 && isAwaitingPages ? (
          <PanelLoading />
        ) : entries.length === 0 ? (
          <Box sx={{ display: "flex", justifyContent: "center", alignItems: "center" }}>
            <Typography sx={{ overflowWrap: "anywhere" }}>
              {t("book-reader.pages-viewer.no-pages")}
            </Typography>
          </Box>
        ) : (
          // The List reads its height and offset once, when it mounts.
          listHeight > 0 && (
            <List
              rowComponent={isNovel ? SectionRow : PageRow}
              rowProps={rowData}
              rowCount={rowCount}
              rowHeight={rowHeight}
              overscanCount={isNovel ? 5 : 1}
              defaultHeight={listHeight}
              defaultScrollOffset={initialScrollTop({
                targetIndex: selectedIndex,
                columnCount: columns,
                rowHeight,
                rowCount,
                viewportHeight: listHeight,
              })}
              listRef={handleListRef}
              {...nav.listProps}
              onRowsRendered={handleRowsRendered}
              onScroll={(e) => {
                scrollTopRef.current = e.currentTarget.scrollTop;
              }}
            />
          )
        )}
      </Box>
    </Stack>
  );
}
