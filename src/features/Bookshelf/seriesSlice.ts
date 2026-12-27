import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { api } from "../../bindings/api";
import type { Series } from "../../domain/entities";
import { booksSeriesUpdated } from "../../store/actions";
import { createCommandThunk } from "../../store/createCommandThunk";
import { setSelectedCollection } from "./slice";

/**
 * Updates the order of books within a series.
 *
 * The backend's `books-changed` event refreshes the bookshelf, so this does not refetch.
 *
 * @param bookIds - The array of book IDs in the desired new order.
 * @returns A thunk that resolves when the update is successful.
 */
export const updateSeriesOrdersThunk = createCommandThunk(
  "series/updateSeriesOrdersThunk",
  async (bookIds: number[]) => {
    await api.setSeriesOrder(bookIds);
  },
  () => "Failed to update series orders.",
);

/**
 * Fetches all available series from the database.
 *
 * @returns A thunk that resolves to an array of all Series objects.
 */
export const fetchSeries = createCommandThunk(
  "series/fetchSeries",
  () => api.getAllSeries(),
  () => "Failed to fetch all available series.",
);

/**
 * Creates a series and appends it to state immediately so the caller can select it at once;
 * the backend's `series-changed` event reconciles the canonical list shortly after.
 *
 * @param name - The name of the new series.
 * @returns A thunk that resolves to the newly created Series entity.
 */
export const addSeries = createCommandThunk(
  "series/addSeries",
  (name: string) => api.createSeries(name),
  (name) => `Failed to add series(name: ${name}).`,
);

/**
 * Renames a series.
 *
 * @param params - The parameters for renaming a series.
 * @param params.id - The ID of the series to rename.
 * @param params.name - The new name.
 * @returns A thunk that resolves to the renamed Series entity.
 */
export const renameSeries = createCommandThunk(
  "series/renameSeries",
  ({ id, name }: { id: number; name: string }) => api.renameSeries(id, name),
  ({ id, name }) => `Failed to rename series(id: ${id}, name: ${name}).`,
);

/**
 * Ungroups a series; the backend's `series-changed` and `books-changed` refetches remove it
 * from the grid.
 *
 * @param id - The ID of the series to remove.
 * @returns A thunk that resolves when the series is removed.
 */
export const removeSeries = createCommandThunk(
  "series/removeSeries",
  async (id: number) => {
    await api.deleteSeries(id);
  },
  (id) => `Failed to remove series(id: ${id}).`,
);

/**
 * Assigns (or clears, with `null`) the series of every given book and patches Redux
 * in place so reopening the series dialog inside the debounce window reads fresh data.
 *
 * @param params - The parameters for the update.
 * @param params.bookIds - The books to update.
 * @param params.seriesId - The series to assign, or null to detach the books from any series.
 * @returns A thunk that resolves when every book is updated.
 */
export const updateBooksSeries = createCommandThunk(
  "series/updateBooksSeries",
  async ({ bookIds, seriesId }: { bookIds: number[]; seriesId: number | null }, { dispatch }) => {
    await api.setSeriesForBooks(bookIds, seriesId);
    dispatch(booksSeriesUpdated({ bookIds, seriesId }));
  },
  () => "Failed to update book series.",
);

const seriesSlice = createSlice({
  name: "series",
  initialState: {
    series: [] as Series[],
    selectedId: null as number | null,
    status: "idle" as "idle" | "loading" | "succeeded" | "failed",
  },
  reducers: {
    /**
     * Sets the ID of the currently selected series.
     *
     * @param state - The current Redux state slice.
     * @param action - Payload containing the selected series ID, or null to clear.
     */
    setSelectedSeriesId(state, action: PayloadAction<number | null>) {
      state.selectedId = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder
      // A series is a level inside the chosen collection, so a new collection starts at its top.
      .addCase(setSelectedCollection, (state) => {
        state.selectedId = null;
      })
      .addCase(addSeries.fulfilled, (state, action) => {
        if (!state.series.some((s) => s.id === action.payload.id)) {
          state.series.push(action.payload);
        }
      })
      .addCase(renameSeries.fulfilled, (state, action) => {
        state.series = state.series.map((s) => (s.id === action.payload.id ? action.payload : s));
      })
      .addCase(fetchSeries.pending, (state) => {
        state.status = "loading";
      })
      .addCase(fetchSeries.fulfilled, (state, action) => {
        state.status = "succeeded";
        state.series = action.payload;
      })
      .addCase(fetchSeries.rejected, (state) => {
        state.status = "failed";
        state.series = [];
      });
  },
});

export const { setSelectedSeriesId } = seriesSlice.actions;
export default seriesSlice.reducer;
