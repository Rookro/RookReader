import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { debug, error, info } from "@tauri-apps/plugin-log";
import { api } from "../../bindings/api";
import type { BookWithState } from "../../domain/entities";
import { booksDeleted, booksSeriesUpdated } from "../../store/actions";
import { createAppAsyncThunk } from "../../store/createCommandThunk";
import { errorReported } from "../../store/errorNotificationSlice";
import { handleThunkError } from "../../store/thunkErrorHandler";
import type { Direction } from "../../types/AppSettings";
import { CommandError, createCommandError, ErrorCode } from "../../types/Error";
import { parentFolder } from "../../utils/PathUtils";
import { removeSeries } from "../Bookshelf/seriesSlice";
import { isShelfBook } from "./adjacentBook/shelfBook";
import { loadDirectory } from "./fileNavigatorSlice";
import type { ActionNoticeKind } from "./types/ActionNotice";
import type { OpenOrigin } from "./types/OpenOrigin";
import { initialPageIndex } from "./utils/initialPageIndex";
import { goBackHistory, goForwardHistory, pushHistory } from "./utils/navigationHistory";

/**
 * Loads a container file or directory as the open book: retrieves its contents and updates
 * the reading history.
 *
 * @param path - The absolute file path to the container or directory.
 * @returns A thunk that resolves to an object containing entries, directory status, novel status, and book state.
 */
export const loadBook = createAppAsyncThunk(
  "reader/loadBook",
  async (path: string, { dispatch, rejectWithValue, getState, extra, requestId }) => {
    // The reducers ignore an answer for a book that is no longer the current one, or for
    // an earlier open of the same path superseded by a round-trip back to it.
    const isSuperseded = () => {
      const { history, historyIndex, loadRequestId } = getState().reader;
      return (
        history[historyIndex] !== path || (loadRequestId !== null && loadRequestId !== requestId)
      );
    };
    if (!path || path.length === 0) {
      const errorMessage = "Failed to load the book. Error: The path is empty.";
      error(errorMessage);
      return rejectWithValue({
        code: ErrorCode.path,
        message: errorMessage,
        ...(isSuperseded() && { superseded: true as const }),
      });
    }
    info(`Loading the book: ${path}`);
    try {
      // The book reopens at whatever position was just recorded for it.
      await extra.readingState.flush();
      const [opened, dirPath] = await Promise.all([api.openBook(path), parentFolder(path)]);
      extra.readingState.syncHistoryEpoch(opened.historyEpoch);

      const isEpubNovel = opened.isNovel;

      if (!isEpubNovel) {
        debug(`Loaded ${opened.entries.length} entries. (Directory: ${opened.isDirectory})`);
      } else {
        debug(`Loaded an EPUB novel.`);
      }

      if (dirPath !== null && !isSuperseded()) {
        dispatch(loadDirectory({ dirPath }));
      }

      // The book is open either way. Failing to remember it in the library is worth telling
      // the user about, but it is not "the book could not be opened", so it is reported apart.
      const book = opened.book;
      if (opened.recordError) {
        const recordError = createCommandError(opened.recordError);
        error(`Failed to record the opened book(${path}). Error: ${recordError.message}`);
        if (!isSuperseded()) {
          dispatch(errorReported({ context: "record-book", code: recordError.code }));
        }
      }

      // The backend gives a comic opened for the first time the default direction.
      // Novels are excluded: their direction is the EPUB's own and cannot be overridden.
      const readingDirection = isEpubNovel ? null : (book?.readingDirection ?? null);

      return {
        entries: opened.entries,
        isDirectory: opened.isDirectory,
        isNovel: isEpubNovel,
        hasPreviews: opened.hasPreviews,
        book: book,
        readingDirection,
      };
    } catch (e) {
      // A container with no readable pages is not a book, but the path itself is real.
      // Move the navigator into it so its folders can be opened, rather than leaving the
      // previously opened book on screen and stranding the user there — dropping an
      // archive whose pages all live in sub-folders would otherwise be a dead end.
      // Only folders and browsable archives can be empty this way, and both list their
      // contents, so entering the path is always meaningful.
      //
      // Guarded like the fulfilled/rejected reducers: a slow failure must not drag the
      // navigator away from a book the user opened in the meantime.
      let handled = false;
      if (!isSuperseded() && e instanceof CommandError && e.code === ErrorCode.emptyContainer) {
        if (getState().reader.entersWhenEmpty) {
          // Forced: a listing already on screen would otherwise answer without its entries.
          const listing = await dispatch(loadDirectory({ dirPath: path, forceUpdate: true }));
          // Asked again: the same path may have been opened in another way meanwhile.
          handled =
            getState().reader.entersWhenEmpty &&
            loadDirectory.fulfilled.match(listing) &&
            listing.payload.entries.length > 0;
        } else {
          dispatch(loadDirectory({ dirPath: path }));
        }
      }
      return handleThunkError(
        e,
        `Failed to load the book(${path}).`,
        (value) => rejectWithValue(handled ? { ...value, handled } : value),
        isSuperseded(),
      );
    }
  },
);

