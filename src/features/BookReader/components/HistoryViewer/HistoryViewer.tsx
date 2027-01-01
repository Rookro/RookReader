import DeleteSweep from "@mui/icons-material/DeleteSweep";
import Search from "@mui/icons-material/Search";
import { Box, IconButton, InputAdornment, OutlinedInput, Stack, Typography } from "@mui/material";
import { error } from "@tauri-apps/plugin-log";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  List,
  type ListImperativeAPI,
  type RowComponentProps,
  useListCallbackRef,
} from "react-window";
import ConfirmDialog from "../../../../components/ui/ConfirmDialog";
import { useContextMenuRegistry } from "../../../../components/ui/ContextMenu/useContextMenuRegistry";
import Tooltip from "../../../../components/ui/Tooltip";
import type { BookWithState } from "../../../../domain/entities";
import { useElementSize } from "../../../../hooks/useElementSize";
import { useListKeyboardNavigation } from "../../../../hooks/useListKeyboardNavigation";
import { usePointerFocusRelease } from "../../../../hooks/usePointerFocusRelease";
import { useViewShown } from "../../../../hooks/useViewShown";
import { isBareEscape, isComposing } from "../../../../input/guards";
import { useAppDispatch, useAppSelector } from "../../../../store/store";
import { releaseMouseFocus } from "../../../../utils/releaseMouseFocus";
import { initialScrollTop } from "../../../../utils/ScrollUtils";
import { clearAllHistory, historyListHidden } from "../../../History/slice";
import SidePanelHeader from "../../../SidePane/components/SidePanelHeader";
import {
  type PanelFocusRequest,
  useRegisterSidePanel,
  useSidePaneFocus,
} from "../../../SidePane/SidePaneFocusContext";
import { selectIsSidePaneHidden } from "../../../SidePane/selectors";
import { useHistoryIndex } from "../../hooks/useHistoryIndex";
import { openBook } from "../../slice";
import { andSearch } from "../../utils/HistoryViewerUtils";
import { ItemRow } from "./ItemRow";

/** The height of a row: a cover of 48 px, or a title of two lines, a caption and a bar. */
const ROW_HEIGHT = 66;

/** Props for the row component. */
interface RowProps {
  entries: BookWithState[];
  selectedIndex: number;
  today: number;
  onClick: (e: React.MouseEvent<HTMLElement>, entry: BookWithState, index: number) => void;
  rowId: (index: number) => string;
  isKeyboardActive: (index: number) => boolean;
  registerMenu: (key: number, openAt: (row: HTMLElement) => void) => () => void;
}

/** Row component for the history viewer. */
function Row({
  index,
  entries,
  style,
  selectedIndex,
  today,
  onClick,
  rowId,
  isKeyboardActive,
  registerMenu,
  ...others
}: RowComponentProps<RowProps>) {
  const entry = entries[index];
  return (
    <ItemRow
      {...others}
      key={entry.id}
      entry={entry}
      index={index}
      selected={selectedIndex === index}
      today={today}
      id={rowId(index)}
      keyboardActive={isKeyboardActive(index)}
      onClick={onClick}
      registerMenu={registerMenu}
      style={style}
    />
  );
}

/**
 * History viewer component.
 */
