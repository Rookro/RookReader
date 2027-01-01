import { getCurrentWindow } from "@tauri-apps/api/window";
import { error } from "@tauri-apps/plugin-log";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { leaveFullscreen } from "./fullscreen";

describe("leaveFullscreen", () => {
  const isFullscreen = vi.fn();
  const setFullscreen = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    isFullscreen.mockResolvedValue(true);
    setFullscreen.mockResolvedValue(undefined);
    vi.mocked(getCurrentWindow).mockReturnValue({
      isFullscreen,
      setFullscreen,
    } as unknown as ReturnType<typeof getCurrentWindow>);
  });

  it("turns full screen off", async () => {
    await leaveFullscreen();
    expect(setFullscreen).toHaveBeenCalledExactlyOnceWith(false);
  });

  it("leaves a window alone", async () => {
    isFullscreen.mockResolvedValue(false);
    await leaveFullscreen();
    expect(setFullscreen).not.toHaveBeenCalled();
  });

  it.each([
    ["asking", isFullscreen],
    ["leaving", setFullscreen],
  ])("logs a failure while %s and resolves", async (_, call) => {
    call.mockRejectedValue(new Error("no window"));
    await expect(leaveFullscreen()).resolves.toBeUndefined();
    expect(error).toHaveBeenCalledWith(expect.stringContaining("no window"));
  });
});
