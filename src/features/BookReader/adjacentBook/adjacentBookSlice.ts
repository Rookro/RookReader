import { createAction, createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { setActiveView } from "../../MainView/slice";
import type { AdjacentBook, Direction } from "../utils/AdjacentBookResolver";

/**
 * What asked for the adjacent book: paging past the first or last page, which follows the
 * auto-open setting, or an explicit command, which opens at once.
 */
export type AdjacentBookSource = "pageEnd" | "command";

/** The book the "ask" dialog offers. */
export interface AdjacentBookOffer {
  book: AdjacentBook;
  direction: Direction;
  /** Whether the book is the adjacent volume of the open book's series. */
  fromSeries: boolean;
}

/** A notification waiting to be shown, numbered so the host removes only what it showed. */
export type AdjacentBookNotice = { id: number } & (
  | { kind: "opening"; title: string; direction: Direction; fromSeries: boolean }
  | { kind: "seriesBoundary"; direction: Direction }
  | { kind: "none"; direction: Direction }
  | { kind: "error" }
);

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** A notice before the slice numbers it. */
export type NewAdjacentBookNotice = DistributiveOmit<AdjacentBookNotice, "id">;

/** What adjacent-book navigation has pending for the book on screen. */
export interface AdjacentBookState {
  /** A command press waiting for the load or lookup in progress; the last press wins. */
  queued: { direction: Direction } | null;
  /** The id of the lookup in flight; a result under another id is stale. */
  resolvingId: number | null;
  /** The last id handed out; lookups and notices share it. */
  lastId: number;
  /** The book the "ask" dialog offers. */
  pendingConfirm: AdjacentBookOffer | null;
  /** Notifications for the host to show, oldest first. */
  notices: AdjacentBookNotice[];
}

/** Nothing pending. */
export const initialAdjacentBookState: AdjacentBookState = {
  queued: null,
  resolvingId: null,
  lastId: 0,
  pendingConfirm: null,
  notices: [],
};

/** Asks for the next or previous book; the adjacent-book listener carries it out. */
export const adjacentBookRequested = createAction<{
  direction: Direction;
  source: AdjacentBookSource;
}>("adjacentBook/requested");

const clearPending = (state: AdjacentBookState, keepQueued: boolean) => {
  if (!keepQueued) {
    state.queued = null;
  }
  state.resolvingId = null;
  state.pendingConfirm = null;
  state.notices = [];
};

const adjacentBookSlice = createSlice({
  name: "adjacentBook",
  initialState: initialAdjacentBookState,
  reducers: {
    /** The dialog's Open; the listener opens the offer it read before this cleared it. */
    adjacentBookConfirmed: (state) => {
      state.pendingConfirm = null;
    },
    /** The dialog's Cancel, or the dialog closed. */
    adjacentBookCancelled: (state) => {
      state.pendingConfirm = null;
    },
    /** Removes the notices the host has shown, up to and including `upToId`. */
    adjacentBookNoticesShown: (state, action: PayloadAction<number>) => {
      state.notices = state.notices.filter((notice) => notice.id > action.payload);
    },
    /** Keeps a command press for when the load or lookup in progress ends. */
    pressQueued: (state, action: PayloadAction<{ direction: Direction }>) => {
      state.queued = action.payload;
    },
    /** The queued press is being run, or dropped. */
    queuedTaken: (state) => {
      state.queued = null;
    },
    /** Starts a lookup under a new id. */
    resolutionStarted: (state) => {
      state.lastId += 1;
      state.resolvingId = state.lastId;
    },
    /** Ends the lookup with this id; a newer one stays. */
    resolutionEnded: (state, action: PayloadAction<number>) => {
      if (state.resolvingId === action.payload) {
        state.resolvingId = null;
      }
    },
    /** Offers a book in the "ask" dialog. */
    offerMade: (state, action: PayloadAction<AdjacentBookOffer>) => {
      state.pendingConfirm = action.payload;
    },
    /** Queues a notice for the host. */
    noticePushed: (state, action: PayloadAction<NewAdjacentBookNotice>) => {
      state.lastId += 1;
      state.notices.push({ ...action.payload, id: state.lastId });
    },
    /**
     * Drops what was pending for the book that is no longer on screen; the press queued
     * before adjacent-book navigation's own open survives it.
     */
    adjacentBookInvalidated: (state, action: PayloadAction<{ keepQueued: boolean }>) => {
      clearPending(state, action.payload.keepQueued);
    },
  },
  extraReducers: (builder) => {
    // Leaving the reader drops everything, so nothing opens or shows over the bookshelf.
    builder.addCase(setActiveView, (state, action) => {
      if (action.payload !== "reader") {
        clearPending(state, false);
      }
    });
  },
});

export const {
  adjacentBookConfirmed,
  adjacentBookCancelled,
  adjacentBookNoticesShown,
  pressQueued,
  queuedTaken,
  resolutionStarted,
  resolutionEnded,
  offerMade,
  noticePushed,
  adjacentBookInvalidated,
} = adjacentBookSlice.actions;
export default adjacentBookSlice.reducer;
