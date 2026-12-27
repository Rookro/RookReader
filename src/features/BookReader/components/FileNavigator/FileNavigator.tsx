import MenuBookOutlined from "@mui/icons-material/MenuBookOutlined";
import { Box, Button, CircularProgress, Stack, Typography } from "@mui/material";
import { createSelector } from "@reduxjs/toolkit";
import { basename, dirname } from "@tauri-apps/api/path";
import { error } from "@tauri-apps/plugin-log";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  List,
  type ListImperativeAPI,
  type RowComponentProps,
  useListCallbackRef,
} from "react-window";
import { useContextMenuRegistry } from "../../../../components/ui/ContextMenu/useContextMenuRegistry";
import type { DirEntry } from "../../../../domain/entities";
import { useAfterCommit } from "../../../../hooks/useAfterCommit";
import { useElementSize } from "../../../../hooks/useElementSize";
import { useListKeyboardNavigation } from "../../../../hooks/useListKeyboardNavigation";
import { usePointerFocusRelease } from "../../../../hooks/usePointerFocusRelease";
import { useViewShown } from "../../../../hooks/useViewShown";
import {
  type RootState,
  useAppDispatch,
  useAppSelector,
  useAppStore,
} from "../../../../store/store";
import { fileName, isDirectlyInFolder } from "../../../../utils/PathUtils";
import { releaseMouseFocus } from "../../../../utils/releaseMouseFocus";
import { initialScrollTop } from "../../../../utils/ScrollUtils";
import SidePanelHeader from "../../../SidePane/components/SidePanelHeader";
import {
  type PanelFocusRequest,
  useRegisterSidePanel,
  useSidePaneFocus,
} from "../../../SidePane/SidePaneFocusContext";
import { isDirectoryReadyOrPending, loadDirectory } from "../../fileNavigatorSlice";
import { openBook } from "../../slice";
import { andSearch, sortBy } from "../../utils/FileNavigatorUtils";
import { ItemRow } from "./ItemRow";
import NavBar from "./NavBar";
import { useEntryActions } from "./useEntryActions";
import { useFileNavigatorCommands } from "./useFileNavigatorCommands";

const selectSortedEntries = createSelector(
  [
    (state: RootState) => state.fileNavigator.entries,
    (state: RootState) => state.settings.fileNavigator.sortOrder,
  ],
  (entries, sortOrder) => entries.slice().sort((a, b) => sortBy(a, b, sortOrder)),
);

/** The row a keyboard move into or out of a folder asks that folder's list to start at. */
interface FolderTarget {
  /** The folder moved to. */
  dirPath: string;
  /** The name of the row to start at, or `null` for the first row. */
  rowKey: string | null;
}

/** A second click this soon after one that acted, and this near to it, belongs to a double click. */
const DOUBLE_CLICK_MS = 500;
const DOUBLE_CLICK_PX = 5;

/** Props for the row component. */
interface RowProps {
  entries: DirEntry[];
  selectedIndex: number;
  onClick: (e: React.MouseEvent<HTMLElement>, entry: DirEntry) => void;
  onBrowse: (e: React.MouseEvent<HTMLElement>, entry: DirEntry) => void;
  onEnter: (entry: DirEntry) => void;
  onOpenAsBook: (entry: DirEntry) => void;
  registerMenu: (key: string, openAt: (row: HTMLElement) => void) => () => void;
  busyName: string | null;
  rowId: (index: number) => string;
  isKeyboardActive: (index: number) => boolean;
}

/** Component to display a single row in the file navigator list. */
function Row({
  index,
  entries,
  style,
  selectedIndex,
  onClick,
  onBrowse,
  onEnter,
  onOpenAsBook,
  registerMenu,
  busyName,
  rowId,
  isKeyboardActive,
  ...others
}: RowComponentProps<RowProps>) {
  const entry = entries[index];
  return (
    <ItemRow
      {...others}
      key={entry.name}
      entry={entry}
      index={index}
      selected={selectedIndex === index}
      id={rowId(index)}
      keyboardActive={isKeyboardActive(index)}
      onClick={onClick}
      onBrowse={onBrowse}
      onEnter={onEnter}
      onOpenAsBook={onOpenAsBook}
      registerMenu={registerMenu}
      isBusy={busyName === entry.name}
      style={style}
    />
  );
}

