import { promises as fs } from "node:fs";
import * as path from "node:path";
import { buildReleaseBody, extractVersionSection } from "./release-body";

/**
 * Reads the current version from tauri.conf.json or package.json as a fallback.
 * @param cwd Current working directory.
 * @returns The version string.
 */
async function getProjectVersion(cwd: string): Promise<string> {
  const tauriConfigPath = path.join(cwd, "src-tauri", "tauri.conf.json");

  try {
    const content = await fs.readFile(tauriConfigPath, "utf-8");
    const config = JSON.parse(content);

    if (typeof config.version === "string" && config.version) {
      return config.version;
    }
  } catch (error) {
    console.error("[Error] Could not find version in tauri.conf.json", error);
  }

  // Fallback to package.json if tauri.conf.json is missing or doesn't have a version
  try {
    const pkgPath = path.join(cwd, "package.json");
    const pkgContent = await fs.readFile(pkgPath, "utf-8");
    const pkg = JSON.parse(pkgContent);
    if (!pkg.version) throw new Error("No version in package.json");
    return pkg.version;
  } catch (error) {
    console.error("[Error] Could not find version in package.json", error);
    process.exit(1);
  }
}

async function main(): Promise<void> {
  const cwd = process.cwd();
  const version = await getProjectVersion(cwd);
  console.log(`[Info] Auto-detected version: ${version}`);

  const enFilePath = path.join(cwd, "CHANGELOG.md");
  const jaFilePath = path.join(cwd, "docs/ja_JP/CHANGELOG.md");

  const [enChangelog, jaChangelog] = await Promise.all([
    fs.readFile(enFilePath, "utf-8"),
    fs.readFile(jaFilePath, "utf-8"),
  ]);
  const releaseBody = buildReleaseBody(
    version,
    extractVersionSection(enChangelog, version),
    extractVersionSection(jaChangelog, version),
  );

  const githubOutput = process.env.GITHUB_OUTPUT;
  if (githubOutput) {
    const delimiter = `EOF_RELEASE_BODY_${Date.now()}`;
    const outputContent = `RELEASE_BODY<<${delimiter}\n${releaseBody}\n${delimiter}\n`;

    await fs.appendFile(githubOutput, outputContent, "utf-8");
    console.log("[Info] Successfully wrote RELEASE_BODY to GITHUB_OUTPUT");
  } else {
    console.log("[Warning] GITHUB_OUTPUT environment variable not found (Skipping CI output)");
  }

  console.log(`Successfully generated release body for ${version}`);
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
