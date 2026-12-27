import { describe, expect, it } from "vitest";
import { createMockDirEntry } from "../../../test/factories";
import { entryKind } from "./entryKind";

describe("entryKind", () => {
  it.each([
    ["a.zip", "archive"],
    ["a.cbz", "archive"],
    ["a.rar", "archive"],
    ["a.CBR", "archive"],
    ["a.pdf", "pdf"],
    ["a.PDF", "pdf"],
    ["a.epub", "epub"],
    ["a.EPUB", "epub"],
    ["a.txt", "other"],
    ["pdf", "other"],
  ])("tells the kind of the file %s", (name, kind) => {
    expect(entryKind(createMockDirEntry({ name, isDirectory: false }))).toBe(kind);
  });

  it.each(["a.zip", "a.pdf", "a"])("tells that a folder named %s is a folder", (name) => {
    expect(entryKind(createMockDirEntry({ name, isDirectory: true }))).toBe("folder");
  });
});
