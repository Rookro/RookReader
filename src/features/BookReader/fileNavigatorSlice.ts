import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { error } from "@tauri-apps/plugin-log";
import { getEntriesInDir as getEntriesInDirFromBackend } from "../../bindings/binaryApi";
import type { DirEntry, DirListing } from "../../domain/entities";
import { createAppAsyncThunk } from "../../store/createCommandThunk";
import { handleThunkError } from "../../store/thunkErrorHandler";
import { ErrorCode } from "../../types/Error";
import { decodeDirListing } from "../../utils/DirEntryUtils";
import { goBackHistory, goForwardHistory, pushHistory } from "./utils/navigationHistory";

/**
 * Returns whether the File Navigator already holds `dirPath`'s listing (with no other load
 * in flight) or is currently loading `dirPath`.
 *
 * Shared by {@link loadDirectory}'s `condition` and the File Navigator panel's mount effect
 * so both agree on when a folder read can be skipped.
 *
 * @param state - The current File Navigator state fields governing readiness.
 * @param dirPath - The folder path to check.
 * @returns `true` when `dirPath` is already loaded (and idle) or already pending.
 */
export const isDirectoryReadyOrPending = (
  state: Pick<FileNavigatorState, "pendingPath" | "loadedPath" | "isLoading">,
  dirPath: string,
): boolean =>
  state.pendingPath === dirPath ||
  (state.pendingPath === null && !state.isLoading && state.loadedPath === dirPath);

/**
 * Moves the File Navigator to a directory and lists its entries, or reads the folder on
 * screen again in the background.
 *
 * @param args - The arguments for loading the directory.
 * @param args.dirPath - The absolute path of the directory to load.
 * @param args.forceUpdate - If true, forces a fetch even if the path is already loaded or pending.
 * @param args.background - If true, reads the folder on screen again and keeps its list
 * shown meanwhile, instead of the loading indicator. Nothing is dispatched when `dirPath`
 * is not the folder on screen.
 * @param args.listing - What the directory holds, when it was read already; it is not read again.
 * @returns A thunk that resolves to the directory path and its listing. When the folder is
 * already shown and loaded (with no other load in flight) or already pending, and neither
 * `forceUpdate` nor `background` is set, nothing is dispatched.
 */
export const loadDirectory = createAppAsyncThunk(
  "fileNavigator/loadDirectory",
  async (
    args: {
      dirPath: string;
      forceUpdate?: boolean;
      background?: boolean;
      listing?: DirListing;
    },
    { dispatch, getState, rejectWithValue, requestId },
  ) => {
    const { dirPath } = args;
    const isSuperseded = () => getState().fileNavigator.requestId !== requestId;
    if (!dirPath || dirPath.length === 0) {
      const errorMessage = "Failed to load the directory. Error: The path is empty.";
      error(errorMessage);
      return rejectWithValue({
        code: ErrorCode.path,
        message: errorMessage,
        ...(isSuperseded() && { superseded: true as const }),
      });
    }

    if (!args.background) {
      dispatch(setIsDirEntriesLoading(true));
      dispatch(directoryPathOpened(dirPath));
    }
    if (args.listing) {
      // Lets the loading state be rendered, as for a real read: the panel builds a new list,
      // scrolled and focused for this folder, only after its old one was taken down.
      await new Promise((resolve) => setTimeout(resolve));
      return { path: dirPath, ...args.listing };
    }
    try {
      const listing = decodeDirListing(await getEntriesInDirFromBackend(dirPath));
      return { path: dirPath, ...listing };
    } catch (e) {
      return handleThunkError(
        e,
        `Failed to load the directory(${dirPath}).`,
        rejectWithValue,
        isSuperseded(),
      );
    }
  },
  {
    // Already showing this folder with its listing loaded (or in flight): dispatch nothing,
    // so no request supersedes one in flight. If the folder previously failed to load
    // (`loadedPath` does not match) or another folder is still pending, allow the retry.
    // A background read is the exception: its newer listing supersedes one in flight.
    condition: ({ dirPath, forceUpdate, background }, { getState }) => {
      const { fileNavigator } = getState();
      const isShown = fileNavigator.history[fileNavigator.historyIndex] === dirPath;
      if (background) {
        return isShown;
      }
      return (
        Boolean(forceUpdate) ||
        !dirPath ||
        !(isShown && isDirectoryReadyOrPending(fileNavigator, dirPath))
      );
    },
  },
);

