import { describe, expect, it } from "vitest";
import viewReducer, { fullscreenChanged, overlayPanelSet, setActiveView } from "./slice";

describe("ViewReducer", () => {
  const initialState = {
    activeView: "reader" as const,
    enteredByKeyboard: false,
    isFullscreen: false,
    isOverlayPanelOpen: false,
  };

  // Verify that switching between different views (reader, bookshelf, etc.) is handled correctly
  it("should handle setActiveView", () => {
    const nextState = viewReducer(initialState, setActiveView("bookshelf"));
    expect(nextState.activeView).toBe("bookshelf");
  });

  it("records whether the view was switched from the keyboard", () => {
    let state = viewReducer(undefined, setActiveView("bookshelf", true));
    expect(state).toMatchObject({ activeView: "bookshelf", enteredByKeyboard: true });
    state = viewReducer(state, setActiveView("reader"));
    expect(state.enteredByKeyboard).toBe(false);
  });

  it("closes the panel over the page when full screen starts or ends", () => {
    const open = { ...initialState, isOverlayPanelOpen: true };
    expect(viewReducer(open, fullscreenChanged(true))).toMatchObject({
      isFullscreen: true,
      isOverlayPanelOpen: false,
    });
    const openInFullscreen = { ...open, isFullscreen: true };
    expect(viewReducer(openInFullscreen, fullscreenChanged(false))).toMatchObject({
      isFullscreen: false,
      isOverlayPanelOpen: false,
    });
    expect(viewReducer(openInFullscreen, fullscreenChanged(true))).toBe(openInFullscreen);
  });

  it("closes the panel over the page when the view is switched", () => {
    const state = viewReducer({ ...initialState, isFullscreen: true }, overlayPanelSet(true));
    expect(state.isOverlayPanelOpen).toBe(true);
    expect(viewReducer(state, setActiveView("bookshelf"))).toMatchObject({
      isFullscreen: true,
      isOverlayPanelOpen: false,
    });
  });
});
