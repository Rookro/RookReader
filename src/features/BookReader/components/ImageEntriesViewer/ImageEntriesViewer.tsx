import { Box, Stack, Typography } from "@mui/material";
import { error } from "@tauri-apps/plugin-log";
import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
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
import SidePanelHeader from "../../../SidePane/components/SidePanelHeader";
import {
  type PanelFocusRequest,
  useRegisterSidePanel,
  useSidePaneFocus,
} from "../../../SidePane/SidePaneFocusContext";
import { type ReaderState, setImageIndex } from "../../slice";
import { ItemRow } from "./ItemRow";

const ROW_HEIGHT = 36;

// A spread puts the page after the current one on screen too, so both are selected.
const isPageSelected = (reader: ReaderState, index: number): boolean =>
  reader.entries.length > 0 &&
  reader.index >= 0 &&
  (index === reader.index || (reader.isSpreadDisplayed && index === reader.index + 1));

/** Props for the row component. */
interface RowProps {
  entries: string[];
  onClick: (e: React.MouseEvent<HTMLDivElement>, index: number) => void;
  rowId: (index: number) => string;
  isKeyboardActive: (index: number) => boolean;
}

/** Component to display a single row in the image entries list. */
function Row({
  index,
  entries,
  style,
  onClick,
  rowId,
  isKeyboardActive,
}: RowComponentProps<RowProps>) {
  const entry = entries[index];
  // Only the rows whose answer changes render on a page turn.
  const selected = useAppSelector((state) => isPageSelected(state.reader, index));
  return (
    <ItemRow
      key={entry}
      entry={entry}
      index={index}
      selected={selected}
      id={rowId(index)}
      keyboardActive={isKeyboardActive(index)}
      onClick={onClick}
      style={style}
    />
  );
}

/**
 * Component to display a list of image entries.
 */
export default function ImageEntriesViewer() {
  const { t } = useTranslation();
  const entries = useAppSelector((state) => state.reader.entries);
  const index = useAppSelector((state) => state.reader.index);
  const dispatch = useAppDispatch();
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
  const { height: listHeight } = useElementSize(boxRef, 100, isReaderShown, "height");
  const panelPointer = usePointerFocusRelease();
  const { isKeyboardInPane, returnToReader } = useSidePaneFocus();

  const rowKeys = useMemo(() => entries.map((_, i) => i), [entries]);
  const scrollToIndex = useCallback((index: number) => {
    try {
      listApiRef.current?.scrollToRow({ align: "smart", behavior: "instant", index });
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
      Math.max(1, Math.floor((listApiRef.current?.element?.clientHeight ?? 0) / ROW_HEIGHT)),
    onOpen: (_key, index) => {
      returnToReader();
      dispatch(setImageIndex(index));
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
    entries.length === 0 || list?.element != null,
  );

  // Scroll to make the selected item visible before the browser paints.
  useLayoutEffect(() => {
    if (selectedIndex === -1 || entries.length === 0 || !list?.element || keyboardHasList) {
      return;
    }
    try {
      list.scrollToRow({ align: "smart", behavior: "instant", index: selectedIndex });
    } catch (e) {
      error(`Failed to scroll to row ${selectedIndex} (List length: ${entries.length}): ${e}`);
    }
  }, [selectedIndex, entries.length, list, keyboardHasList]);

  const { setActiveKey, rowId, isKeyboardActive } = nav;
  const handleListItemClicked = useCallback(
    (_e: React.MouseEvent<HTMLDivElement>, index: number) => {
      setActiveKey(index);
      dispatch(setImageIndex(index));
    },
    [dispatch, setActiveKey],
  );

  const rowData: RowProps = useMemo(
    () => ({
      entries,
      onClick: handleListItemClicked,
      rowId,
      isKeyboardActive,
    }),
    [entries, handleListItemClicked, rowId, isKeyboardActive],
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
        {entries.length === 0 ? (
          <Box sx={{ display: "flex", justifyContent: "center", alignItems: "center" }}>
            <Typography sx={{ overflowWrap: "anywhere" }}>
              {t("book-reader.pages-viewer.no-pages")}
            </Typography>
          </Box>
        ) : (
          // The List reads its height and offset once, when it mounts.
          listHeight > 0 && (
            <List
              rowComponent={Row}
              rowProps={rowData}
              rowCount={entries.length}
              rowHeight={ROW_HEIGHT}
              overscanCount={5}
              defaultHeight={listHeight}
              defaultScrollOffset={initialScrollTop({
                targetIndex: selectedIndex,
                rowHeight: ROW_HEIGHT,
                rowCount: entries.length,
                viewportHeight: listHeight,
              })}
              listRef={handleListRef}
              {...nav.listProps}
              onRowsRendered={nav.onRowsRendered}
            />
          )
        )}
      </Box>
    </Stack>
  );
}