export default function HistoryViewer() {
  const { t } = useTranslation();
  const history = useAppSelector((state) => state.reader.history);
  const historyIndex = useAppSelector((state) => state.reader.historyIndex);
  const recentlyReadBooks = useAppSelector((state) => state.history.recentlyReadBooks);
  const [searchText, setSearchText] = useState("");
  const [isClearAllDialogOpen, setIsClearAllDialogOpen] = useState(false);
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
  const searchInputRef = useRef<HTMLInputElement>(null);
  const panelPointer = usePointerFocusRelease();
  const { isKeyboardInPane, returnToReader } = useSidePaneFocus();
  const { register: registerMenu, open: openMenu } = useContextMenuRegistry<number>();
  const dispatch = useAppDispatch();

  const filteredEntries = useMemo(() => {
    return andSearch(recentlyReadBooks, searchText);
  }, [recentlyReadBooks, searchText]);

  const selectedIndex = useHistoryIndex(history[historyIndex], filteredEntries);

  // The search field while a search hides every entry, so that it can be changed.
  const focusEmptyTarget = () => {
    (searchText !== "" ? searchInputRef.current : panelRef.current)?.focus();
  };
  const rowKeys = useMemo(() => filteredEntries.map((e) => e.id), [filteredEntries]);
  const scrollToIndex = useCallback((index: number) => {
    try {
      listApiRef.current?.scrollToRow({ align: "smart", behavior: "instant", index });
    } catch (e) {
      error(`Failed to scroll to row ${index}: ${e}`);
    }
  }, []);
  const openFromList = useCallback(
    (entry: BookWithState) => {
      dispatch(
        openBook({ path: entry.filePath, origin: { kind: "history" }, fromHistoryList: true }),
      );
    },
    [dispatch],
  );
  const nav = useListKeyboardNavigation({
    rowKeys,
    currentKey: filteredEntries[selectedIndex]?.id ?? null,
    label: t("book-reader.history-viewer.title"),
    scrollToIndex,
    pageSize: () =>
      Math.max(1, Math.floor((listApiRef.current?.element?.clientHeight ?? 0) / ROW_HEIGHT)),
    onOpen: (_key, index) => {
      returnToReader();
      openFromList(filteredEntries[index]);
    },
    onOpenMenu: openMenu,
    onBecameEmpty: focusEmptyTarget,
    isKeyboardInUse: isKeyboardInPane,
  });
  const keyboardHasList = nav.hasFocus && isKeyboardInPane;

  useRegisterSidePanel(
    (request: PanelFocusRequest) => {
      if (!nav.focusList(request)) {
        focusEmptyTarget();
      }
    },
    filteredEntries.length === 0 || list?.element != null,
  );

  // The list keeps its order only while it is on screen; closing the panel hides it too.
  useEffect(() => {
    if (!isListShown) {
      return;
    }
    return () => {
      dispatch(historyListHidden());
    };
  }, [isListShown, dispatch]);

  // Scroll to make the selected item visible before the browser paints. A hidden list does not
  // scroll, and it may have been put in order meanwhile, so it scrolls when it is shown again.
  useLayoutEffect(() => {
    if (
      !isListShown ||
      selectedIndex === -1 ||
      filteredEntries.length === 0 ||
      !list?.element ||
      keyboardHasList
    ) {
      return;
    }
    try {
      list.scrollToRow({ align: "smart", behavior: "instant", index: selectedIndex });
    } catch (e) {
      error(
        `Failed to scroll to row ${selectedIndex} (List length: ${filteredEntries.length}): ${e}`,
      );
    }
  }, [isListShown, selectedIndex, filteredEntries.length, list, keyboardHasList]);

  const { setActiveKey, rowId, isKeyboardActive } = nav;
  const handleListItemClicked = useCallback(
    async (_e: React.MouseEvent<HTMLElement>, entry: BookWithState, _index: number) => {
      setActiveKey(entry.id);
      openFromList(entry);
    },
    [openFromList, setActiveKey],
  );

  const handleSearchTextChanged = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setSearchText(e.target.value);
  }, []);

  // With nothing to clear, Esc is left to the side pane's keys, which return to the reader.
  const handleSearchKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLElement>) => {
      if (isBareEscape(e) && searchText !== "" && !isComposing(e.nativeEvent)) {
        e.preventDefault();
        setSearchText("");
      }
    },
    [searchText],
  );

  const handleClearAllConfirmed = useCallback(() => {
    setIsClearAllDialogOpen(false);
    dispatch(clearAllHistory());
  }, [dispatch]);

  // The rows render again only when the day changes, not with each render of the panel.
  const today = new Date().setHours(0, 0, 0, 0);
  const rowProps: RowProps = useMemo(
    () => ({
      entries: filteredEntries,
      selectedIndex,
      today,
      onClick: handleListItemClicked,
      rowId,
      isKeyboardActive,
      registerMenu,
    }),
    [
      filteredEntries,
      selectedIndex,
      today,
      handleListItemClicked,
      rowId,
      isKeyboardActive,
      registerMenu,
    ],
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
      <SidePanelHeader
        title={t("book-reader.history-viewer.title")}
        actions={
          <Tooltip title={t("book-reader.history-viewer.clear-all")} describeChild>
            <span>
              <IconButton
                size="small"
                sx={{ padding: 0 }}
                disabled={recentlyReadBooks.length === 0}
                onClick={(e) => {
                  releaseMouseFocus(e);
                  setIsClearAllDialogOpen(true);
                }}
                aria-label={t("book-reader.history-viewer.clear-all")}
              >
                <DeleteSweep fontSize="small" />
              </IconButton>
            </span>
          </Tooltip>
        }
      />
      <OutlinedInput
        type="search"
        inputRef={searchInputRef}
        inputProps={{ "aria-label": t("book-reader.history-viewer.search-label") }}
        placeholder={t("book-reader.history-viewer.search-placeholder")}
        value={searchText}
        onChange={handleSearchTextChanged}
        onKeyDown={handleSearchKeyDown}
        size="small"
        fullWidth
        sx={{
          paddingLeft: "4px",
          "& .MuiOutlinedInput-input": {
            padding: "4px 8px 4px 4px",
          },
        }}
        startAdornment={
          <InputAdornment position="start" sx={{ marginRight: "0px" }}>
            <Search />
          </InputAdornment>
        }
      />
      <Box ref={boxRef} sx={{ flexGrow: 1, overflow: "auto" }}>
        {filteredEntries.length === 0 ? (
          <Box sx={{ display: "flex", justifyContent: "center", alignItems: "center" }}>
            <Typography sx={{ overflowWrap: "anywhere" }}>
              {searchText.length > 0
                ? t("book-reader.history-viewer.no-search-results", { searchText })
                : t("book-reader.history-viewer.no-history")}
            </Typography>
          </Box>
        ) : (
          // The List reads its height and offset once, when it mounts.
          listHeight > 0 && (
            <List
              rowComponent={Row}
              rowProps={rowProps}
              rowCount={filteredEntries.length}
              rowHeight={ROW_HEIGHT}
              overscanCount={5}
              defaultHeight={listHeight}
              defaultScrollOffset={initialScrollTop({
                targetIndex: selectedIndex,
                rowHeight: ROW_HEIGHT,
                rowCount: filteredEntries.length,
                viewportHeight: listHeight,
              })}
              listRef={handleListRef}
              {...nav.listProps}
              onRowsRendered={nav.onRowsRendered}
            />
          )
        )}
      </Box>
      <ConfirmDialog
        open={isClearAllDialogOpen}
        title={t("book-reader.history-viewer.clear-all-dialog.title")}
        description={t("book-reader.history-viewer.clear-all-dialog.description")}
        confirmLabel={t("book-reader.history-viewer.clear-all-dialog.confirm")}
        onConfirm={handleClearAllConfirmed}
        onCancel={() => setIsClearAllDialogOpen(false)}
      />
    </Stack>
  );
}
