import type { Middleware, UnknownAction } from "@reduxjs/toolkit";
import { describe, expect, it, vi } from "vitest";
import { createStore, type RootState } from "./store";

// Mock: prevent middlewares from causing side effects
vi.mock("./middleware/loggerMiddleware", () => ({
  loggerMiddleware: (() => (next) => (action) => next(action)) as Middleware,
}));
vi.mock("./middleware/readingStateMiddleware", () => ({
  createReadingStateMiddleware: () => ({
    middleware: (() => (next) => (action) => next(action)) as Middleware,
    flush: () => Promise.resolve(),
    discard: () => Promise.resolve(),
    syncHistoryEpoch: () => {},
  }),
}));

describe("Store", () => {
  it("should initialize with the correct structure", () => {
    const store = createStore();
    const state = store.getState();

    // Verify that all reducers are correctly combined
    expect(state).toHaveProperty("reader");
    expect(state).toHaveProperty("fileNavigator");
    expect(state).toHaveProperty("view");
    expect(state).toHaveProperty("history");
    expect(state).toHaveProperty("collection");
    expect(state).toHaveProperty("settings");
  });

  it("should apply preloadedState correctly", () => {
    // Note: Partial<RootState> can be deep, but here we only need the top level to be partial
    // since we provide the full slice if we specify it.
    const preloadedState: Partial<RootState> = {
      view: {
        activeView: "bookshelf",
        enteredByKeyboard: false,
        isFullscreen: false,
        isOverlayPanelOpen: false,
      },
    };

    const store = createStore(preloadedState);
    expect(store.getState().view.activeView).toBe("bookshelf");
    // Verify that other properties maintain their default values
    expect(store.getState().settings.general.log.level).toBe("info");
  });

  it("exposes the reading-state flush for the close handler", () => {
    expect(typeof createStore().flushReadingState).toBe("function");
  });

  it("exposes the reading-history epoch sync for cross-window clear events", () => {
    expect(typeof createStore().syncReadingHistoryEpoch).toBe("function");
  });

  it("should have thunk middleware applied", async () => {
    const store = createStore();
    // Verify that dispatch accepts async actions (Thunk is enabled)
    // Cast to UnknownAction to simulate thunk execution
    const result = store.dispatch((dispatch: (action: UnknownAction) => UnknownAction) => {
      return dispatch({ type: "THUNK_TEST" } as UnknownAction);
    });
    expect(result.type).toBe("THUNK_TEST");
  });
});
