import { error } from "@tauri-apps/plugin-log";
import { openUrl } from "@tauri-apps/plugin-opener";
import { relaunch } from "@tauri-apps/plugin-process";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { act, fireEvent, renderHook, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../bindings/api";
import { createTestWrapper, deferred, testI18n } from "../../../test/utils";
import { useUpdater } from "./useUpdater";

vi.mock("@tauri-apps/plugin-updater", () => ({
  check: vi.fn(),
}));

vi.mock("@tauri-apps/plugin-process", () => ({
  relaunch: vi.fn(),
}));

const ALREADY_OPEN = "The update dialog is already open in the other window.";
const RELEASE_PAGE = "https://github.com/Rookro/RookReader/releases/tag/v2.0.0";

const renderUpdater = () => renderHook(() => useUpdater(), { wrapper: createTestWrapper() });

describe("useUpdater", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    vi.mocked(api.canInstallUpdates).mockResolvedValue(true);
    vi.mocked(api.claimUpdatePrompt).mockResolvedValue(true);
    vi.mocked(api.releaseUpdatePrompt).mockResolvedValue();
    // we need to reset the global state to allow multiple act checks
    const { result } = renderUpdater();
    await act(async () => {
      result.current.handleCancelUpdate();
    });
  });

  it("should handle error during update check (manual check)", async () => {
    const errorMsg = "Network error";
    vi.mocked(check).mockRejectedValue(new Error(errorMsg));

    const { result } = renderUpdater();

    await act(async () => {
      await result.current.checkForUpdates(true);
    });

    expect(result.current.messageDialogOpen).toBe(true);
    expect(result.current.messageDialogIsError).toBe(true);
    expect(result.current.messageDialogText).toContain(
      "An error occurred while checking for updates.",
    );
    expect(result.current.messageDialogText).toContain(errorMsg);
  });

  it("should handle error during update check (auto check)", async () => {
    vi.mocked(check).mockRejectedValue(new Error("Network error"));

    const { result } = renderUpdater();

    await act(async () => {
      await result.current.checkForUpdates(false);
    });

    // Auto check should not show message dialog on error
    expect(result.current.messageDialogOpen).toBe(false);
  });

  it("should handle error during download and install", async () => {
    const errorMsg = "Download failed";
    const mockDownloadAndInstall = vi.fn().mockRejectedValue(new Error(errorMsg));

    const mockUpdate = {
      version: "2.0.0",
      body: "Release notes",
      downloadAndInstall: mockDownloadAndInstall,
    };

    vi.mocked(check).mockResolvedValue(mockUpdate as unknown as Update);

    const { result } = renderUpdater();

    // First check for updates
    await act(async () => {
      await result.current.checkForUpdates(true);
    });

    // Then confirm and expect error
    await act(async () => {
      await result.current.handleConfirmUpdate();
    });

    expect(result.current.isUpdating).toBe(false);
    expect(result.current.messageDialogOpen).toBe(true);
    expect(result.current.messageDialogIsError).toBe(true);
    expect(result.current.messageDialogText).toContain(
      "An error occurred while installing the update.",
    );
    expect(result.current.messageDialogText).toContain(errorMsg);
    expect(relaunch).not.toHaveBeenCalled();
  });

  it("should handle error when relaunch fails", async () => {
    const mockDownloadAndInstall = vi.fn().mockResolvedValue(undefined);
    const mockUpdate = {
      version: "2.0.0",
      body: "Release notes",
      downloadAndInstall: mockDownloadAndInstall,
    };

    vi.mocked(check).mockResolvedValue(mockUpdate as unknown as Update);
    const errorMsg = "Relaunch failed";
    vi.mocked(relaunch).mockRejectedValue(new Error(errorMsg));

    const { result } = renderUpdater();

    await act(async () => {
      await result.current.checkForUpdates(true);
    });

    await act(async () => {
      await result.current.handleConfirmUpdate();
    });

    expect(result.current.messageDialogOpen).toBe(true);
    expect(result.current.messageDialogText).toContain(
      "An error occurred while installing the update.",
    );
    expect(result.current.messageDialogText).toContain(errorMsg);
  });

  it("should handle error when canInstallUpdates throws", async () => {
    const errorMsg = "Platform check failed";
    vi.mocked(api.canInstallUpdates).mockRejectedValue(new Error(errorMsg));

    const { result } = renderUpdater();

    await act(async () => {
      await result.current.checkForUpdates(true);
    });

    expect(result.current.messageDialogOpen).toBe(true);
    expect(result.current.messageDialogText).toContain(errorMsg);
  });

  it("should prevent concurrent update checks using isCheckingGlobal", async () => {
    // Mock check to be slow
    let resolveCheck: (value: Update | null) => void;
    const checkPromise = new Promise<Update | null>((resolve) => {
      resolveCheck = resolve;
    });
    vi.mocked(check).mockReturnValue(checkPromise);

    const { result } = renderUpdater();

    // Start first check
    let firstCheckPromise: Promise<void>;
    await act(async () => {
      firstCheckPromise = result.current.checkForUpdates(true);
    });

    // Start second check while first is still running
    await act(async () => {
      await result.current.checkForUpdates(true);
    });

    // Only one check should have been initiated
    expect(api.canInstallUpdates).toHaveBeenCalledTimes(1);
    expect(check).toHaveBeenCalledTimes(1);

    // Resolve first check
    await act(async () => {
      resolveCheck(null);
      await firstCheckPromise;
    });

    // Now a second check should be possible
    await act(async () => {
      await result.current.checkForUpdates(true);
    });

    expect(api.canInstallUpdates).toHaveBeenCalledTimes(2);
    expect(check).toHaveBeenCalledTimes(2);
  });

  it("should release the global lock on unmount so later checks can proceed", async () => {
    const mockUpdate = {
      version: "2.0.0",
      body: "Release notes",
      downloadAndInstall: vi.fn(),
    };
    vi.mocked(check).mockResolvedValue(mockUpdate as unknown as Update);

    // First hook holds the global lock (confirm dialog open) then unmounts.
    const first = renderUpdater();
    await act(async () => {
      await first.result.current.checkForUpdates(true);
    });
    expect(first.result.current.confirmDialogOpen).toBe(true);
    expect(check).toHaveBeenCalledTimes(1);

    // Unmount while the lock is still held; cleanup must release it.
    first.unmount();

    // A freshly mounted hook can check again instead of being blocked forever.
    const second = renderUpdater();
    await act(async () => {
      await second.result.current.checkForUpdates(true);
    });
    expect(check).toHaveBeenCalledTimes(2);
  });

  it("should check for updates and show message when no update is available (manual check)", async () => {
    vi.mocked(check).mockResolvedValue(null);

    const { result } = renderUpdater();

    await act(async () => {
      await result.current.checkForUpdates(true);
    });

    expect(api.canInstallUpdates).toHaveBeenCalled();
    expect(check).toHaveBeenCalled();
    expect(result.current.messageDialogOpen).toBe(true);
    expect(result.current.messageDialogText).toBe("Your application is up to date.");
  });

  it("should not show message when no update is available (auto check)", async () => {
    vi.mocked(check).mockResolvedValue(null);

    const { result } = renderUpdater();

    await act(async () => {
      await result.current.checkForUpdates(false);
    });

    expect(api.canInstallUpdates).toHaveBeenCalled();
    expect(check).toHaveBeenCalled();
    expect(result.current.messageDialogOpen).toBe(false);
  });

  it("should handle update available and set confirm dialog open", async () => {
    const mockUpdate = {
      version: "2.0.0",
      body: "Release notes",
    };

    vi.mocked(check).mockResolvedValue(mockUpdate as unknown as Update);

    const { result } = renderUpdater();

    await act(async () => {
      await result.current.checkForUpdates(true);
    });

    expect(result.current.confirmDialogOpen).toBe(true);
    expect(result.current.currentUpdate).toBe(mockUpdate);
  });

  it("should handle update confirmation", async () => {
    const mockDownloadAndInstall = vi.fn().mockImplementation(async (onEvent) => {
      onEvent({ event: "Started", data: { contentLength: 100 } });
      onEvent({ event: "Progress", data: { chunkLength: 50 } });
      onEvent({ event: "Progress", data: { chunkLength: 50 } });
      onEvent({ event: "Finished" });
    });

    const mockUpdate = {
      version: "2.0.0",
      body: "Release notes",
      downloadAndInstall: mockDownloadAndInstall,
    };

    vi.mocked(check).mockResolvedValue(mockUpdate as unknown as Update);

    const { result } = renderUpdater();

    // First check for updates
    await act(async () => {
      await result.current.checkForUpdates(true);
    });

    expect(result.current.confirmDialogOpen).toBe(true);

    // Then confirm
    await act(async () => {
      await result.current.handleConfirmUpdate();
    });

    expect(result.current.confirmDialogOpen).toBe(false);
    expect(mockDownloadAndInstall).toHaveBeenCalled();
    expect(relaunch).toHaveBeenCalled();
  });

  it("should handle update cancellation", async () => {
    const mockUpdate = {
      version: "2.0.0",
      body: "Release notes",
      downloadAndInstall: vi.fn(),
    };

    vi.mocked(check).mockResolvedValue(mockUpdate as unknown as Update);

    const { result } = renderUpdater();

    await act(async () => {
      await result.current.checkForUpdates(true);
    });

    expect(result.current.confirmDialogOpen).toBe(true);

    await act(async () => {
      result.current.handleCancelUpdate();
    });

    expect(result.current.confirmDialogOpen).toBe(false);
    expect(mockUpdate.downloadAndInstall).not.toHaveBeenCalled();
    expect(relaunch).not.toHaveBeenCalled();
  });

  it("should close message dialog", async () => {
    vi.mocked(check).mockResolvedValue(null);
    const { result } = renderUpdater();

    await act(async () => {
      await result.current.checkForUpdates(true);
    });

    expect(result.current.messageDialogOpen).toBe(true);

    await act(async () => {
      result.current.closeMessageDialog();
    });

    expect(result.current.messageDialogOpen).toBe(false);
  });

  it("should handle handleConfirmUpdate when currentUpdate is null", async () => {
    const { result } = renderUpdater();

    await act(async () => {
      await result.current.handleConfirmUpdate();
    });

    expect(result.current.isUpdating).toBe(false);
  });

  it("should handle Progress event when contentLength is 0", async () => {
    const mockDownloadAndInstall = vi.fn().mockImplementation(async (onEvent) => {
      onEvent({ event: "Started", data: { contentLength: 0 } });
      onEvent({ event: "Progress", data: { chunkLength: 50 } });
      onEvent({ event: "Finished" });
    });

    const mockUpdate = {
      version: "2.0.0",
      body: "Release notes",
      downloadAndInstall: mockDownloadAndInstall,
    };

    vi.mocked(check).mockResolvedValue(mockUpdate as unknown as Update);

    const { result } = renderUpdater();

    await act(async () => {
      await result.current.checkForUpdates(true);
    });

    await act(async () => {
      await result.current.handleConfirmUpdate();
    });

    expect(result.current.updateProgress).toBe(0);
    expect(relaunch).toHaveBeenCalled();
  });

  describe("one update dialog across windows", () => {
    const update = {
      version: "2.0.0",
      body: "Release notes",
      downloadAndInstall: vi.fn(),
    } as unknown as Update;

    beforeEach(() => {
      vi.mocked(check).mockResolvedValue(update);
      vi.mocked(api.releaseUpdatePrompt).mockClear();
    });

    it("says the dialog is open elsewhere on a manual check", async () => {
      vi.mocked(api.claimUpdatePrompt).mockResolvedValue(false);
      const { result } = renderUpdater();

      await act(async () => {
        await result.current.checkForUpdates(true);
      });

      expect(result.current.confirmDialogOpen).toBe(false);
      expect(result.current.messageDialogOpen).toBe(true);
      expect(result.current.messageDialogText).toBe(ALREADY_OPEN);
    });

    it("releases the dialog when it is cancelled", async () => {
      const { result } = renderUpdater();
      await act(async () => {
        await result.current.checkForUpdates(true);
      });
      expect(result.current.confirmDialogOpen).toBe(true);
      expect(api.releaseUpdatePrompt).not.toHaveBeenCalled();

      await act(async () => {
        result.current.handleCancelUpdate();
      });

      expect(api.releaseUpdatePrompt).toHaveBeenCalledTimes(1);
    });

    it("releases the dialog when the install fails", async () => {
      vi.mocked(update.downloadAndInstall).mockRejectedValueOnce(new Error("offline"));
      const { result } = renderUpdater();
      await act(async () => {
        await result.current.checkForUpdates(true);
      });

      await act(async () => {
        await result.current.handleConfirmUpdate();
      });

      expect(api.releaseUpdatePrompt).toHaveBeenCalledTimes(1);
    });

    it("releases the dialog when the window unmounts it while open", async () => {
      const { result, unmount } = renderUpdater();
      await act(async () => {
        await result.current.checkForUpdates(true);
      });

      unmount();

      expect(api.releaseUpdatePrompt).toHaveBeenCalledTimes(1);
    });

    it("does not release a dialog it never claimed", async () => {
      vi.mocked(check).mockResolvedValue(null);
      const { result, unmount } = renderUpdater();
      await act(async () => {
        await result.current.checkForUpdates(true);
      });

      unmount();

      expect(api.releaseUpdatePrompt).not.toHaveBeenCalled();
    });

    it("does not claim the dialog when the hook unmounts during the check", async () => {
      const pending = deferred<Update | null>();
      vi.mocked(check).mockReturnValue(pending.promise);
      const { result, unmount } = renderUpdater();
      let checking: Promise<void> = Promise.resolve();
      await act(async () => {
        checking = result.current.checkForUpdates(true);
      });
      expect(check).toHaveBeenCalledTimes(1);

      unmount();
      await act(async () => {
        pending.resolve(update);
        await checking;
      });

      expect(api.claimUpdatePrompt).not.toHaveBeenCalled();
    });

    it("gives the dialog back when the hook unmounts during the claim", async () => {
      const claim = deferred<boolean>();
      vi.mocked(api.claimUpdatePrompt).mockReturnValue(claim.promise);
      const { result, unmount } = renderUpdater();
      let checking: Promise<void> = Promise.resolve();
      await act(async () => {
        checking = result.current.checkForUpdates(true);
      });
      expect(api.claimUpdatePrompt).toHaveBeenCalledTimes(1);

      unmount();
      expect(api.releaseUpdatePrompt).not.toHaveBeenCalled();
      await act(async () => {
        claim.resolve(true);
        await checking;
      });

      expect(api.releaseUpdatePrompt).toHaveBeenCalledTimes(1);
    });

    it("leaves a check of the next mount alone when an old one ends", async () => {
      const old = deferred<Update | null>();
      vi.mocked(check).mockReturnValueOnce(old.promise);
      const first = renderUpdater();
      let oldCheck: Promise<void> = Promise.resolve();
      await act(async () => {
        oldCheck = first.result.current.checkForUpdates(true);
      });
      first.unmount();

      const running = deferred<Update | null>();
      vi.mocked(check).mockReturnValueOnce(running.promise);
      const second = renderUpdater();
      let newCheck: Promise<void> = Promise.resolve();
      await act(async () => {
        newCheck = second.result.current.checkForUpdates(true);
      });
      await act(async () => {
        old.reject(new Error("offline"));
        await oldCheck;
      });

      // Still blocked by the running check of the second mount.
      await act(async () => {
        await second.result.current.checkForUpdates(true);
      });
      expect(check).toHaveBeenCalledTimes(2);

      await act(async () => {
        running.resolve(null);
        await newCheck;
      });
    });
  });

  describe("an installation that cannot install updates", () => {
    const update = {
      version: "2.0.0",
      body: "Release notes",
      downloadAndInstall: vi.fn(),
    } as unknown as Update;

    const openDialog = async () => {
      const { result } = renderUpdater();
      await act(async () => {
        await result.current.checkForUpdates(true);
      });
      expect(result.current.confirmDialogOpen).toBe(true);
      return result;
    };

    beforeEach(() => {
      vi.mocked(api.canInstallUpdates).mockResolvedValue(false);
      vi.mocked(check).mockResolvedValue(update);
      vi.mocked(api.releaseUpdatePrompt).mockClear();
    });

    it("opens the release page from the dialog", async () => {
      const result = await openDialog();
      expect(result.current.canInstall).toBe(false);

      await act(async () => {
        await result.current.handleConfirmUpdate();
      });

      expect(openUrl).toHaveBeenCalledWith(RELEASE_PAGE);
      expect(update.downloadAndInstall).not.toHaveBeenCalled();
      expect(result.current.confirmDialogOpen).toBe(false);
      expect(result.current.isUpdating).toBe(false);
      expect(api.releaseUpdatePrompt).toHaveBeenCalledTimes(1);
    });

    it("opens the page once when the dialog's button is pressed again while it closes", async () => {
      const result = await openDialog();

      await act(async () => {
        await result.current.handleConfirmUpdate();
      });
      await act(async () => {
        await result.current.handleConfirmUpdate();
      });

      expect(openUrl).toHaveBeenCalledTimes(1);
    });

    it("shows the address when the page cannot be opened, and can check again", async () => {
      vi.mocked(openUrl).mockRejectedValueOnce(new Error("no browser"));
      const result = await openDialog();

      await act(async () => {
        await result.current.handleConfirmUpdate();
      });

      expect(result.current.messageDialogOpen).toBe(true);
      expect(result.current.messageDialogIsError).toBe(true);
      expect(result.current.messageDialogText).toContain(RELEASE_PAGE);
      expect(error).toHaveBeenCalledWith(expect.stringContaining("no browser"));
      expect(api.releaseUpdatePrompt).toHaveBeenCalledTimes(1);

      await act(async () => {
        await result.current.checkForUpdates(true);
      });
      expect(result.current.confirmDialogOpen).toBe(true);
    });
  });

  describe("the notice at start-up", () => {
    const update = {
      version: "2.0.0",
      body: "Release notes",
      downloadAndInstall: vi.fn(),
    } as unknown as Update;

    const NOTICE = "A new version (2.0.0) is available.";

    const showNotice = async () => {
      const { result } = renderUpdater();
      await act(async () => {
        await result.current.checkForUpdates(false);
      });
      expect(screen.getByText(NOTICE)).toBeInTheDocument();
      return result;
    };

    const press = async (name: string) => {
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name }));
      });
    };

    beforeEach(() => {
      vi.mocked(check).mockResolvedValue(update);
      vi.mocked(update.downloadAndInstall).mockResolvedValue(undefined);
      vi.mocked(relaunch).mockResolvedValue(undefined);
      vi.mocked(api.releaseUpdatePrompt).mockClear();
    });

    it("shows instead of the dialog, without claiming the dialog", async () => {
      const result = await showNotice();

      expect(screen.getByRole("button", { name: "Details" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Update Now" })).toBeInTheDocument();
      expect(result.current.confirmDialogOpen).toBe(false);
      expect(api.claimUpdatePrompt).not.toHaveBeenCalled();
    });

    it("offers the release page where updates cannot be installed", async () => {
      vi.mocked(api.canInstallUpdates).mockResolvedValue(false);
      await showNotice();

      expect(screen.getByRole("button", { name: "Open Release Page" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Update Now" })).not.toBeInTheDocument();
    });

    it("opens the dialog from Details", async () => {
      vi.mocked(api.canInstallUpdates).mockResolvedValue(false);
      const result = await showNotice();

      await press("Details");

      expect(api.claimUpdatePrompt).toHaveBeenCalledTimes(1);
      expect(result.current.confirmDialogOpen).toBe(true);
      expect(result.current.currentUpdate).toBe(update);
      expect(result.current.canInstall).toBe(false);
      await waitFor(() => expect(screen.queryByText(NOTICE)).not.toBeInTheDocument());
    });

    it("says so when the other window shows the dialog, and a later check works", async () => {
      vi.mocked(api.claimUpdatePrompt).mockResolvedValueOnce(false);
      const result = await showNotice();

      await press("Details");

      expect(result.current.confirmDialogOpen).toBe(false);
      expect(result.current.messageDialogOpen).toBe(true);
      expect(result.current.messageDialogText).toBe(ALREADY_OPEN);

      await act(async () => {
        await result.current.checkForUpdates(true);
      });
      expect(result.current.confirmDialogOpen).toBe(true);
    });

    it("logs a claim that fails, and a later check works", async () => {
      vi.mocked(api.claimUpdatePrompt).mockRejectedValueOnce(new Error("ipc"));
      const result = await showNotice();

      await press("Details");

      expect(error).toHaveBeenCalledWith(expect.stringContaining("ipc"));
      expect(result.current.confirmDialogOpen).toBe(false);

      await act(async () => {
        await result.current.checkForUpdates(true);
      });
      expect(result.current.confirmDialogOpen).toBe(true);
    });

    it("installs from the main button without the dialog", async () => {
      const result = await showNotice();

      await press("Update Now");

      expect(api.claimUpdatePrompt).toHaveBeenCalledTimes(1);
      expect(update.downloadAndInstall).toHaveBeenCalledTimes(1);
      expect(relaunch).toHaveBeenCalledTimes(1);
      expect(result.current.confirmDialogOpen).toBe(false);
    });

    it("does not install while the other window holds the dialog", async () => {
      vi.mocked(api.claimUpdatePrompt).mockResolvedValueOnce(false);
      const result = await showNotice();

      await press("Update Now");

      expect(update.downloadAndInstall).not.toHaveBeenCalled();
      expect(result.current.messageDialogText).toBe(ALREADY_OPEN);
    });

    it("shows a failed install and releases the dialog", async () => {
      vi.mocked(update.downloadAndInstall).mockRejectedValueOnce(new Error("offline"));
      const result = await showNotice();

      await press("Update Now");

      expect(result.current.messageDialogText).toContain("offline");
      expect(api.releaseUpdatePrompt).toHaveBeenCalledTimes(1);
    });

    it("opens the release page from the main button without claiming the dialog", async () => {
      vi.mocked(api.canInstallUpdates).mockResolvedValue(false);
      await showNotice();

      await press("Open Release Page");

      expect(openUrl).toHaveBeenCalledWith(RELEASE_PAGE);
      expect(api.claimUpdatePrompt).not.toHaveBeenCalled();
      expect(update.downloadAndInstall).not.toHaveBeenCalled();
    });

    it("shows the address in the app's current language when the page cannot be opened", async () => {
      vi.mocked(api.canInstallUpdates).mockResolvedValue(false);
      vi.mocked(openUrl).mockRejectedValueOnce(new Error("no browser"));
      const result = await showNotice();

      await act(() => testI18n.changeLanguage("ja-JP"));
      try {
        await press("Open Release Page");

        expect(result.current.messageDialogIsError).toBe(true);
        expect(result.current.messageDialogText).toBe(
          `リリースページを開けませんでした。次のアドレスをブラウザーで開いてください。\n${RELEASE_PAGE}`,
        );
      } finally {
        await act(() => testI18n.changeLanguage("en-US"));
      }
    });

    it("does not block a manual check while it shows", async () => {
      const result = await showNotice();

      await act(async () => {
        await result.current.checkForUpdates(true);
      });

      expect(result.current.confirmDialogOpen).toBe(true);
    });
  });
});
