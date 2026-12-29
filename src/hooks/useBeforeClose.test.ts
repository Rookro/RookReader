import { getCurrentWindow } from "@tauri-apps/api/window";
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTestStore, createTestWrapper } from "../test/utils";
import { useBeforeClose } from "./useBeforeClose";

describe("useBeforeClose", () => {
  let closeHandler: (() => Promise<void>) | undefined;
  const unlisten = vi.fn();
  const isFullscreen = vi.fn();
  const setFullscreen = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    closeHandler = undefined;
    isFullscreen.mockResolvedValue(false);
    setFullscreen.mockResolvedValue(undefined);
    vi.mocked(getCurrentWindow).mockReturnValue({
      onCloseRequested: vi.fn((handler) => {
        closeHandler = handler;
        return Promise.resolve(unlisten);
      }),
      isFullscreen,
      setFullscreen,
    } as unknown as ReturnType<typeof getCurrentWindow>);
  });

  it("flushes the pending reading position when the window is asked to close", async () => {
    const store = createTestStore();
    store.flushReadingState = vi.fn(() => Promise.resolve());
    renderHook(() => useBeforeClose(), { wrapper: createTestWrapper({ store }) });

    expect(closeHandler).toBeDefined();
    await closeHandler?.();

    expect(store.flushReadingState).toHaveBeenCalledTimes(1);
  });

  it("waits for the write before letting the close go on", async () => {
    let finishWrite: () => void = () => {};
    const store = createTestStore();
    store.flushReadingState = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finishWrite = resolve;
        }),
    );
    renderHook(() => useBeforeClose(), { wrapper: createTestWrapper({ store }) });

    let closed = false;
    const closing = closeHandler?.().then(() => {
      closed = true;
    });
    await Promise.resolve();
    expect(closed).toBe(false);

    finishWrite();
    await closing;
    expect(closed).toBe(true);
  });

  it("leaves full screen after the write, so that the window's own size is saved", async () => {
    isFullscreen.mockResolvedValue(true);
    const store = createTestStore();
    store.flushReadingState = vi.fn(() => Promise.resolve());
    renderHook(() => useBeforeClose(), { wrapper: createTestWrapper({ store }) });

    await closeHandler?.();

    expect(setFullscreen).toHaveBeenCalledExactlyOnceWith(false);
    expect(store.flushReadingState).toHaveBeenCalledBefore(setFullscreen);
  });

  it("closes a window that cannot leave full screen", async () => {
    isFullscreen.mockResolvedValue(true);
    setFullscreen.mockRejectedValue(new Error("not allowed"));
    renderHook(() => useBeforeClose(), { wrapper: createTestWrapper() });

    await expect(closeHandler?.()).resolves.toBeUndefined();
    expect(setFullscreen).toHaveBeenCalledOnce();
  });

  it("stops listening when it unmounts", async () => {
    const { unmount } = renderHook(() => useBeforeClose(), {
      wrapper: createTestWrapper(),
    });
    unmount();
    await Promise.resolve();
    expect(unlisten).toHaveBeenCalledTimes(1);
  });
});
