import { join } from "@tauri-apps/api/path";
import { useCallback, useEffect, useRef, useState } from "react";
import { getEntriesInDir } from "../../../../bindings/binaryApi";
import type { DirEntry, DirListing } from "../../../../domain/entities";
import { useTooltipShown } from "../../../../hooks/useViewShown";
import { errorReported } from "../../../../store/errorNotificationSlice";
import { useAppDispatch, useAppStore } from "../../../../store/store";
import { handleThunkError } from "../../../../store/thunkErrorHandler";
import { isNavigableArchiveName } from "../../../../utils/ArchivePathUtils";
import { decodeDirListing } from "../../../../utils/DirEntryUtils";
import { useSidePaneFocus } from "../../../SidePane/SidePaneFocusContext";
import { loadDirectory, setSearchText } from "../../fileNavigatorSlice";
import { openBook } from "../../slice";

/** Options for {@link useEntryActions}. */
export interface EntryActionsOptions {
  /** The folder the panel shows. */
  dirPath: string;
  /** Whether a text field of the panel has the focus. */
  isTyping: () => boolean;
  /** Called once a folder or an archive is being entered, to move the keyboard along. */
  onEntered: (path: string) => void;
}

/** What {@link useEntryActions} returns. */
export interface EntryActions {
  /**
   * What a click and `Enter` do: opens a book, enters a folder that holds folders or books, and
   * opens a folder that holds only images as a book.
   */
  activateEntry: (entry: DirEntry) => void;
  /** Opens an entry as a book, also one that holds none, which shows the error. */
  openAsBook: (entry: DirEntry) => void;
  /** Enters a folder or an archive; nothing for any other book. */
  enterEntry: (entry: DirEntry) => void;
  /** Drops a folder still being looked into, so that its answer does nothing. */
  cancel: () => void;
  /** The name of the folder being looked into, or null. */
  busyName: string | null;
}

/**
 * Opens and enters the entries of the folder the File Navigator shows.
 *
 * A folder is looked into before anything changes, so the open book stays open when there is only
 * something to browse. Its answer counts only while nothing else happened: no other action, no
 * other folder, no other opening, a panel that stayed on screen, and no typing in it.
 *
 * @param options - The folder shown and how the panel answers.
 * @returns The actions and the folder being looked into.
 */
export function useEntryActions({
  dirPath,
  isTyping,
  onEntered,
}: EntryActionsOptions): EntryActions {
  const dispatch = useAppDispatch();
  const store = useAppStore();
  const { isKeyboardInPaneNow, returnToReader } = useSidePaneFocus();
  const isShown = useTooltipShown();
  const [busyName, setBusyName] = useState<string | null>(null);
  const latestAction = useRef(0);

  const cancel = useCallback(() => {
    latestAction.current++;
    setBusyName(null);
  }, []);

  /** Starts an action; the function it returns tells whether it is still the latest one. */
  const begin = useCallback(() => {
    cancel();
    const action = latestAction.current;
    return () => latestAction.current === action;
  }, [cancel]);

  // Drops an action as the panel shows another folder, is hidden or shown again, and unmounts.
  // biome-ignore lint/correctness/useExhaustiveDependencies: cleans up on each change of them.
  useEffect(() => cancel, [cancel, dirPath, isShown]);

  const enter = useCallback(
    (path: string, listing?: DirListing) => {
      dispatch(setSearchText(""));
      dispatch(loadDirectory(listing ? { dirPath: path, listing } : { dirPath: path }));
      onEntered(path);
    },
    [dispatch, onEntered],
  );

  const enterEntry = useCallback(
    async (entry: DirEntry) => {
      if (!entry.isDirectory && !isNavigableArchiveName(entry.name)) {
        return;
      }
      const isLatest = begin();
      const path = await join(dirPath, entry.name);
      if (isLatest()) {
        enter(path);
      }
    },
    [begin, dirPath, enter],
  );

  const lookInto = useCallback(
    async (entry: DirEntry) => {
      const isLatest = begin();
      const opening = () => {
        const { history, historyIndex, loadRequestId } = store.getState().reader;
        return `${loadRequestId} ${history[historyIndex]}`;
      };
      const openingBefore = opening();
      // Assistive technology clicks a row while the focus stays in a text field.
      const wasTyping = isTyping();
      const isWanted = () =>
        isLatest() && opening() === openingBefore && (wasTyping || !isTyping());
      setBusyName(entry.name);
      try {
        const path = await join(dirPath, entry.name);
        if (!isWanted()) {
          return;
        }
        const listing = decodeDirListing(await getEntriesInDir(path));
        if (!isWanted()) {
          return;
        }
        if (listing.entries.length > 0 || !listing.hasPages) {
          enter(path, listing);
          return;
        }
        if (isKeyboardInPaneNow()) {
          returnToReader();
        }
        dispatch(openBook({ path, origin: { kind: "fileNavigator" } }));
      } catch (e) {
        handleThunkError(e, `Failed to look into the folder(${entry.name}).`, ({ code }) => {
          if (isWanted()) {
            dispatch(errorReported({ context: "explorer", code }));
          }
        });
      } finally {
        if (isLatest()) {
          setBusyName(null);
        }
      }
    },
    [begin, dirPath, dispatch, enter, isKeyboardInPaneNow, isTyping, returnToReader, store],
  );

  const open = useCallback(
    async (entry: DirEntry, options?: { entersWhenEmpty: true }) => {
      const isLatest = begin();
      const path = await join(dirPath, entry.name);
      if (isLatest()) {
        // Not before: in full screen this hides the panel, which drops the running action.
        if (isKeyboardInPaneNow()) {
          returnToReader();
        }
        dispatch(openBook({ path, origin: { kind: "fileNavigator" }, ...options }));
      }
    },
    [begin, dirPath, dispatch, isKeyboardInPaneNow, returnToReader],
  );
  const openAsBook = useCallback((entry: DirEntry) => open(entry), [open]);

  const activateEntry = useCallback(
    (entry: DirEntry) => {
      if (entry.isDirectory) {
        lookInto(entry);
      } else {
        open(entry, isNavigableArchiveName(entry.name) ? { entersWhenEmpty: true } : undefined);
      }
    },
    [lookInto, open],
  );

  return { activateEntry, openAsBook, enterEntry, cancel, busyName };
}
