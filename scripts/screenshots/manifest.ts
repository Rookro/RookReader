/** Supported screenshot capture locale keys. */
export type CaptureLang = "en" | "ja";

/** Ordered list of locales captured by `npm run screenshots`. */
export const CAPTURE_LANGS: readonly CaptureLang[] = ["en", "ja"];

/** Specification for a temporary sample CBZ book packed from checked-in WebP assets. */
export interface BookSpec {
  readonly filename: string;
  readonly cover: string;
  readonly pages: number;
}

/** Book manifests used to assemble temporary CBZ archives for each locale. */
export const LIBRARY_SPECS: Readonly<Record<CaptureLang, readonly BookSpec[]>> = {
  en: [
    { filename: "Clockwork Harbor Vol. 1.cbz", cover: "clockwork-harbor-v1.webp", pages: 10 },
    { filename: "Clockwork Harbor Vol. 2.cbz", cover: "clockwork-harbor-v2.webp", pages: 8 },
    { filename: "Clockwork Harbor Vol. 3.cbz", cover: "clockwork-harbor-v3.webp", pages: 8 },
    { filename: "Starlight Express.cbz", cover: "starlight-express.webp", pages: 10 },
    { filename: "Forest of Lanterns.cbz", cover: "forest-of-lanterns.webp", pages: 8 },
    { filename: "Glass Observatory.cbz", cover: "glass-observatory.webp", pages: 8 },
  ],
  ja: [
    { filename: "時計仕掛けの港 第1巻.cbz", cover: "clockwork-harbor-v1.webp", pages: 10 },
    { filename: "時計仕掛けの港 第2巻.cbz", cover: "clockwork-harbor-v2.webp", pages: 8 },
    { filename: "時計仕掛けの港 第3巻.cbz", cover: "clockwork-harbor-v3.webp", pages: 8 },
    { filename: "星屑急行.cbz", cover: "starlight-express.webp", pages: 10 },
    { filename: "ランタンの森.cbz", cover: "forest-of-lanterns.webp", pages: 8 },
    { filename: "硝子の天文台.cbz", cover: "glass-observatory.webp", pages: 8 },
  ],
};

/**
 * Resolves and validates the `CAPTURE_LANG` environment variable.
 *
 * Defaults unset or empty values to `"en"` and throws on any unrecognized value.
 *
 * @param raw - Raw value read from `process.env.CAPTURE_LANG`.
 * @returns Validated capture locale key.
 */
export function resolveCaptureLang(raw: string | undefined): CaptureLang {
  if (!raw) {
    return "en";
  }
  if (raw === "en" || raw === "ja") {
    return raw;
  }
  throw new Error(
    `Unsupported CAPTURE_LANG "${raw}". Expected one of: ${CAPTURE_LANGS.join(", ")}.`,
  );
}
