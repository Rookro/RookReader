import { createSelector, createSlice } from "@reduxjs/toolkit";
import { bookAdditionProgressed } from "../../store/actions";
import type { RootState } from "../../store/store";
import { addBooksToBookshelf } from "./slice";

/** One run of `addBooksToBookshelf`. */
interface Batch {
  /** How many of its books are finished, whether they could be added or not. */
  done: number;
  total: number;
  settled: boolean;
}

const initialState = {
  /**
   * The batches by request id. A settled one stays, counted as done, until all are settled, so
   * that the sum of several never goes back.
   */
  batches: {} as Record<string, Batch>,
};

/** Counts a batch as done, and forgets all once none is running. */
function settle(state: typeof initialState, requestId: string) {
  const batch = state.batches[requestId];
  if (batch) {
    batch.done = batch.total;
    batch.settled = true;
  }
  if (Object.values(state.batches).every(({ settled }) => settled)) {
    state.batches = {};
  }
}

const additionSlice = createSlice({
  name: "bookAddition",
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(addBooksToBookshelf.pending, (state, { meta }) => {
        state.batches[meta.requestId] = {
          done: 0,
          // The backend adds a repeated path once.
          total: new Set(meta.arg.paths).size,
          settled: false,
        };
      })
      .addCase(bookAdditionProgressed, (state, { payload: { requestId, done } }) => {
        const batch = state.batches[requestId];
        // The numbers can arrive out of order.
        if (batch && done > batch.done) {
          batch.done = done;
        }
      })
      .addCase(addBooksToBookshelf.fulfilled, (state, { meta }) => settle(state, meta.requestId))
      .addCase(addBooksToBookshelf.rejected, (state, { meta }) => settle(state, meta.requestId));
  },
});

/** How many books of all running additions are finished, or null while none runs. */
export const selectBookAdditionProgress = createSelector(
  [(state: RootState) => state.bookAddition.batches],
  (batches): { done: number; total: number } | null => {
    const all = Object.values(batches);
    if (all.length === 0) {
      return null;
    }
    return {
      done: all.reduce((sum, { done }) => sum + done, 0),
      total: all.reduce((sum, { total }) => sum + total, 0),
    };
  },
);

export default additionSlice.reducer;