/**
 * Flips this book's spread pairing and remembers it.
 *
 * Written straight through rather than debounced with the reading progress: it changes on
 * a button press, not on every page turn, and it belongs to the book rather than to the
 * reading history — which the reader can switch off or clear.
 *
 * @returns A thunk that flips the flag and persists it against the open book.
 */
export const toggleSpreadShift = createAppAsyncThunk(
  "reader/toggleSpreadShift",
  async (_: undefined, { getState, dispatch }) => {
    const { isSpreadShifted, book } = getState().reader;
    const next = !isSpreadShifted;
    dispatch(setSpreadShifted(next));
    if (book) {
      try {
        await api.updateSpreadShift(book.id, next);
      } catch (e) {
        // The flag still applies to this session; only remembering it failed.
        error(`Failed to store the spread shift: ${String(e)}`);
      }
    }
  },
);

/**
 * Flips the open book's page direction and remembers it against that book.
 *
 * Written straight through rather than debounced with the reading progress: it changes on
 * a button press, and it belongs to the book rather than to the reading history — which
 * the reader can switch off or clear. The default in `reader.comic.readingDirection` is
 * left alone; it only seeds books being opened for the first time.
 *
 * @returns A thunk that flips the direction and persists it against the open book.
 */
export const toggleReadingDirection = createAppAsyncThunk(
  "reader/toggleReadingDirection",
  async (_: undefined, { getState, dispatch }) => {
    const state = getState();
    const { readingDirection, book } = state.reader;
    const current = readingDirection ?? state.settings.reader.comic.readingDirection;
    const next: Direction = current === "rtl" ? "ltr" : "rtl";
    dispatch(setReadingDirection(next));
    if (book) {
      try {
        await api.updateReadingDirection(book.id, next);
      } catch (e) {
        // The direction still applies to this session; only remembering it failed.
        error(`Failed to store the reading direction: ${String(e)}`);
      }
    }
  },
);