const initialState = {
  history: [] as string[],
  historyIndex: -1,
  entries: [] as DirEntry[],
  /** Whether images lie directly in the folder `entries` lists. */
  hasPages: false,
  searchText: "",
  isLoading: false,
  /** The latest listing request; only its answer may change the File Navigator. */
  requestId: null as string | null,
  /** The folder that request lists, until it settles. */
  pendingPath: null as string | null,
  /** The folder `entries` holds, or null when no listing is loaded. */
  loadedPath: null as string | null,
};

/** The File Navigator's state: the folder history and the listing of the current folder. */
export type FileNavigatorState = typeof initialState;

export const fileNavigatorSlice = createSlice({
  name: "fileNavigator",
  initialState,
  reducers: {
    /**
     * Moves the File Navigator to a directory and adds it to the history.
     *
     * @param state - The current Redux state slice.
     * @param action - Payload containing the directory path.
     */
    directoryPathOpened: (state, action: PayloadAction<string>) => {
      if (!pushHistory(state, action.payload)) {
        return;
      }
      state.searchText = "";
      state.isLoading = true;
    },
    /**
     * Sets the search text within the File Navigator.
     *
     * @param state - The current Redux state slice.
     * @param action - Payload containing the search text.
     */
    setSearchText: (state, action: PayloadAction<string>) => {
      state.searchText = action.payload;
    },
    /**
     * Navigates backwards in the File Navigator history and, on a move, clears the search.
     *
     * @param state - The current Redux state slice.
     */
    goBackNavigatorHistory: (state) => {
      if (goBackHistory(state)) {
        state.searchText = "";
      }
    },
    /**
     * Navigates forwards in the File Navigator history and, on a move, clears the search.
     *
     * @param state - The current Redux state slice.
     */
    goForwardNavigatorHistory: (state) => {
      if (goForwardHistory(state)) {
        state.searchText = "";
      }
    },
    /**
     * Sets the loading state for directory entries.
     *
     * @param state - The current Redux state slice.
     * @param action - Payload containing the loading state.
     */
    setIsDirEntriesLoading: (state, action: PayloadAction<boolean>) => {
      state.isLoading = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(loadDirectory.pending, (state, action) => {
        state.requestId = action.meta.requestId;
        state.pendingPath = action.meta.arg.dirPath;
      })
      .addCase(loadDirectory.fulfilled, (state, action) => {
        // A listing superseded by a newer request, possibly of the same folder.
        if (action.meta.requestId !== state.requestId) {
          return;
        }
        state.pendingPath = null;
        // Update the entries only if the current path matches the payload,
        // as the user might have navigated away before the load finished.
        if (state.history[state.historyIndex] === action.payload.path) {
          state.entries = action.payload.entries;
          state.hasPages = action.payload.hasPages;
          state.loadedPath = action.payload.path;
        }
        state.isLoading = false;
      })
      .addCase(loadDirectory.rejected, (state, action) => {
        if (action.meta.requestId !== state.requestId) {
          return;
        }
        state.pendingPath = null;
        if (state.history[state.historyIndex] === action.meta.arg.dirPath) {
          state.entries = [];
          state.hasPages = false;
          state.loadedPath = null;
        }
        state.isLoading = false;
      });
  },
});

export const {
  directoryPathOpened,
  setSearchText,
  goBackNavigatorHistory,
  goForwardNavigatorHistory,
  setIsDirEntriesLoading,
} = fileNavigatorSlice.actions;
export default fileNavigatorSlice.reducer;
