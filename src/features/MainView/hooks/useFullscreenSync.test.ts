import { getCurrentWindow } from "@tauri-apps/api/window";
import { error } from "@tauri-apps/plugin-log";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTestStore, createTestWrapper } from "../../../test/utils";
import { overlayPanelSet } from "../slice";
import { useFullscreenSync } from "./useFullscreenSync";

describe("useFullscreenSync", () => {
  const isFullscreen = vi.fn();
  const unlisten = vi.fn();
  let resized: () => void;

  beforeEach(() => {
    vi.clearAllMocks();
    isFullscreen.mockResolvedValue(true);
    vi.mocked(getCurrentWindow).mockReturnValue({
      isFullscreen,
      onResized: vi.fn((handler: () => void) => {
        resized = handler;
        return Promise.resolve(unlisten);
      }),
    } as unknown as ReturnType<typeof getCurrentWindow>);
  });

  const render = () => {
    const store = createTestStore();
    const { unmount } = renderHook(() => useFullscreenSync(), {
      wrapper: createTestWrapper({ store }),
    });
    return { store, unmount };
  };

  it("takes the window's state at the start, as after a reload", async () => {
    const { store } = render();
    await waitFor(() => expect(store.getState().view.isFullscreen).toBe(true));
  });

  it("follows a change made outside the app", async () => {
    const { store } = render();
    await waitFor(() => expect(store.getState().view.isFullscreen).toBe(true));

    isFullscreen.mockResolvedValue(false);
    await act(async () => resized());
    expect(store.getState().view.isFullscreen).toBe(false);
  });

  it("leaves an open panel open on a resize that changes nothing", async () => {
    const { store } = render();
    await waitFor(() => expect(store.getState().view.isFullscreen).toBe(true));
    act(() => {
      store.dispatch(overlayPanelSet(true));
    });

    await act(async () => resized());
    expect(store.getState().view.isOverlayPanelOpen).toBe(true);
  });

  it("logs a window that cannot be asked", async () => {
    isFullscreen.mockRejectedValue(new Error("no window"));
    render();
    await waitFor(() => expect(error).toHaveBeenCalledWith(expect.stringContaining("no window")));
  });

  it("stops listening when it unmounts", async () => {
    const { unmount } = render();
    unmount();
    await waitFor(() => expect(unlisten).toHaveBeenCalledOnce());
  });
});
