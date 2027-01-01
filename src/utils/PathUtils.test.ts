import { isAbsolute, join, sep } from "@tauri-apps/api/path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fileName, isDirectlyInFolder, toFullPath } from "./PathUtils";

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

describe("isDirectlyInFolder", () => {
  it.each([
    ["C:\\books\\A\\01.zip", "C:\\books\\A", true],
    ["C:\\books\\A\\01.zip", "C:\\books\\B", false],
    ["C:\\books\\A\\01.zip", "C:\\books", false],
    ["C:\\books\\A\\01.zip", "D:\\books\\A", false],
    ["C:\\books\\A\\01.zip", "C:\\books\\A\\", true],
    ["C:/books/A/01.zip", "c:\\Books\\a", true],
    ["C:\\01.zip", "C:\\", true],
    ["\\\\server\\share\\01.zip", "\\\\server\\share\\", true],
    ["\\\\server\\share\\01.zip", "//SERVER/share", true],
    ["\\\\server\\share\\01.zip", "\\\\server\\other", false],
    ["C:\\books\\comic.zip\\ch1", "C:\\books\\comic.zip", true],
    ["C:\\books\\A\\01.zip", "C:\\books\\.\\A\\.", true],
    ["C:\\", "C:\\", false],
  ])("with the Windows separator, %s in %s → %s", (path, folder, expected) => {
    expect(isDirectlyInFolder(path, folder, "\\")).toBe(expected);
  });

  it.each([
    ["/books/A/01.zip", "/books/A", true],
    ["/books/A/01.zip", "/books/B", false],
    ["/books/A/01.zip", "/books/A/", true],
    ["/books/A/01.zip", "/books/a", false],
    ["/01.zip", "/", true],
    ["/books/a\\b/01.zip", "/books/a/b", false],
    ["/books/./A/01.zip", "/books/A", true],
    ["/", "/", false],
  ])("with the / separator, %s in %s → %s", (path, folder, expected) => {
    expect(isDirectlyInFolder(path, folder, "/")).toBe(expected);
  });

  it("uses the platform's separator by default", () => {
    expect(isDirectlyInFolder("/books/A/01.zip", "/books/a")).toBe(false);

    vi.mocked(sep).mockReturnValueOnce("\\");
    expect(isDirectlyInFolder("/books/A/01.zip", "/books/a")).toBe(true);
  });
});

describe("toFullPath", () => {
  describe("on Windows", () => {
    beforeEach(() => {
      vi.mocked(sep).mockReturnValue("\\");
      vi.mocked(isAbsolute).mockResolvedValue(true);
      vi.mocked(join).mockImplementation(async (path) => path);
    });

    afterEach(() => {
      vi.mocked(sep).mockReset();
      vi.mocked(isAbsolute).mockReset();
      vi.mocked(join).mockReset();
    });

    it.each([
      ["C:\\books\\a.zip", "C:\\books\\a.zip"],
      ["C:/books/a.zip", "C:\\books\\a.zip"],
      ["//server/share/a.zip", "\\\\server\\share\\a.zip"],
      ["c:\\books", "C:\\books"],
      ['"C:\\books\\a.zip"', "C:\\books\\a.zip"],
      [' "C:\\books\\a.zip" ', "C:\\books\\a.zip"],
      ['"C:\\books', '"C:\\books'],
    ])("tidies %s to %s", async (input, expected) => {
      await expect(toFullPath(input)).resolves.toBe(expected);
    });

    it("asks about a bare drive as its root", async () => {
      await toFullPath("C:");
      expect(isAbsolute).toHaveBeenLastCalledWith("C:\\");
    });

    it("answers with what join makes of the path", async () => {
      vi.mocked(join).mockResolvedValue("C:\\a.zip");
      await expect(toFullPath("C:\\b\\..\\a.zip")).resolves.toBe("C:\\a.zip");
    });
  });

  it("keeps a backslash and the letter case with the / separator", async () => {
    await expect(toFullPath("/c:/a\\b")).resolves.toBe("/c:/a\\b");
  });

  it.each(["books/a.zip", "../a.zip", "~/books", "", "  ", '""'])("refuses %j", async (input) => {
    await expect(toFullPath(input)).resolves.toBeNull();
  });
});
