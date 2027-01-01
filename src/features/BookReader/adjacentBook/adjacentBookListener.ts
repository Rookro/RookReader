import {
  createListenerMiddleware,
  isAnyOf,
  type ListenerEffectAPI,
  type ThunkDispatch,
  type UnknownAction,
} from "@reduxjs/toolkit";
import { error } from "@tauri-apps/plugin-log";
import type { ThunkExtra } from "../../../store/createCommandThunk";
import type { RootState } from "../../../store/store";
import { bookPathOpened, loadBook, openBook } from "../slice";
import { isFromBookshelf } from "../types/OpenOrigin";
import {
  type AdjacentBook,
  type Direction,
  resolveAdjacentBook,
} from "../utils/AdjacentBookResolver";
import {
  type AdjacentBookSource,
  adjacentBookCancelled,
  adjacentBookConfirmed,
  adjacentBookInvalidated,
  adjacentBookRequested,
  noticePushed,
  offerMade,
  pressQueued,
  queuedTaken,
  resolutionEnded,
  resolutionStarted,
} from "./adjacentBookSlice";
import { rememberShelfBook } from "./shelfBook";

/** The dispatch the listener's effects use, without the store type that includes them. */
type ListenerDispatch = ThunkDispatch<RootState, ThunkExtra, UnknownAction>;
type Api = ListenerEffectAPI<RootState, ListenerDispatch>;

const currentPathOf = (state: RootState): string =>
  state.reader.history[state.reader.historyIndex] ?? "";

/** Runs the press queued during a load or lookup, once neither is in progress. */
const drain = (api: Api) => {
  const state = api.getState();
  const queued = state.adjacentBook.queued;
  if (
    !queued ||
    state.reader.isLoading ||
    state.adjacentBook.resolvingId !== null ||
    state.view.activeView !== "reader"
  ) {
    return;
  }
  api.dispatch(queuedTaken());
  api.dispatch(adjacentBookRequested({ direction: queued.direction, source: "command" }));
};

const openAdjacent = async (
  api: Api,
  book: AdjacentBook,
  direction: Direction,
  fromSeries: boolean,
) => {
  // openBook moves the history synchronously, so the notice pushed next outlives the
  // invalidation that move causes.
  const opening = api.dispatch(
    openBook({
      path: book.filePath,
      origin: api.getState().reader.origin,
      initialPosition: direction === "next" ? "first" : "last",
      fromAdjacentBook: true,
    }),
  );
  api.dispatch(noticePushed({ kind: "opening", title: book.displayName, direction, fromSeries }));
  await opening;
  // An open that loaded nothing would otherwise leave the queued press waiting.
  drain(api);
};

const handleRequest = async (direction: Direction, source: AdjacentBookSource, api: Api) => {
  const state = api.getState();
  const currentPath = currentPathOf(state);
  if (state.view.activeView !== "reader" || !currentPath) {
    return;
  }
  const mode = state.settings.reader.autoOpenAdjacentBook;
  if (source === "pageEnd" && mode === "off") {
    return;
  }
  if (state.adjacentBook.pendingConfirm) {
    if (source === "pageEnd") {
      return;
    }
    api.dispatch(adjacentBookCancelled());
  }
  if (state.reader.isLoading || state.adjacentBook.resolvingId !== null) {
    if (source === "command") {
      api.dispatch(pressQueued({ direction }));
    }
    return;
  }

  api.dispatch(resolutionStarted());
  const id = api.getState().adjacentBook.resolvingId;
  if (id === null) {
    return;
  }
  const isCurrent = () => api.getState().adjacentBook.resolvingId === id;
  try {
    const resolution = await resolveAdjacentBook(
      state.reader.book,
      currentPath,
      state.reader.origin,
      direction,
      {
        fileNavigator: state.settings.fileNavigator.sortOrder,
        bookshelf: {
          collectionId: state.collection.selectedId,
          tagId: state.tag.selectedId,
          searchText: state.collection.searchText,
          sortOrder: state.settings.bookshelf.sortOrder,
        },
      },
    );
    if (!isCurrent()) {
      return;
    }
    api.dispatch(resolutionEnded(id));
    if (resolution.kind === "found") {
      if (source === "command" || mode === "auto") {
        await openAdjacent(api, resolution.book, direction, resolution.fromSeries);
        return;
      }
      api.dispatch(
        offerMade({ book: resolution.book, direction, fromSeries: resolution.fromSeries }),
      );
    } else {
      api.dispatch(noticePushed({ kind: resolution.kind, direction }));
      // The same request again would only repeat the lookup and the notice.
      if (api.getState().adjacentBook.queued?.direction === direction) {
        api.dispatch(queuedTaken());
      }
    }
  } catch (e) {
    if (!isCurrent()) {
      return;
    }
    api.dispatch(resolutionEnded(id));
    error(`Failed to open the adjacent book: ${String(e)}`);
    api.dispatch(noticePushed({ kind: "error" }));
  }
  drain(api);
};

/**
 * Creates the middleware that carries out adjacent-book requests: it looks up the next or
 * previous book, opens it, offers it in the "ask" dialog or queues a notice, waits for a
 * book still loading, and drops what is pending when the current book changes. It also keeps
 * for the next start whether the open book came from the bookshelf.
 *
 * @returns A listener middleware instance; add its `middleware` to the store.
 */
export const createAdjacentBookListener = () => {
  const listener = createListenerMiddleware<RootState, ListenerDispatch>();

  listener.startListening({
    actionCreator: adjacentBookRequested,
    effect: (action, api) => handleRequest(action.payload.direction, action.payload.source, api),
  });

  listener.startListening({
    actionCreator: adjacentBookConfirmed,
    effect: async (_, api) => {
      // The reducer has already cleared the offer.
      const offer = api.getOriginalState().adjacentBook.pendingConfirm;
      if (offer) {
        await openAdjacent(api, offer.book, offer.direction, offer.fromSeries);
      }
    },
  });

  // Compares state rather than listing actions, so a history move that changes nothing, a
  // re-open of the same path, and any later way of changing books all behave the same.
  listener.startListening({
    predicate: (_, current, original) =>
      current.reader.historyIndex !== original.reader.historyIndex ||
      currentPathOf(current) !== currentPathOf(original),
    effect: (action, api) => {
      api.dispatch(
        adjacentBookInvalidated({
          keepQueued: bookPathOpened.match(action) && action.payload.fromAdjacentBook === true,
        }),
      );
    },
  });

  // For the next start. Not while another book is on its way: its origin is there before it
  // replaces the last book. While the history is off, the book restored later stays the same.
  listener.startListening({
    predicate: (_, current, original) =>
      current.reader.book !== null &&
      currentPathOf(current) === currentPathOf(original) &&
      (current.reader.book.id !== original.reader.book?.id ||
        current.reader.origin !== original.reader.origin),
    effect: (_, api) => {
      const { reader, settings } = api.getState();
      if (reader.book && settings.history.recordReadingHistory) {
        rememberShelfBook(isFromBookshelf(reader.origin) ? reader.book.id : null);
      }
    },
  });

  const loadSettled = isAnyOf(loadBook.fulfilled, loadBook.rejected);
  listener.startListening({
    predicate: loadSettled,
    effect: (action, api) => {
      const state = api.getState();
      // A stale load changed nothing; the newer one drains when it settles.
      if (
        loadSettled(action) &&
        action.meta.requestId === state.reader.loadRequestId &&
        currentPathOf(state) === action.meta.arg
      ) {
        drain(api);
      }
    },
  });

  return listener;
};
