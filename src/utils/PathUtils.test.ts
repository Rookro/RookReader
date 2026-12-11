import { sep } from "@tauri-apps/api/path";
import { describe, expect, it, vi } from "vitest";
import { fileName } from "./PathUtils";

describe("fileName", () => {
  it.each([
    ["C:\\books\\a.zip", "a.zip"],
    ["C:/books/a.zip", "a.zip"],
    ["C:\\books/sub\\a.zip", "a.zip"],
    ["C:\\books\\sub\\", "sub"],
    ["C:\\books\\sub\\.", "sub"],
    ["C:\\books\\..", null],
    ["C:\\books\\comic.zip\\ch1", "ch1"],
    ["C:book.zip", "book.zip"],
    ["C:", null],
    ["C:\\", null],
    ["C:/", null],
    ["\\\\server\\share", null],
    ["\\\\server\\share\\", null],
    ["//server/share", null],
    ["\\\\server\\share\\a.zip", "a.zip"],
    ["//server/share/a.zip", "a.zip"],
    ["\\\\server", "server"],
    ["\\\\server\\\\share", "share"],
    ["\\\\server\\share\\.", null],
    ["\\\\", null],
    ["///a/b.zip", "b.zip"],
    ["\\\\\\a\\b.zip", "b.zip"],
    ["\\\\?\\C:\\", null],
    ["\\\\?\\C:", null],
    ["\\\\?\\C:\\books\\a.zip", "a.zip"],
    ["\\\\?\\C:foo", null],
    ["\\\\?\\UNC\\server\\share\\", null],
    ["\\\\?\\UNC\\server\\share\\a.zip", "a.zip"],
    ["\\\\?\\UNC\\server", null],
    ["\\\\.\\COM1", null],
    ["\\\\.\\C:\\", null],
    ["//./COM1", null],
    ["//.//COM1", "COM1"],
    ["\\\\.\\C:\\a.zip", "a.zip"],
    ["\\\\?\\C:\\a\\.", null],
    ["\\\\?\\C:\\a\\..", null],
    ["\\\\?\\C:\\a/b", "a/b"],
    ["", null],
    ["\\", null],
  ])("with the Windows separator, %s → %s", (path, expected) => {
    expect(fileName(path, "\\")).toBe(expected);
  });

  it.each([
    ["/books/a.zip", "a.zip"],
    ["/books/sub/", "sub"],
    ["/books/sub/.", "sub"],
    ["/books/..", null],
    ["/books/a\\b.zip", "a\\b.zip"],
    ["/books/comic.zip/ch1", "ch1"],
    ["C:", "C:"],
    ["\\\\server\\share", "\\\\server\\share"],
    ["/", null],
    ["", null],
    [".", null],
  ])("with the / separator, %s → %s", (path, expected) => {
    expect(fileName(path, "/")).toBe(expected);
  });

  it("uses the platform's separator by default", () => {
    expect(fileName("/books/a\\b.zip")).toBe("a\\b.zip");

    vi.mocked(sep).mockReturnValueOnce("\\");
    expect(fileName("/books/a\\b.zip")).toBe("b.zip");
  });
});
