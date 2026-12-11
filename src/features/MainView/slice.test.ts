import { describe, expect, it } from "vitest";
import viewReducer, { setActiveView } from "./slice";

describe("ViewReducer", () => {
  const initialState = {
    activeView: "reader" as const,
    enteredByKeyboard: false,
  };

  // Verify that switching between different views (reader, bookshelf, etc.) is handled correctly
  it("should handle setActiveView", () => {
    const nextState = viewReducer(initialState, setActiveView("bookshelf"));
    expect(nextState.activeView).toBe("bookshelf");
  });

  it("records whether the view was switched from the keyboard", () => {
    let state = viewReducer(undefined, setActiveView("bookshelf", true));
    expect(state).toEqual({ activeView: "bookshelf", enteredByKeyboard: true });
    state = viewReducer(state, setActiveView("reader"));
    expect(state.enteredByKeyboard).toBe(false);
  });
});