/**
 * File navigator component.
 */
export default function FileListViewer() {
  const { t } = useTranslation();
  const sortOrder = useAppSelector((state) => state.settings.fileNavigator.sortOrder);
  const history = useAppSelector((state) => state.fileNavigator.history);
  const historyIndex = useAppSelector((state) => state.fileNavigator.historyIndex);
  const searchText = useAppSelector((state) => state.fileNavigator.searchText);
  const isLoading = useAppSelector((state) => state.fileNavigator.isLoading);
  const hasPages = useAppSelector((state) => state.fileNavigator.hasPages);
  const currentBookPath = useAppSelector(
    (state) => state.reader.history[state.reader.historyIndex],
  );
  const sortedEntries = useAppSelector(selectSortedEntries);
  const dispatch = useAppDispatch();
  const store = useAppStore();

  const dirPath = history[historyIndex];
  // The open book's name while its folder is shown; its row follows it when a re-read moves it.
  const selectedName = useMemo(
    () =>
      currentBookPath && dirPath && isDirectlyInFolder(currentBookPath, dirPath)
        ? fileName(currentBookPath)
        : null,
    [currentBookPath, dirPath],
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
  const openFolderRef = useRef<HTMLButtonElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  // The reader is hidden behind the bookshelf: measure afresh when it is shown again.
  const isReaderShown = useViewShown();
  const { height: listHeight } = useElementSize(boxRef, 100, isReaderShown, "height");
  const searchInputRef = useRef<HTMLInputElement>(null);
  const pathInputRef = useRef<HTMLInputElement>(null);
  const panelPointer = usePointerFocusRelease();
  const { isKeyboardInPane, isKeyboardInPaneNow, returnToReader, requestPanelFocus } =
    useSidePaneFocus();
  // What the list last scrolled for, or found the open book missing for; see the scroll effect.
  const scrolledFor = useRef<string | null>(null);
  // Set with the focus request of a keyboard folder move, whose row runs after the list paints.
  const [folderTarget, setFolderTarget] = useState<FolderTarget | null>(null);
  const lastClick = useRef<{ time: number; x: number; y: number } | null>(null);

  const filteredSortedEntries = useMemo(() => {
    return andSearch(sortedEntries, searchText);
  }, [sortedEntries, searchText]);

  const selectedIndex = useMemo(
    () =>
      selectedName === null
        ? -1
        : filteredSortedEntries.findIndex((entry) => entry.name === selectedName),
    [filteredSortedEntries, selectedName],
  );

  // A request that came when the folder had started loading but this panel had not re-rendered,
  // and so still counted as ready; made again once it has, so that it waits for the listing.
  const focusAfterLoad = useRef<PanelFocusRequest | null>(null);
  useEffect(() => {
    if (isLoading && focusAfterLoad.current !== null) {
      requestPanelFocus(focusAfterLoad.current);
      focusAfterLoad.current = null;
    }
  }, [isLoading, requestPanelFocus]);

  const isTyping = useCallback(() => {
    const focused = document.activeElement;
    return focused instanceof HTMLInputElement && panelRef.current?.contains(focused) === true;
  }, []);
  const handleEntered = useCallback(
    (path: string) => {
      if (isKeyboardInPaneNow()) {
        setFolderTarget({ dirPath: path, rowKey: null });
        requestPanelFocus("first");
      }
    },
    [isKeyboardInPaneNow, requestPanelFocus],
  );
  const { activateEntry, openAsBook, enterEntry, cancel, busyName } = useEntryActions({
    dirPath,
    isTyping,
    onEntered: handleEntered,
  });

  const leaveFolder = useCallback(
    async (beforeLeave?: () => void) => {
      cancel();
      const current = history[historyIndex];
      let parent: string;
      let left: string;
      try {
        parent = await dirname(current);
        left = await basename(current);
      } catch {
        // At the root, or a path that names no folder.
        return;
      }
      if (!parent || parent === current) {
        return;
      }
      const latest = store.getState().fileNavigator;
      if (latest.history[latest.historyIndex] !== current) {
        return;
      }
      beforeLeave?.();
      dispatch(loadDirectory({ dirPath: parent }));
      if (isKeyboardInPaneNow()) {
        setFolderTarget({ dirPath: parent, rowKey: left });
        requestPanelFocus({ rowKey: left });
      }
    },
    [cancel, dispatch, history, historyIndex, isKeyboardInPaneNow, requestPanelFocus, store],
  );

  // The search field while a search hides every entry, so that it can be changed; else what
  // there is to do in a folder of images.
  const focusEmptyTarget = () => {
    const target =
      searchText !== "" ? searchInputRef.current : (openFolderRef.current ?? panelRef.current);
    target?.focus();
  };
  const rowKeys = useMemo(() => filteredSortedEntries.map((e) => e.name), [filteredSortedEntries]);
  const scrollToIndex = useCallback((index: number) => {
    try {
      listApiRef.current?.scrollToRow({ align: "smart", behavior: "instant", index });
    } catch (e) {
      error(`Failed to scroll to row ${index}: ${e}`);
    }
  }, []);
  const { register: registerMenu, open: openMenu } = useContextMenuRegistry<string>();
  const nav = useListKeyboardNavigation({
    rowKeys,
    currentKey: selectedIndex === -1 ? null : selectedName,
    label: t("book-reader.file-navigator.title"),
    scrollToIndex,
    pageSize: () => Math.max(1, Math.floor((listApiRef.current?.element?.clientHeight ?? 0) / 36)),
    onOpen: (_key, index) => {
      const entry = filteredSortedEntries[index];
      // A folder may be entered instead, which keeps the keys in the list.
      if (!entry.isDirectory) {
        returnToReader();
      }
      activateEntry(entry);
    },
    onEnterRow: (_key, index) => enterEntry(filteredSortedEntries[index]),
    onLeave: leaveFolder,
    onOpenMenu: openMenu,
    onBecameEmpty: focusEmptyTarget,
    isKeyboardInUse: isKeyboardInPane,
  });
  const keyboardHasList = nav.hasFocus && isKeyboardInPane;

  const { goHome, goBack, goForward, refresh } = useFileNavigatorCommands();
  const afterCommit = useAfterCommit();

  // A half-typed path would be submitted as the path box loses focus.
  const revertPath = () => {
    const input = pathInputRef.current;
    if (input && document.activeElement === input) {
      input.value = history[historyIndex] ?? "";
    }
  };
  const commands = {
    fileNavigatorParentFolder: () => {
      leaveFolder(revertPath);
    },
    fileNavigatorHome: async () => {
      revertPath();
      if (!(await goHome()) || !isKeyboardInPaneNow()) {
        return;
      }
      if (store.getState().fileNavigator.isLoading) {
        requestPanelFocus("first");
      } else {
        // Already home: nothing loads, and the list mounts once the cleared search commits.
        afterCommit(() => requestPanelFocus("first"));
      }
    },
    fileNavigatorBack: () => {
      if (goBack()) {
        revertPath();
        requestPanelFocus("first");
      }
    },
    fileNavigatorForward: () => {
      if (goForward()) {
        revertPath();
        requestPanelFocus("first");
      }
    },
    fileNavigatorRefresh: () => {
      revertPath();
      refresh();
      requestPanelFocus("current");
    },
    fileNavigatorFocusPath: () => {
      pathInputRef.current?.focus();
      pathInputRef.current?.select();
    },
  };

  // Lists the folder the history points at when nothing has listed it yet. Moves list their
  // folder themselves, and returning from another tab already has its listing in the store;
  // read without subscribing, so that listing settling does not run this again.
  useEffect(() => {
    const currentPath = history[historyIndex];
    if (!currentPath || isDirectoryReadyOrPending(store.getState().fileNavigator, currentPath)) {
      return;
    }
    refresh();
  }, [refresh, store, history, historyIndex]);

  const isPanelReady = !isLoading && (filteredSortedEntries.length === 0 || list?.element != null);
  // A request made while the folder loads waits for its listing. Registered after the effect
  // above, so that a request pending at mount sees the reload that effect starts.
  useRegisterSidePanel(
    (request: PanelFocusRequest) => {
      if (store.getState().fileNavigator.isLoading) {
        focusAfterLoad.current = request;
        return;
      }
      if (!nav.focusList(request)) {
        focusEmptyTarget();
      }
    },
    isPanelReady,
    commands,
  );

  const activeTarget = folderTarget?.dirPath === dirPath ? folderTarget : null;
  // A missing row falls back to the first, as the focus request does.
  const targetIndex = activeTarget
    ? Math.max(
        0,
        filteredSortedEntries.findIndex((entry) => entry.name === activeTarget.rowKey),
      )
    : selectedIndex;
  // Scroll to make the selected item (or a keyboard folder move's row) visible when the list is
  // shown, the open book changes, or the search or sort moves it, before the browser paints. A
  // background re-read of the folder moves rows too, but leaves the reader's scroll position alone.
  useLayoutEffect(() => {
    // `listApiRef` is cleared as the list unmounts, while `list` keeps the detached one until
    // the next render.
    if (!list?.element || listApiRef.current !== list) {
      // The list was taken down (loading, nothing to show): scroll again once it is back.
      scrolledFor.current = null;
      return;
    }
    const scrollFor = JSON.stringify([dirPath, selectedName, searchText, sortOrder]);
    if (targetIndex === -1 || filteredSortedEntries.length === 0) {
      // Recorded so that a search that hides the open book and is then cleared scrolls back.
      scrolledFor.current = scrollFor;
      return;
    }
    if (scrolledFor.current === scrollFor) {
      return;
    }
    if (keyboardHasList) {
      // The list started at the move's row: leaving the list later must not jump to the book.
      if (activeTarget) {
        scrolledFor.current = scrollFor;
      }
      return;
    }

    scrolledFor.current = scrollFor;
    try {
      list.scrollToRow({ align: "smart", behavior: "instant", index: targetIndex });
    } catch (e) {
      error(`Failed to scroll to row ${targetIndex}: ${e}`);
    }
  }, [
    list,
    targetIndex,
    activeTarget,
    filteredSortedEntries.length,
    dirPath,
    selectedName,
    searchText,
    sortOrder,
    keyboardHasList,
  ]);

  // A target serves one listing of its folder; after the scroll above has used it.
  useLayoutEffect(() => {
    if (folderTarget && (folderTarget.dirPath !== dirPath || !isKeyboardInPane || isPanelReady)) {
      setFolderTarget(null);
    }
  }, [folderTarget, dirPath, isKeyboardInPane, isPanelReady]);

  const { setActiveKey, rowId, isKeyboardActive } = nav;
  // A row acts on the first click, so the second one of a habitual double click would hit what the
  // folder just entered shows there: a row, or the line above the list. Compared by time and place: what `detail` counts once the list was
  // replaced is up to the web view. It is 0 for a click by assistive technology.
  const isSecondHalf = useCallback((e: React.MouseEvent) => {
    if (e.detail === 0) {
      return false;
    }
    const click = { time: performance.now(), x: e.clientX, y: e.clientY };
    const last = lastClick.current;
    if (
      last &&
      click.time - last.time < DOUBLE_CLICK_MS &&
      Math.abs(click.x - last.x) <= DOUBLE_CLICK_PX &&
      Math.abs(click.y - last.y) <= DOUBLE_CLICK_PX
    ) {
      return true;
    }
    lastClick.current = click;
    return false;
  }, []);
  const handleRowClick = useCallback(
    (e: React.MouseEvent<HTMLElement>, entry: DirEntry) => {
      if (isSecondHalf(e)) {
        return;
      }
      setActiveKey(entry.name);
      activateEntry(entry);
    },
    [activateEntry, isSecondHalf, setActiveKey],
  );
  const handleBrowse = useCallback(
    (e: React.MouseEvent<HTMLElement>, entry: DirEntry) => {
      if (!isSecondHalf(e)) {
        enterEntry(entry);
      }
    },
    [enterEntry, isSecondHalf],
  );
  // The menu's entries: a menu opened by key keeps the keyboard in the pane, a press ends that.
  const handleOpenAsBook = useCallback(
    (entry: DirEntry) => {
      setActiveKey(entry.name);
      if (isKeyboardInPaneNow()) {
        returnToReader();
      }
      openAsBook(entry);
    },
    [isKeyboardInPaneNow, openAsBook, returnToReader, setActiveKey],
  );

  const rowData: RowProps = useMemo(
    () => ({
      entries: filteredSortedEntries,
      selectedIndex,
      onClick: handleRowClick,
      onBrowse: handleBrowse,
      onEnter: enterEntry,
      onOpenAsBook: handleOpenAsBook,
      registerMenu,
      busyName,
      rowId,
      isKeyboardActive,
    }),
    [
      filteredSortedEntries,
      selectedIndex,
      handleRowClick,
      handleBrowse,
      enterEntry,
      handleOpenAsBook,
      registerMenu,
      busyName,
      rowId,
      isKeyboardActive,
    ],
  );

  const handleOpenFolderClicked = (e: React.MouseEvent<HTMLElement>) => {
    releaseMouseFocus(e);
    if (isSecondHalf(e)) {
      return;
    }
    cancel();
    if (e.detail === 0) {
      returnToReader();
    }
    dispatch(openBook({ path: dirPath, origin: { kind: "fileNavigator" } }));
  };

  // The panel and the line above the list have focus as the target of an empty folder, which ←
  // leaves.
  const handlePanelKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (
      e.key === "ArrowLeft" &&
      (e.target === e.currentTarget || e.target === openFolderRef.current) &&
      !e.ctrlKey &&
      !e.altKey &&
      !e.metaKey
    ) {
      e.preventDefault();
      leaveFolder();
    }
  };

  return (
    <Stack
      ref={panelRef}
      tabIndex={-1}
      onPointerDown={panelPointer.onPointerDown}
      onFocus={panelPointer.onFocus}
      onKeyDown={handlePanelKeyDown}
      sx={{
        width: "100%",
        height: "100%",
      }}
    >
      <SidePanelHeader title={t("book-reader.file-navigator.title")} />
      <NavBar searchInputRef={searchInputRef} pathInputRef={pathInputRef} />
      {hasPages && !isLoading && (
        // Outside the box, whose whole height the list takes.
        <Button
          ref={openFolderRef}
          startIcon={<MenuBookOutlined fontSize="small" />}
          onClick={handleOpenFolderClicked}
          // The ripple is a circle, which a line this wide cuts off.
          focusRipple={false}
          sx={{
            flexShrink: 0,
            minHeight: 36,
            justifyContent: "flex-start",
            padding: "2px 8px",
            borderRadius: 0,
            borderBottom: 1,
            borderColor: "divider",
            textAlign: "left",
            textTransform: "none",
            lineHeight: 1.3,
            "& .MuiButton-startIcon": { marginLeft: 0 },
            "&.Mui-focusVisible": { bgcolor: "action.focus" },
          }}
        >
          {t("book-reader.file-navigator.open-this-folder")}
        </Button>
      )}
      <Box ref={boxRef} sx={{ flexGrow: 1, overflow: "auto" }}>
        {isLoading ? (
          <Box
            sx={{ height: "100%", display: "flex", justifyContent: "center", alignItems: "center" }}
          >
            <CircularProgress />
          </Box>
        ) : filteredSortedEntries.length === 0 ? (
          <Box sx={{ display: "flex", justifyContent: "center", alignItems: "center" }}>
            <Typography sx={{ overflowWrap: "anywhere" }}>
              {searchText.length > 0
                ? t("book-reader.file-navigator.no-search-results", { searchText })
                : t("book-reader.file-navigator.no-files")}
            </Typography>
          </Box>
        ) : (
          // The List reads its height and offset once, when it mounts.
          listHeight > 0 && (
            <List
              rowComponent={Row}
              rowProps={rowData}
              rowCount={filteredSortedEntries.length}
              rowHeight={36}
              overscanCount={5}
              defaultHeight={listHeight}
              defaultScrollOffset={initialScrollTop({
                targetIndex,
                rowHeight: 36,
                rowCount: filteredSortedEntries.length,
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
