import { homeDir } from "@tauri-apps/api/path";
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createBasePreloadedState,
  createTestStore,
  createTestWrapper,
} from "../../../../test/utils";
import * as FileNavigatorSlice from "../../fileNavigatorSlice";
import { useFileNavigatorCommands } from "./useFileNavigatorCommands";

vi.mock("../../fileNavigatorSlice", async () => {
  const actual = await vi.importActual("../../fileNavigatorSlice");
  return {
    ...actual,
    loadDirectory: vi.fn((payload) => ({ type: "fileNavigator/loadDirectory", payload })),
  };
});

const setup = (index: number, homeDirectory = "") => {
  const preloadedState = createBasePreloadedState();
  preloadedState.fileNavigator.history = ["/a", "/b", "/c"];
  preloadedState.fileNavigator.historyIndex = index;
  preloadedState.fileNavigator.searchText = "x";
  preloadedState.settings.fileNavigator.homeDirectory = homeDirectory;
  const store = createTestStore(preloadedState);
  const wrapper = createTestWrapper({ store });
  const { result } = renderHook(() => useFileNavigatorCommands(), { wrapper });
  return { navigation: result.current, store };
};

describe("useFileNavigatorCommands", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("goes back and loads the previous folder at once", () => {
    const { navigation, store } = setup(1);

    expect(navigation.goBack()).toBe(true);

    expect(store.getState().fileNavigator.historyIndex).toBe(0);
    expect(store.getState().fileNavigator.searchText).toBe("");
    expect(FileNavigatorSlice.loadDirectory).toHaveBeenCalledWith({
      dirPath: "/a",
      forceUpdate: true,
    });
  });

  it("goes forward and loads the next folder at once", () => {
    const { navigation, store } = setup(1);

    expect(navigation.goForward()).toBe(true);

    expect(store.getState().fileNavigator.historyIndex).toBe(2);
    expect(store.getState().fileNavigator.searchText).toBe("");
    expect(FileNavigatorSlice.loadDirectory).toHaveBeenCalledWith({
      dirPath: "/c",
      forceUpdate: true,
    });
  });

  it("does nothing past either end of the history", () => {
    const start = setup(0);
    expect(start.navigation.goBack()).toBe(false);
    expect(start.store.getState().fileNavigator.historyIndex).toBe(0);
    expect(start.store.getState().fileNavigator.searchText).toBe("x");

    const end = setup(2);
    expect(end.navigation.goForward()).toBe(false);
    expect(end.store.getState().fileNavigator.historyIndex).toBe(2);
    expect(end.store.getState().fileNavigator.searchText).toBe("x");

    expect(FileNavigatorSlice.loadDirectory).not.toHaveBeenCalled();
  });

  it("reads the current folder again on refresh", () => {
    setup(1).navigation.refresh();

    expect(FileNavigatorSlice.loadDirectory).toHaveBeenCalledWith({
      dirPath: "/b",
      forceUpdate: true,
    });
  });

  it("clears the search and loads the home folder", async () => {
    const { navigation, store } = setup(1, "/home");

    await navigation.goHome();

    expect(store.getState().fileNavigator.searchText).toBe("");
    expect(FileNavigatorSlice.loadDirectory).toHaveBeenCalledWith({ dirPath: "/home" });
  });

  it("falls back to the system home folder", async () => {
    vi.mocked(homeDir).mockResolvedValue("/system/home");

    await setup(1).navigation.goHome();

    expect(FileNavigatorSlice.loadDirectory).toHaveBeenCalledWith({ dirPath: "/system/home" });
  });
});
