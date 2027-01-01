import { Box, Divider, Stack, Typography } from "@mui/material";
import { error } from "@tauri-apps/plugin-log";
import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  List,
  type ListImperativeAPI,
  type RowComponentProps,
  useListCallbackRef,
} from "react-window";
import Tooltip from "../../../../components/ui/Tooltip";
import type { BookWithState } from "../../../../domain/entities";
import { useElementSize } from "../../../../hooks/useElementSize";
import { useListKeyboardNavigation } from "../../../../hooks/useListKeyboardNavigation";
import { usePointerFocusRelease } from "../../../../hooks/usePointerFocusRelease";
import { useViewShown } from "../../../../hooks/useViewShown";
import { useAppDispatch, useAppSelector } from "../../../../store/store";
import { initialScrollTop } from "../../../../utils/ScrollUtils";
import SidePanelHeader from "../../../SidePane/components/SidePanelHeader";
import {
  type PanelFocusRequest,
  useRegisterSidePanel,
  useSidePaneFocus,
} from "../../../SidePane/SidePaneFocusContext";
import { selectIsSidePaneHidden } from "../../../SidePane/selectors";
import { selectOpenSeriesId } from "../../openSeriesSlice";
import { openBook } from "../../slice";
import { ItemRow } from "./ItemRow";

/** The height of a row: a cover of 48 px, or a title of two lines, a caption and a bar. */
const ROW_HEIGHT = 66;

const NO_BOOKS: BookWithState[] = [];

/** Takes a text off the screen but leaves it to screen readers. */
const FOR_SCREEN_READERS = {
  position: "absolute",
  width: "1px",
  height: "1px",
  overflow: "hidden",
  clipPath: "inset(50%)",
  whiteSpace: "nowrap",
} as const;

/** Props for the row component. */
interface RowProps {
  books: BookWithState[];
  selectedIndex: number;
  onClick: (book: BookWithState) => void;
  rowId: (index: number) => string;
  isKeyboardActive: (index: number) => boolean;
}

/** Row component for the series viewer. */
function Row({
  index,
  style,
  books,
  selectedIndex,
  onClick,
  rowId,
  isKeyboardActive,
}: RowComponentProps<RowProps>) {
  const book = books[index];
  return (
    <ItemRow
      key={book.id}
      book={book}
      selected={selectedIndex === index}
      id={rowId(index)}
      keyboardActive={isKeyboardActive(index)}
      onClick={onClick}
      style={style}
    />
  );
}

