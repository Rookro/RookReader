import { act, renderHook, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../bindings/api";
import { createBasePreloadedState, createTestWrapper, testI18n } from "../../../test/utils";
import { ErrorCode } from "../../../types/Error";
import { useAddBooksToBookshelf } from "./useAddBooksToBookshelf";

describe("useAddBooksToBookshelf", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const renderAddBooks = (collectionId: number | null = null) => {
    const preloadedState = createBasePreloadedState();
    preloadedState.collection.selectedId = collectionId;
    return renderHook(() => useAddBooksToBookshelf(), {
      wrapper: createTestWrapper({ preloadedState }),
    }).result;
  };

  it("reports how many books were added", async () => {
    vi.mocked(api.registerBooks).mockResolvedValue({
      bookIds: [1, 2],
      alreadyPresent: 0,
      failures: [],
    });
    const addBooks = renderAddBooks();

    await act(() => addBooks.current(["/a.zip", "/b.zip"]));

    expect(api.registerBooks).toHaveBeenCalledWith(
      ["/a.zip", "/b.zip"],
      null,
      null,
      expect.anything(),
    );
    expect(await screen.findByText("Added 2 books.")).toBeInTheDocument();
  });

  it("adds to the collection shown", async () => {
    vi.mocked(api.registerBooks).mockResolvedValue({
      bookIds: [7],
      alreadyPresent: 0,
      failures: [],
    });
    const addBooks = renderAddBooks(5);

    await act(() => addBooks.current(["/a.zip"]));

    expect(api.registerBooks).toHaveBeenCalledWith(["/a.zip"], 5, null, expect.anything());
  });

  it("puts the books in the series shown", async () => {
    vi.mocked(api.registerBooks).mockResolvedValue({
      bookIds: [3],
      alreadyPresent: 0,
      failures: [],
    });
    const preloadedState = createBasePreloadedState();
    preloadedState.series.selectedId = 7;
    const addBooks = renderHook(() => useAddBooksToBookshelf(), {
      wrapper: createTestWrapper({ preloadedState }),
    }).result;

    await act(() => addBooks.current(["/a.zip"]));

    expect(api.registerBooks).toHaveBeenCalledWith(["/a.zip"], null, 7, expect.anything());
  });

  describe("says for each kind how many there were", () => {
    const empty = { code: ErrorCode.emptyContainer, message: "empty", details: null };
    const reason = "The book contains no readable pages.";

    it.each([
      { added: 2, there: 0, failed: 0, lines: ["Added 2 books."] },
      { added: 3, there: 2, failed: 0, lines: ["Added 3 books.", "2 books were already here."] },
      { added: 0, there: 1, failed: 0, lines: ["1 book was already here."] },
      {
        added: 1,
        there: 0,
        failed: 2,
        // Each reason once, however many paths failed for it.
        lines: ["Added 1 book.", "2 items could not be added:", reason],
      },
      { added: 0, there: 0, failed: 1, lines: ["1 item could not be added:", reason] },
      {
        added: 0,
        there: 1,
        failed: 1,
        lines: ["1 book was already here.", "1 item could not be added:", reason],
      },
      {
        added: 1,
        there: 1,
        failed: 1,
        lines: ["Added 1 book.", "1 book was already here.", "1 item could not be added:", reason],
      },
    ])(
      "$added added, $there already there, $failed failed",
      async ({ added, there, failed, lines }) => {
        vi.mocked(api.registerBooks).mockResolvedValue({
          bookIds: Array.from({ length: added + there }, (_, i) => i + 1),
          alreadyPresent: there,
          failures: Array.from({ length: failed }, (_, i) => ({ path: `/${i}`, error: empty })),
        });
        const addBooks = renderAddBooks();

        await act(() => addBooks.current(["/a.zip"]));

        const alert = await screen.findByRole("alert");
        expect(alert.querySelector(".MuiAlert-message")?.textContent).toBe(lines.join("\n"));
        expect(alert).toHaveClass(failed > 0 ? "MuiAlert-colorError" : "MuiAlert-colorInfo");
      },
    );
  });

  // Japanese has no singular plural form, so one item uses the `other` message.
  it("says in Japanese when the one item could not be added", async () => {
    vi.mocked(api.registerBooks).mockResolvedValueOnce({
      bookIds: [],
      alreadyPresent: 0,
      failures: [
        {
          path: "/zips",
          error: { code: ErrorCode.emptyContainer, message: "empty", details: null },
        },
      ],
    });
    await testI18n.changeLanguage("ja-JP");
    try {
      const addBooks = renderAddBooks();

      await act(() => addBooks.current(["/zips"]));

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "1 件を追加できませんでした: 読み込めるページがありません。",
      );
    } finally {
      await testI18n.changeLanguage("en-US");
    }
  });

  it("does nothing for no paths", async () => {
    const addBooks = renderAddBooks();

    await act(() => addBooks.current([]));

    expect(api.registerBooks).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