const initialState = {
  history: [] as string[],
  historyIndex: -1,
  isDirectory: false,
  entries: [] as string[],
  book: null as BookWithState | null,
  index: 0,
  /**
   * Whether this book's spread pairing is shifted by one relative to the app's
   * cover setting, to line up an archive whose pages are offset.
   */
  isSpreadShifted: false,
  /** Whether two pages stand side by side at `index`, also while they still load. */
  isSpreadDisplayed: false,
  /** Whether the loupe is switched on. It ends with the book. */
  isLoupeEnabled: false,
  /**
   * Page-turn direction of the open comic, restored with the book and seeded from
   * `reader.comic.readingDirection` the first time the book is opened. Null while no
   * book is loaded, and for novels, which report their own direction.
   */
  readingDirection: null as Direction | null,
  /**
   * What the last command changed, an object of its own for each command. It stays until the next
   * one or the end of the book: `ActionNotice` knows which it has shown.
   */
  actionNotice: null as { kind: ActionNoticeKind } | null,
  cfi: null as string | null,
  /**
   * The last reported `cfi` whose range may reach over other screens, or null when it was right.
   * Any other `cfi` is not concerned, so nothing else has to reset it.
   */
  tooLongCfi: null as string | null,
  isNovel: false,
  /** Whether the open book can send a page's preview more cheaply than the page. */
  hasPreviews: false,
  /**
   * Page-turn direction of the open novel, decided for the book as a whole: its
   * declared page progression direction, or else the writing mode of its body text.
   * Null until the book reports one, and always null for comics, which follow the
   * user's setting.
   */
  novelDirection: null as Direction | null,
  isLoading: false,
  /**
   * RTK `requestId` of the latest `loadBook` dispatch. Never cleared on settle so a slow
   * earlier request for the same path cannot clobber a newer open after a round-trip.
   */
  loadRequestId: null as string | null,
  /**
   * True when the current history entry's latest load failed, or its novel's text could not
   * be loaded, so re-opening the same path retries instead of being treated as an
   * already-open no-op.
   */
  loadFailed: false,
  /** Where the current book was opened from (used to resolve the adjacent book). */
  origin: null as OpenOrigin | null,
  /** Where each book in `history` was opened from, index-aligned with it. */
  originHistory: [] as (OpenOrigin | null)[],
  /**
   * Overrides the start page of the next opened container, used by adjacent-book
   * navigation: "first" lands on page 1 (next book), "last" lands on the last page
   * (previous book). When null, the last-read position is used.
   */
  pendingInitialPosition: null as "first" | "last" | null,
  /**
   * Whether the current book was opened from a row that can be entered instead: an archive
   * that turns out to hold only folders is then entered without an error.
   */
  entersWhenEmpty: false,
  /**
   * The end of the open novel that next/previous-book navigation opened it at. The novel's
   * stored position is kept as long as this is set: until the reader moves in it.
   */
  novelStart: null as "first" | "last" | null,
  /**
   * Whether the startup restore of the last book is running. It holds back the empty-state
   * guidance while the last book is looked up and opened.
   */
  isRestoringLastBook: false,
};

/** The reader's state: the open book, its pages and position, and the book history. */
export type ReaderState = typeof initialState;

/**
 * Tells the last page on screen: the second one of a spread.
 *
 * @param reader - The reader's state.
 * @returns The page's index.
 */
export const lastShownPageIndex = ({ index, isSpreadDisplayed, entries }: ReaderState): number =>
  isSpreadDisplayed && index + 1 < entries.length ? index + 1 : index;

/**
 * Whether the reader has nothing to show: no book was opened, or a comic could not be. Not while
 * the last book is looked up, so that nothing for this case flashes before it opens.
 *
 * @param state - The store's state.
 * @returns `true` without a book.
 */
export const selectIsWithoutBook = ({ reader }: { reader: ReaderState }): boolean =>
  reader.entries.length === 0 &&
  !reader.isNovel &&
  !reader.isLoading &&
  !reader.isRestoringLastBook;

/** Clears what the reader shows of a book, before the next one loads or after one fails to. */
const resetBookView = (state: ReaderState) => {
  state.book = null;
  state.entries = [];
  state.index = 0;
  state.isSpreadShifted = false;
  state.isSpreadDisplayed = false;
  state.isLoupeEnabled = false;
  state.actionNotice = null;
  state.readingDirection = null;
  state.cfi = null;
  state.novelDirection = null;
  state.novelStart = null;
  state.hasPreviews = false;
};

/**
 * Returns whether a settled `loadBook` action no longer corresponds to the current load
 * (either history moved to another path, or a newer `loadBook` started for the same path).
 */