/** Lists the volumes of the open book's series, in series order. */
export default function SeriesViewer() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const seriesId = useAppSelector(selectOpenSeriesId);
  const name = useAppSelector(
    (state) => state.series.series.find((series) => series.id === seriesId)?.name,
  );
  const openSeries = useAppSelector((state) => state.openSeries);
  const openPath = useAppSelector((state) => state.reader.history[state.reader.historyIndex]);
  const openBookId = useAppSelector((state) => state.reader.book?.id);
  const origin = useAppSelector((state) => state.reader.origin);

  // Until the effect that reads another series has run, the list is still the one before.
  const isCurrent = seriesId !== null && openSeries.seriesId === seriesId;
  const books = isCurrent ? openSeries.books : NO_BOOKS;
  const status = isCurrent ? openSeries.status : "loading";

  // No book is known while a volume loads or after it failed to load.
  const selectedIndex = useMemo(
    () =>
      books.findIndex((book) =>
        openBookId === undefined ? book.filePath === openPath : book.id === openBookId,
      ),
    [books, openBookId, openPath],
  );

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
  const isPaneHidden = useAppSelector(selectIsSidePaneHidden);
  const isListShown = isReaderShown && !isPaneHidden;
  const { height: listHeight } = useElementSize(boxRef, 100, isReaderShown, "height");
  const panelPointer = usePointerFocusRelease();
  const { isKeyboardInPane, returnToReader, requestPanelFocus } = useSidePaneFocus();

  const openVolume = useCallback(
    (book: BookWithState) => {
      // The origin stays, as for the next book: it says where to go on outside a series.
      dispatch(openBook({ path: book.filePath, origin }));
    },
    [dispatch, origin],
  );

  const title = t("book-reader.series-viewer.title");
  const rowKeys = useMemo(() => books.map((book) => book.id), [books]);
  const scrollToIndex = useCallback((index: number) => {
    try {
      listApiRef.current?.scrollToRow({ align: "smart", behavior: "instant", index });
    } catch (e) {
      error(`Failed to scroll to row ${index}: ${e}`);
    }
  }, []);
  const nav = useListKeyboardNavigation({
    rowKeys,
    currentKey: books[selectedIndex]?.id ?? null,
    label: name === undefined ? title : t("book-reader.series-viewer.list-label", { name }),
    scrollToIndex,
    pageSize: () =>
      Math.max(1, Math.floor((listApiRef.current?.element?.clientHeight ?? 0) / ROW_HEIGHT)),
    onOpen: (_key, index) => {
      returnToReader();
      openVolume(books[index]);
    },
    onBecameEmpty: () => {
      panelRef.current?.focus();
      // After a book of another series opened, its list is still to come.
      if (status === "loading") {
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
    books.length === 0 ? status === "succeeded" || status === "failed" : list?.element != null,
  );

  // Scroll to make the open volume visible before the browser paints. A hidden list does not
  // scroll, so it scrolls when it is shown again.
  useLayoutEffect(() => {
    if (isListShown && selectedIndex !== -1 && list?.element && !keyboardHasList) {
      scrollToIndex(selectedIndex);
    }
  }, [isListShown, selectedIndex, list, keyboardHasList, scrollToIndex]);

  const { setActiveKey, rowId, isKeyboardActive } = nav;
  const handleRowClicked = useCallback(
    (book: BookWithState) => {
      setActiveKey(book.id);
      openVolume(book);
    },
    [openVolume, setActiveKey],
  );
  const rowProps: RowProps = useMemo(
    () => ({ books, selectedIndex, onClick: handleRowClicked, rowId, isKeyboardActive }),
    [books, selectedIndex, handleRowClicked, rowId, isKeyboardActive],
  );

  const place = selectedIndex + 1;
  return (
    <Stack
      ref={panelRef}
      tabIndex={-1}
      onPointerDown={panelPointer.onPointerDown}
      onFocus={panelPointer.onFocus}
      sx={{ width: "100%", height: "100%" }}
    >
      <SidePanelHeader
        title={title}
        actions={
          place > 0 && (
            <>
              <Typography
                aria-hidden
                variant="caption"
                noWrap
                sx={{ flexShrink: 0, color: "text.secondary", fontVariantNumeric: "tabular-nums" }}
              >
                {`${place} / ${books.length}`}
              </Typography>
              <Box component="span" sx={FOR_SCREEN_READERS}>
                {t("book-reader.series-viewer.place", { place, total: books.length })}
              </Box>
            </>
          )
        }
      />
      {name !== undefined && (
        <>
          <Tooltip title={name} describeChild followCursor placement="right-start">
            <Typography
              sx={{
                flexShrink: 0,
                padding: "4px 8px",
                fontSize: 13,
                fontWeight: 500,
                lineHeight: 1.3,
                overflowWrap: "anywhere",
              }}
            >
              <Box
                component="span"
                sx={{
                  display: "-webkit-box",
                  WebkitBoxOrient: "vertical",
                  WebkitLineClamp: 2,
                  overflow: "hidden",
                }}
              >
                {name}
              </Box>
            </Typography>
          </Tooltip>
          <Divider />
        </>
      )}
      <Box ref={boxRef} sx={{ flexGrow: 1, overflow: "auto" }}>
        {status === "failed" && (
          <Typography sx={{ overflowWrap: "anywhere" }}>
            {t("book-reader.series-viewer.load-failed")}
          </Typography>
        )}
        {/* The List reads its height and offset once, when it mounts. */}
        {books.length > 0 && listHeight > 0 && (
          <List
            rowComponent={Row}
            rowProps={rowProps}
            rowCount={books.length}
            rowHeight={ROW_HEIGHT}
            overscanCount={5}
            defaultHeight={listHeight}
            defaultScrollOffset={initialScrollTop({
              targetIndex: selectedIndex,
              rowHeight: ROW_HEIGHT,
              rowCount: books.length,
              viewportHeight: listHeight,
            })}
            listRef={handleListRef}
            {...nav.listProps}
            onRowsRendered={nav.onRowsRendered}
          />
        )}
      </Box>
    </Stack>
  );
}
