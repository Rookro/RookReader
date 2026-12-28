import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { BookWithState } from "../../../domain/entities";
import { createMockBookWithState } from "../../../test/factories";
import { createTestWrapper } from "../../../test/utils";
import { useBookRowTexts } from "./useBookRowTexts";

describe("useBookRowTexts", () => {
  const texts = (overrides: Partial<BookWithState>) =>
    renderHook(() => useBookRowTexts(createMockBookWithState(overrides)), {
      wrapper: createTestWrapper(),
    }).result.current;

  it.each([
    {
      name: "a page",
      book: { lastReadPageIndex: 12, totalPages: 200 },
      position: "page 13 of 200",
    },
    { name: "a share", book: { progress: 0.426, totalPages: 0 }, position: "42% read" },
    { name: "no position", book: { lastReadPageIndex: null }, position: null },
  ])("tells the position: $name", ({ book, position }) => {
    expect(texts(book).position).toBe(position);
  });

  it("tells when the book was last opened, in local time", () => {
    const at = new Date(2026, 11, 28, 9, 21);
    expect(texts({ lastOpenedAt: at.toISOString() }).lastOpened).toBe(
      `Last opened: ${at.toLocaleString("en-US")}`,
    );
  });

  it("shows a time it cannot read as it is stored", () => {
    expect(texts({ lastOpenedAt: "not-a-date" }).lastOpened).toBe("Last opened: not-a-date");
  });

  it("tells no time for a book that was never opened", () => {
    expect(texts({ lastOpenedAt: null }).lastOpened).toBeNull();
  });
});