const isStaleLoad = (state: ReaderState, meta: { arg: string; requestId: string }): boolean =>
  state.history[state.historyIndex] !== meta.arg ||
  (state.loadRequestId != null && state.loadRequestId !== meta.requestId);

export const readerSlice = createSlice({
  name: "reader",
  initialState,
  reducers: {
    /**
     * Moves the book history to a newly opened path and records where it was opened from.
     * Loading the book is left to {@link openBook}.
     *
     * @param state - The current Redux state slice.
     * @param action - Payload containing the path, its origin, the page to start on,
     * whether adjacent-book navigation or the History list opened it, and whether its row can be
     * entered instead.
     */
    bookPathOpened: (
      state,
      action: PayloadAction<{
        path: string;
        origin: OpenOrigin | null;
        initialPosition?: "first" | "last";
        fromAdjacentBook?: true;
        fromHistoryList?: true;
        entersWhenEmpty?: true;
      }>,
    ) => {
      const { path, origin, initialPosition, entersWhenEmpty } = action.payload;
      state.origin = origin;
      state.entersWhenEmpty = entersWhenEmpty ?? false;
      const kept = state.historyIndex + 1;
      if (!pushHistory(state, path)) {
        state.originHistory[state.historyIndex] = origin;
        // Retrying a failed or detached open preserves its requested initialPosition; a no-op
        // open drops any stale override so it cannot leak into a later, unrelated open.
        state.pendingInitialPosition =
          state.loadFailed || (state.book === null && !state.isLoading)
            ? (initialPosition ?? null)
            : null;
        return;
      }
      state.originHistory = [...state.originHistory.slice(0, kept), origin];
      state.pendingInitialPosition = initialPosition ?? null;
      state.loadFailed = false;
    },
    /**
     * Sets the current image index within a container file.
     *
     * @param state - The current Redux state slice.
     * @param action - Payload containing the new image index.
     */
    setImageIndex: (state, action: PayloadAction<number>) => {
      // The same section again: a novel stays at its exact position (CFI).
      if (action.payload === state.index) {
        return;
      }
      state.index = action.payload;
      state.cfi = null;
      state.novelStart = null;
    },
    /**
     * Moves to the first page of the spread on screen. Unlike {@link setImageIndex} this is
     * not the reader's move, so the position of the book is not stored for it.
     *
     * @param state - The current Redux state slice.
     * @param action - Payload containing the index of the spread's first page.
     */
    spreadStartShown: (state, action: PayloadAction<number>) => {
      state.index = action.payload;
    },
    /**
     * Shifts this book's spread pairing by one, or restores the natural pairing.
     *
     * @param state - The current Redux state slice.
     * @param action - Payload containing whether the pairing is shifted.
     */
    setSpreadShifted: (state, action: PayloadAction<boolean>) => {
      state.isSpreadShifted = action.payload;
    },
    /**
     * Sets the page direction of the open book.
     *
     * @param state - The current Redux state slice.
     * @param action - Payload containing the direction, or null to fall back to the default.
     */
    setReadingDirection: (state, action: PayloadAction<Direction | null>) => {
      state.readingDirection = action.payload;
    },
    /**
     * Records what a command changed, to tell it while the toolbar is hidden.
     *
     * @param state - The current Redux state slice.
     * @param action - Payload containing the new state.
     */
    actionNoticeShown: (state, action: PayloadAction<ActionNoticeKind>) => {
      state.actionNotice = { kind: action.payload };
    },
    /**
     * Records whether the current index shows a two-page spread, for everything that
     * tells which pages are on screen.
     *
     * @param state - The current Redux state slice.
     * @param action - Payload containing whether two pages are on screen.
     */
    setSpreadDisplayed: (state, action: PayloadAction<boolean>) => {
      state.isSpreadDisplayed = action.payload;
    },
    /**
     * Switches the loupe on or off.
     *
     * @param state - The current Redux state slice.
     */
    loupeToggled: (state) => {
      state.isLoupeEnabled = !state.isLoupeEnabled;
    },
    /**
     * Moves one book back in the history. Loading it is left to
     * {@link goBackBookHistory}.
     *
     * @param state - The current Redux state slice.
     */
    historyMovedBack: (state) => {
      if (goBackHistory(state)) {
        state.origin = state.originHistory[state.historyIndex] ?? null;
        state.pendingInitialPosition = null;
        state.entersWhenEmpty = false;
        state.loadFailed = false;
      }
    },
    /**
     * Moves one book forward in the history. Loading it is left to
     * {@link goForwardBookHistory}.
     *
     * @param state - The current Redux state slice.
     */
    historyMovedForward: (state) => {
      if (goForwardHistory(state)) {
        state.origin = state.originHistory[state.historyIndex] ?? null;
        state.pendingInitialPosition = null;
        state.entersWhenEmpty = false;
        state.loadFailed = false;
      }
    },
    /**
     * Sets the list of entries within the current container file.
     *
     * @param state - The current Redux state slice.
     * @param action - Payload containing an array of entry strings.
     */
    setEntries: (state, action: PayloadAction<string[]>) => {
      state.entries = action.payload;
    },
    /**
     * Asks the novel reader to go to a place in the novel (EPUB), such as a bookmark's.
     *
     * @param state - The current Redux state slice.
     * @param action - Payload containing the chapter index and CFI string.
     */
    setNovelLocation: (state, action: PayloadAction<{ index: number; cfi: string }>) => {
      state.index = action.payload.index;
      state.cfi = action.payload.cfi;
      state.novelStart = null;
    },
    /**
     * Records where the open novel is shown, as the novel reader reports it.
     *
     * @param state - The current Redux state slice.
     * @param action - Payload containing the section index, the CFI, the share of the text up
     * to the end of the page shown (0–1, or null when unknown), and whether this is the
     * reader's place. It is not while a novel opened as the next or previous book is
     * untouched; the stored position is then kept.
     */
    novelRelocated: (
      state,
      action: PayloadAction<{
        index: number;
        cfi: string;
        progress: number | null;
        isSaved: boolean;
        isTooLong: boolean;
      }>,
    ) => {
      state.index = action.payload.index;
      state.cfi = action.payload.cfi;
      state.tooLongCfi = action.payload.isTooLong ? action.payload.cfi : null;
      if (action.payload.isSaved) {
        state.novelStart = null;
      }
    },
    /**
     * Records the page-turn direction detected from the open novel's writing mode.
     *
     * @param state - The current Redux state slice.
     * @param action - Payload containing the detected direction.
     */
    setNovelDirection: (state, action: PayloadAction<Direction>) => {
      state.novelDirection = action.payload;
    },
    /**
     * Records that the open novel's text could not be loaded, so opening it again retries.
     * A failure that arrives after the reader moved to another book is ignored.
     *
     * @param state - The current Redux state slice.
     * @param action - Payload containing the novel's path.
     */
    novelLoadFailed: (state, action: PayloadAction<string>) => {
      if (state.history[state.historyIndex] === action.payload) {
        state.loadFailed = true;
      }
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(restoreLastBook.pending, (state) => {
        state.isRestoringLastBook = true;
      })
      .addCase(restoreLastBook.fulfilled, (state) => {
        state.isRestoringLastBook = false;
      })
      .addCase(restoreLastBook.rejected, (state) => {
        state.isRestoringLastBook = false;
      })
      .addCase(loadBook.pending, (state, action) => {
        // Until the next book's record arrives, progress and bookmarks have no book to
        // go to; keeping the previous one would hand them to it.
        resetBookView(state);
        state.isLoading = true;
        state.loadRequestId = action.meta.requestId;
        state.loadFailed = false;
      })
      .addCase(loadBook.fulfilled, (state, action) => {
        // Ignore stale responses: the user may have opened another book (or round-tripped
        // back to the same path) before this load finished (mirrors loadDirectory.fulfilled).
        // Without this, a slow earlier open overwrites the newer book's state and progress
        // is then persisted against the wrong book.
        if (isStaleLoad(state, action.meta)) {
          return;
        }
        const { isNovel, book } = action.payload;
        // A novel's entries are its images; the novel reader replaces them with its sections.
        state.entries = isNovel ? [] : action.payload.entries;
        state.isDirectory = action.payload.isDirectory;
        state.hasPreviews = action.payload.hasPreviews;
        state.isLoading = false;
        state.loadFailed = false;
        state.book = book;
        if (isNovel) {
          // Novels resume at the persisted CFI, or else at the section; NovelReader passes
          // it to view.init({ lastLocation }) on mount.
          const resumes = state.pendingInitialPosition === null;
          state.novelStart = state.pendingInitialPosition;
          state.index = resumes ? (book?.lastReadPageIndex ?? 0) : 0;
          state.cfi = resumes ? (book?.cfi ?? null) : null;
        } else {
          state.index = initialPageIndex(
            state.entries.length,
            state.pendingInitialPosition,
            book?.lastReadPageIndex,
          );
          state.cfi = null;
        }
        // The reader's own correction to how this book pairs, restored with the book rather
        // than inferred from the restored page, so where they stopped reading does not
        // decide the pairing. Novels do not use two-page spread.
        state.isSpreadShifted = isNovel ? false : (book?.isSpreadShifted ?? false);
        state.readingDirection = action.payload.readingDirection;
        state.pendingInitialPosition = null;
        state.isNovel = isNovel;
      })
      .addCase(loadBook.rejected, (state, action) => {
        // Same staleness guard as fulfilled: a stale rejection must not clobber the
        // newer book's freshly loaded state.
        if (isStaleLoad(state, action.meta)) {
          return;
        }
        // Drop every trace of the previously opened book. The reader is now at the path
        // that failed to open, showing no pages, instead of still showing the old book's
        // title, type and reading state.
        resetBookView(state);
        state.isLoading = false;
        state.loadFailed = true;
        state.pendingInitialPosition = null;
        state.isDirectory = false;
        state.isNovel = false;
      })
      .addCase(booksDeleted, (state, action) => {
        // Keep reading the file on screen, but detach its deleted library record so progress
        // writes, bookmarks, and "go to reading book" stop targeting a removed row.
        if (state.book !== null && action.payload.includes(state.book.id)) {
          state.book = null;
        }
      })
      .addCase(booksSeriesUpdated, (state, action) => {
        // The adjacent book follows the open book's series, so keep it current.
        if (state.book !== null && action.payload.bookIds.includes(state.book.id)) {
          state.book.seriesId = action.payload.seriesId;
          if (action.payload.seriesId === null) {
            state.book.seriesOrder = null;
          }
        }
      })
      .addCase(removeSeries.fulfilled, (state, action) => {
        if (state.book !== null && state.book.seriesId === action.meta.arg) {
          state.book.seriesId = null;
          state.book.seriesOrder = null;
        }
      });
  },
});

export const {
  bookPathOpened,
  historyMovedBack,
  historyMovedForward,
  setImageIndex,
  spreadStartShown,
  setSpreadShifted,
  setReadingDirection,
  actionNoticeShown,
  setSpreadDisplayed,
  loupeToggled,
  setEntries,
  setNovelLocation,
  novelRelocated,
  setNovelDirection,
  novelLoadFailed,
} = readerSlice.actions;
export default readerSlice.reducer;

/**
 * Opens a book: moves the history to it and, unless it is already the open book, loads it.
 *
 * @param args - The book to open.
 * @param args.path - The absolute path of the container file or directory.
 * @param args.origin - Where the book was opened from, or null for a typed path.
 * @param args.initialPosition - "first" or "last" to start on that page instead of the
 * last-read one.
 * @param args.fromAdjacentBook - Set by adjacent-book navigation, so its own open keeps a
 * waiting press.
 * @param args.fromHistoryList - Set when the book was opened from the History list, which then
 * keeps its order. The origin does not tell: the next book, or a book tried again, takes it over.
 * @param args.entersWhenEmpty - Set when the book was opened from a row that can be entered
 * instead, so that an archive that holds only folders is entered without an error.
 * @returns A thunk that resolves once the book has loaded, or at once if it was already open.
 */
export const openBook = createAppAsyncThunk(
  "reader/openBook",
  async (
    {
      path,
      origin,
      initialPosition,
      fromAdjacentBook,
      fromHistoryList,
      entersWhenEmpty,
    }: {
      path: string;
      origin: OpenOrigin | null;
      initialPosition?: "first" | "last";
      fromAdjacentBook?: true;
      fromHistoryList?: true;
      entersWhenEmpty?: true;
    },
    { dispatch, getState },
  ) => {
    const { history, historyIndex, loadFailed, book, isLoading } = getState().reader;
    const isAlreadyOpen =
      history[historyIndex] === path && !loadFailed && (book !== null || isLoading);
    dispatch(
      bookPathOpened({
        path,
        origin,
        initialPosition,
        fromAdjacentBook,
        fromHistoryList,
        entersWhenEmpty,
      }),
    );
    if (!isAlreadyOpen) {
      await dispatch(loadBook(path));
    }
  },
);

/**
 * Moves one book back in the history and loads it.
 *
 * @returns A thunk that resolves once the book has loaded, or at once at the first book.
 */
export const goBackBookHistory = createAppAsyncThunk(
  "reader/goBackBookHistory",
  async (_: undefined, { dispatch, getState }) => {
    const before = getState().reader.historyIndex;
    dispatch(historyMovedBack());
    const { history, historyIndex } = getState().reader;
    if (historyIndex !== before) {
      await dispatch(loadBook(history[historyIndex]));
    }
  },
);

/**
 * Moves one book forward in the history and loads it.
 *
 * @returns A thunk that resolves once the book has loaded, or at once at the last book.
 */
export const goForwardBookHistory = createAppAsyncThunk(
  "reader/goForwardBookHistory",
  async (_: undefined, { dispatch, getState }) => {
    const before = getState().reader.historyIndex;
    dispatch(historyMovedForward());
    const { history, historyIndex } = getState().reader;
    if (historyIndex !== before) {
      await dispatch(loadBook(history[historyIndex]));
    }
  },
);

/**
 * Opens the most recently read book, when reading history is recorded and the startup
 * setting asks for it. A book opened while the last one is looked up stays open.
 *
 * @param lookedUp - The most recently read book, when it was looked up in advance; omitted,
 * it is looked up here.
 * @returns A thunk that resolves once the book has loaded, or without opening one when
 * there is none to restore or another book is open.
 */
export const restoreLastBook = createAppAsyncThunk(
  "reader/restoreLastBook",
  async (lookedUp: Promise<BookWithState | null> | undefined, { dispatch, getState }) => {
    const { history, startup } = getState().settings;
    if (!history.recordReadingHistory || !startup.restoreLastBook) {
      return;
    }
    try {
      const latest = await (lookedUp ?? api.getLatestReadBook());
      // The history starts empty, so a book in it is one the user opened during the lookup.
      if (latest && getState().reader.history.length === 0) {
        const origin: OpenOrigin = isShelfBook(latest.id)
          ? { kind: "startup", fromBookshelf: true }
          : { kind: "startup" };
        await dispatch(openBook({ path: latest.filePath, origin }));
      }
    } catch (e) {
      error(`Failed to restore the last book: ${String(e)}`);
    }
  },
);
