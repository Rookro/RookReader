import { getCurrentWindow } from "@tauri-apps/api/window";
import { error } from "@tauri-apps/plugin-log";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTestStore, createTestWrapper } from "../../../test/utils";
import { useToggleFullscreen } from "./useToggleFullscreen";

describe("useToggleFullscreen", () => {
  const setFullscreen = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    setFullscreen.mockResolvedValue(undefined);
    vi.mocked(getCurrentWindow).mockReturnValue({ setFullscreen } as unknown as ReturnType<
      typeof getCurrentWindow
    >);
  });

  const render = () => {
    const store = createTestStore();
    const { result } = renderHook(() => useToggleFullscreen(), {
      wrapper: createTestWrapper({ store }),
    });
    return { store, result };
  };

  it("turns full screen on and off, with one function for both", async () => {
    const { store, result } = render();
    const toggle = result.current;

    await act(async () => toggle());
    expect(setFullscreen).toHaveBeenLastCalledWith(true);
    expect(store.getState().view.isFullscreen).toBe(true);

    await act(async () => toggle());
    expect(setFullscreen).toHaveBeenLastCalledWith(false);
    expect(store.getState().view.isFullscreen).toBe(false);
    expect(result.current).toBe(toggle);
  });

  it("keeps the state and logs when the window refuses", async () => {
    setFullscreen.mockRejectedValue(new Error("not allowed"));
    const { store, result } = render();

    await act(async () => result.current());
    expect(store.getState().view.isFullscreen).toBe(false);
    expect(error).toHaveBeenCalledWith(expect.stringContaining("not allowed"));
  });
});
