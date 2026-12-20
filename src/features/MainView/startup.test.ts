import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../bindings/api";
import { createMockBookWithState } from "../../test/factories";
import { createBasePreloadedState, createTestStore } from "../../test/utils";
import { LAST_BOOK_WAIT_MS, lookUpLastBook, startMainWindow, waitForLastBook } from "./startup";

describe("startup", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.getLatestReadBook).mockResolvedValue(null);
  });

  it("looks up the last book in the main window", async () => {
    const book = createMockBookWithState({ filePath: "/last.zip" });
    vi.mocked(api.getLatestReadBook).mockResolvedValue(book);

    await expect(lookUpLastBook("main")).resolves.toBe(book);
  });

  it("looks up nothing in the settings window", () => {
    expect(lookUpLastBook("settings")).toBeUndefined();
    expect(api.getLatestReadBook).not.toHaveBeenCalled();
  });

  it("restores the last book looked up in advance in the main window", () => {
    const store = createTestStore(createBasePreloadedState());

    startMainWindow(store, "main", Promise.resolve(null));

    expect(store.getState().reader.isRestoringLastBook).toBe(true);
    expect(api.getLatestReadBook).not.toHaveBeenCalled();
  });

  it("restores nothing in the settings window", () => {
    const store = createTestStore(createBasePreloadedState());

    startMainWindow(store, "settings", undefined);

    expect(store.getState().reader.isRestoringLastBook).toBe(false);
    expect(api.getLatestReadBook).not.toHaveBeenCalled();
  });

  describe("waiting for the last book before the first render", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    const settingsWith = (restoreLastBook: boolean, recordReadingHistory: boolean) => {
      const settings = structuredClone(createBasePreloadedState().settings);
      settings.startup.restoreLastBook = restoreLastBook;
      settings.history.recordReadingHistory = recordReadingHistory;
      return settings;
    };
    const never = () => new Promise<null>(() => {});
    const settledWithin = async (wait: Promise<void>, ms: number) => {
      let settled = false;
      void wait.then(() => {
        settled = true;
      });
      await vi.advanceTimersByTimeAsync(ms);
      return settled;
    };

    it("does not wait when nothing will be restored", async () => {
      vi.useFakeTimers();
      expect(await settledWithin(waitForLastBook(never(), settingsWith(false, true)), 0)).toBe(
        true,
      );
      expect(await settledWithin(waitForLastBook(never(), settingsWith(true, false)), 0)).toBe(
        true,
      );
      expect(await settledWithin(waitForLastBook(undefined, settingsWith(true, true)), 0)).toBe(
        true,
      );
    });

    it("waits for the lookup when the last book will be restored", async () => {
      vi.useFakeTimers();
      let finish: (book: null) => void = () => {};
      const lookup = new Promise<null>((resolve) => {
        finish = resolve;
      });
      const wait = waitForLastBook(lookup, settingsWith(true, true));

      expect(await settledWithin(wait, 0)).toBe(false);
      finish(null);
      expect(await settledWithin(wait, 0)).toBe(true);
    });

    it("stops waiting for a slow lookup after the limit", async () => {
      vi.useFakeTimers();
      const wait = waitForLastBook(never(), settingsWith(true, true));

      expect(await settledWithin(wait, LAST_BOOK_WAIT_MS - 1)).toBe(false);
      expect(await settledWithin(wait, 1)).toBe(true);
    });

    it("stops waiting at once when the lookup fails", async () => {
      vi.useFakeTimers();
      const failed = Promise.reject(new Error("db"));
      failed.catch(() => {});

      expect(await settledWithin(waitForLastBook(failed, settingsWith(true, true)), 0)).toBe(true);
    });
  });
});
