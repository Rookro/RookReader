import { error } from "@tauri-apps/plugin-log";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { act, renderHook, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockBookWithState } from "../../../test/factories";
import { createTestWrapper } from "../../../test/utils";
import { useRevealBook } from "./useRevealBook";

describe("useRevealBook", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const reveal = async (filePath: string) => {
    const { result } = renderHook(() => useRevealBook(), { wrapper: createTestWrapper() });
    await act(async () => result.current(createMockBookWithState({ id: 7, filePath })));
    return vi.mocked(revealItemInDir).mock.calls.map(([path]) => path);
  };

  it("shows the book's file in its folder", async () => {
    expect(await reveal("C:\\S\\comic.zip")).toEqual(["C:\\S\\comic.zip"]);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows the archive of a book that is a folder inside it", async () => {
    vi.mocked(revealItemInDir).mockRejectedValueOnce("not found");
    expect(await reveal("C:\\S\\comic.zip\\Vol.1")).toEqual([
      "C:\\S\\comic.zip\\Vol.1",
      "C:\\S\\comic.zip",
    ]);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(error).not.toHaveBeenCalled();
  });

  it.each([
    ["C:\\S\\comic.zip", 1],
    ["C:\\S\\comic.zip\\Vol.1", 2],
  ])("tells when nothing of %s can be shown", async (path, attempts) => {
    for (let i = 0; i < attempts; i++) {
      vi.mocked(revealItemInDir).mockRejectedValueOnce("not found");
    }
    expect(await reveal(path)).toHaveLength(attempts);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not open the file location. The file may have been moved or deleted.",
    );
    expect(error).toHaveBeenCalledExactlyOnceWith("Failed to show the file of book 7: not found");
  });
});
