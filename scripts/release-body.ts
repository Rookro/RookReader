/**
 * Extracts one version's section from a changelog.
 * @param changelog The changelog's text, with LF or CRLF line endings.
 * @param version The version to extract (e.g. '2.0.2' or 'v2.0.2').
 * @returns The trimmed text between the version's `## [x.y.z]` header and the next `## [` header,
 * or an empty string when the version has no section.
 */
export function extractVersionSection(changelog: string, version: string): string {
  const versionHeader = `## [${version.replace(/^v/, "")}]`;
  let isCapturing = false;
  const capturedLines: string[] = [];

  for (const line of changelog.split(/\r?\n/)) {
    if (line.startsWith("## [")) {
      if (isCapturing) {
        break;
      }
      if (line.startsWith(versionHeader)) {
        isCapturing = true;
        continue;
      }
    }
    if (isCapturing) {
      capturedLines.push(line);
    }
  }

  return capturedLines.join("\n").trim();
}

/**
 * Builds the bilingual release body.
 * @param version The version being released, for error messages.
 * @param en The English changelog section.
 * @param ja The Japanese changelog section.
 * @returns The release body with an English and a Japanese part.
 * @throws Error when either section is empty, so a release never ships a one-language body.
 */
export function buildReleaseBody(version: string, en: string, ja: string): string {
  if (!en.trim()) {
    throw new Error(`CHANGELOG.md has no entries for version ${version}`);
  }
  if (!ja.trim()) {
    throw new Error(`docs/ja_JP/CHANGELOG.md has no entries for version ${version}`);
  }
  return ["## English", "", en, "", "---", "", "## 日本語", "", ja].join("\n");
}
