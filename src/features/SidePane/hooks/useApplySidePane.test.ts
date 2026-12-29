import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../bindings/api";
import {
  createBasePreloadedState,
  createTestStore,
  createTestWrapper,
  mockSettingsCommands,
} from "../../../test/utils";
import { useApplySidePane } from "./useApplySidePane";

describe("useApplySidePane", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSettingsCommands();
  });

  const render = (isFullscreen: boolean) => {
    const preloadedState = createBasePreloadedState();
    preloadedState.settings.layout.sidePane = { isHidden: true, tabIndex: 1 };
    preloadedState.reader.entries = ["1.jpg"];
    preloadedState.view.isFullscreen = isFullscreen;
    const store = createTestStore(preloadedState);
    const setSettings = vi.spyOn(api, "setSettings");
    const { result } = renderHook(() => useApplySidePane(), {
      wrapper: createTestWrapper({ store }),
    });
    return { store, setSettings, apply: result.current };
  };

  it("shows the pane and saves it in a window", async () => {
    const { store, setSettings, apply } = render(false);

    act(() => apply({ isHidden: false, tabIndex: 1 }));

    expect(store.getState().settings.layout.sidePane).toEqual({ isHidden: false, tabIndex: 1 });
    expect(store.getState().view.isOverlayPanelOpen).toBe(false);
    await waitFor(() => expect(setSettings).toHaveBeenCalledOnce());
  });

  it("opens and closes the panel over the page in full screen without saving", () => {
    const { store, setSettings, apply } = render(true);

    act(() => apply({ isHidden: false, tabIndex: 1 }));
    expect(store.getState().view.isOverlayPanelOpen).toBe(true);
    act(() => apply({ isHidden: true, tabIndex: 1 }));
    expect(store.getState().view.isOverlayPanelOpen).toBe(false);

    expect(store.getState().settings.layout.sidePane).toEqual({ isHidden: true, tabIndex: 1 });
    expect(setSettings).not.toHaveBeenCalled();
  });

  it("saves another tab in full screen, with the pane's state in the window", async () => {
    const { store, setSettings, apply } = render(true);

    act(() => apply({ isHidden: false, tabIndex: 3 }));

    expect(store.getState().view.isOverlayPanelOpen).toBe(true);
    expect(store.getState().settings.layout.sidePane).toEqual({ isHidden: true, tabIndex: 3 });
    await waitFor(() => expect(setSettings).toHaveBeenCalledOnce());
  });
});
