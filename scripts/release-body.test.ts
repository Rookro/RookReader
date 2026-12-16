import { describe, expect, it } from "vitest";
import { buildReleaseBody, extractVersionSection } from "./release-body";

const CHANGELOG = [
  "# Changelog",
  "",
  "## [Unreleased]",
  "",
  "* next",
  "",
  "## [2.8.1] - 2026-12-20",
  "",
  "### Fixed",
  "",
  "* fix (#1)",
  "",
  "## [2.8.0] - 2026-12-11",
  "",
  "* old",
  "",
].join("\n");
const SECTION = "### Fixed\n\n* fix (#1)";

describe("extractVersionSection", () => {
  it("returns the section up to the next version", () =>
    expect(extractVersionSection(CHANGELOG, "2.8.1")).toBe(SECTION));
  it("accepts a leading v", () => expect(extractVersionSection(CHANGELOG, "v2.8.1")).toBe(SECTION));
  it("reads CRLF line endings without keeping carriage returns", () =>
    expect(extractVersionSection(CHANGELOG.replaceAll("\n", "\r\n"), "2.8.1")).toBe(SECTION));
  it("returns an empty string for a version without a section", () =>
    expect(extractVersionSection(CHANGELOG, "2.7.0")).toBe(""));
  it("does not match a longer version", () =>
    expect(extractVersionSection(CHANGELOG, "2.8")).toBe(""));
  it("returns an empty string for a header without entries", () =>
    expect(extractVersionSection("## [2.8.1]\n\n## [2.8.0]\n\n* old\n", "2.8.1")).toBe(""));
});

describe("buildReleaseBody", () => {
  it("joins both languages", () =>
    expect(buildReleaseBody("2.8.1", "* en", "* ja")).toBe(
      "## English\n\n* en\n\n---\n\n## 日本語\n\n* ja",
    ));
  it("throws when the English section is missing", () =>
    expect(() => buildReleaseBody("2.8.1", "", "* ja")).toThrow(
      "CHANGELOG.md has no entries for version 2.8.1",
    ));
  it("throws when the Japanese section is missing", () =>
    expect(() => buildReleaseBody("2.8.1", "* en", "")).toThrow(
      "docs/ja_JP/CHANGELOG.md has no entries for version 2.8.1",
    ));
  it("throws when a section is only whitespace", () =>
    expect(() => buildReleaseBody("2.8.1", "* en", " \n")).toThrow(
      "docs/ja_JP/CHANGELOG.md has no entries for version 2.8.1",
    ));
});
