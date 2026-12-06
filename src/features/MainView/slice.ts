import { createSlice, type PayloadAction } from "@reduxjs/toolkit";

export const viewSlice = createSlice({
  name: "view",
  initialState: {
    activeView: "reader" as "reader" | "bookshelf",
    /** Whether the current view was entered from the keyboard (a key, or a button pressed by key). */
    enteredByKeyboard: false,
  },
  reducers: {
    /**
     * Sets the currently active primary view in the application.
     *
     * @param view - The view to show ("reader" or "bookshelf").
     * @param byKeyboard - Whether a key, or a button pressed from the keyboard, switched it.
     */
    setActiveView: {
      reducer: (
        state,
        action: PayloadAction<"reader" | "bookshelf", string, { byKeyboard: boolean }>,
      ) => {
        state.activeView = action.payload;
        state.enteredByKeyboard = action.meta.byKeyboard;
      },
      prepare: (view: "reader" | "bookshelf", byKeyboard = false) => ({
        payload: view,
        meta: { byKeyboard },
      }),
    },
  },
});

export const { setActiveView } = viewSlice.actions;
export default viewSlice.reducer;
