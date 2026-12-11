import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CAPTURE_LANGS, LIBRARY_SPECS, resolveCaptureLang } from "./manifest";

const assetsRoot = path.join(import.meta.dirname, "assets");

describe("resolveCaptureLang", () => {
  it("defaults undefined and empty values to en", () => {
    expect(resolveCaptureLang(undefined)).toBe("en");
    expect(resolveCaptureLang("")).toBe("en");
  });

  it("accepts en and ja", () => {
    expect(resolveCaptureLang("en")).toBe("en");
    expect(resolveCaptureLang("ja")).toBe("ja");
  });

  it("throws on unsupported language values", () => {
    expect(() => resolveCaptureLang("fr")).toThrow(/fr/);
    expect(() => resolveCaptureLang("EN")).toThrow(/EN/);
  });
});

describe("LIBRARY_SPECS", () => {
  it("defines en and ja locales", () => {
    expect(CAPTURE_LANGS).toEqual(["en", "ja"]);
  });

  it("lists six valid CBZ books per locale with existing cover and spread assets", () => {
    for (const lang of CAPTURE_LANGS) {
      const books = LIBRARY_SPECS[lang];
      expect(books).toHaveLength(6);

      const langAssetsDir = path.join(assetsRoot, lang);
      expect(existsSync(path.join(langAssetsDir, "manga-page-2.webp"))).toBe(true);
      expect(existsSync(path.join(langAssetsDir, "manga-page-3.webp"))).toBe(true);

      for (const book of books) {
        expect(book.filename.endsWith(".cbz")).toBe(true);
        expect(book.pages).toBeGreaterThanOrEqual(2);
        expect(existsSync(path.join(langAssetsDir, book.cover))).toBe(true);
      }
    }
  });
});
