import { createSlice, type PayloadAction } from "@reduxjs/toolkit";

export const viewSlice = createSlice({
  name: "view",
  initialState: {
    activeView: "reader" as "reader" | "bookshelf",
    /** Whether the current view was entered from the keyboard (a key, or a button pressed by key). */
    enteredByKeyboard: false,
    /** Whether the window is full screen; it follows the window (`useFullscreenSync`). */
    isFullscreen: false,
    /**
     * Whether the side pane's panel is open over the page, while full screen hides the bars. The
     * pane's saved state in the window is another one.
     */
    isOverlayPanelOpen: false,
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
        state.isOverlayPanelOpen = false;
      },
      prepare: (view: "reader" | "bookshelf", byKeyboard = false) => ({
        payload: view,
        meta: { byKeyboard },
      }),
    },
    /**
     * Records that the window became full screen or ceased to be it.
     *
     * @param action - Payload telling whether it is full screen now.
     */
    fullscreenChanged: (state, action: PayloadAction<boolean>) => {
      if (state.isFullscreen !== action.payload) {
        state.isFullscreen = action.payload;
        state.isOverlayPanelOpen = false;
      }
    },
    /**
     * Opens or closes the side pane's panel over the page.
     *
     * @param action - Payload telling whether it is open.
     */
    overlayPanelSet: (state, action: PayloadAction<boolean>) => {
      state.isOverlayPanelOpen = action.payload;
    },
  },
});

export const { setActiveView, fullscreenChanged, overlayPanelSet } = viewSlice.actions;
export default viewSlice.reducer;
