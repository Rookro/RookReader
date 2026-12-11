import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { configure, Uint8ArrayReader, Uint8ArrayWriter, ZipWriter } from "@zip.js/zip.js";
import { CAPTURE_LANGS, LIBRARY_SPECS } from "./manifest";

const scriptsDir = import.meta.dirname;
const repoRoot = path.resolve(scriptsDir, "..", "..");
const assetsRoot = path.join(scriptsDir, "assets");
const skipBuild = process.argv.includes("--skip-build");
const appBinary = path.join(repoRoot, "src-tauri", "target", "release", "rook-reader");

/**
 * Packs a cover image and alternating manga spread pages into an uncompressed `.cbz` archive.
 *
 * @param outPath - Destination `.cbz` path.
 * @param coverBytes - Cover image bytes (`001.webp`).
 * @param page2Bytes - Odd-index page bytes (right page in RTL spread).
 * @param page3Bytes - Even-index page bytes (left page in RTL spread).
 * @param totalPages - Total page count including the cover.
 */
async function writeCbz(
  outPath: string,
  coverBytes: Uint8Array,
  page2Bytes: Uint8Array,
  page3Bytes: Uint8Array,
  totalPages: number,
): Promise<void> {
  const writer = new ZipWriter(new Uint8ArrayWriter());
  await writer.add("001.webp", new Uint8ArrayReader(coverBytes), { level: 0 });
  for (let i = 2; i <= totalPages; i++) {
    const entryName = `${String(i).padStart(3, "0")}.webp`;
    const bytes = i % 2 === 0 ? page2Bytes : page3Bytes;
    await writer.add(entryName, new Uint8ArrayReader(bytes), { level: 0 });
  }
  writeFileSync(outPath, await writer.close());
}

/**
 * Generates temporary EN and JA CBZ libraries from the checked-in WebP assets.
 *
 * @param tmpRoot - Temporary root directory.
 */
async function buildTempLibraries(tmpRoot: string): Promise<void> {
  configure({ useWebWorkers: false });
  for (const lang of CAPTURE_LANGS) {
    const books = LIBRARY_SPECS[lang];
    const langAssetsDir = path.join(assetsRoot, lang);
    const outDir = path.join(tmpRoot, lang);
    mkdirSync(outDir, { recursive: true });

    const page2 = new Uint8Array(readFileSync(path.join(langAssetsDir, "manga-page-2.webp")));
    const page3 = new Uint8Array(readFileSync(path.join(langAssetsDir, "manga-page-3.webp")));
    for (const book of books) {
      const cover = new Uint8Array(readFileSync(path.join(langAssetsDir, book.cover)));
      await writeCbz(path.join(outDir, book.filename), cover, page2, page3, book.pages);
    }
  }
}

/**
 * Runs a command synchronously and throws if it fails so `finally` cleanup still runs.
 *
 * @param command - Executable name.
 * @param args - Command arguments.
 * @param env - Environment variables.
 */
function runOrThrow(command: string, args: string[], env: NodeJS.ProcessEnv): void {
  const res = spawnSync(command, args, {
    cwd: repoRoot,
    stdio: "inherit",
    env,
  });
  if (res.error) {
    throw new Error(`Failed to spawn ${command}: ${res.error.message}`);
  }
  if (res.status !== 0) {
    throw new Error(`${command} ${args.join(" ")} exited with code ${res.status ?? 1}`);
  }
}

/** Returns whether a live Wayland socket or X11 display is available. */
function hasLiveDisplay(): boolean {
  if (process.env.DISPLAY) return true;
  if (process.env.WAYLAND_DISPLAY) {
    const runtimeDir = process.env.XDG_RUNTIME_DIR || "/tmp";
    const socketPath = path.isAbsolute(process.env.WAYLAND_DISPLAY)
      ? process.env.WAYLAND_DISPLAY
      : path.join(runtimeDir, process.env.WAYLAND_DISPLAY);
    return existsSync(socketPath);
  }
  return false;
}

/** Returns whether `xvfb-run` is available for headless Linux capture. */
function hasXvfb(): boolean {
  const res = spawnSync("xvfb-run", ["--help"], { stdio: "ignore" });
  return !res.error && res.status === 0;
}

async function main(): Promise<void> {
  if (os.platform() !== "linux") {
    throw new Error(
      "Screenshot capture is only supported on Linux (host or DevContainer) due to XDG/window-size isolation.",
    );
  }

  const liveDisplay = hasLiveDisplay();
  const useXvfb = !liveDisplay;
  if (useXvfb && !hasXvfb()) {
    throw new Error(
      "No active DISPLAY or Wayland socket found, and `xvfb-run` is not installed. Run inside a desktop session or install xvfb.",
    );
  }

  if (!skipBuild) {
    const e2eConfig = path.join(repoRoot, "src-tauri", "tauri.conf.e2e.json");
    runOrThrow(
      "npm",
      [
        "run",
        "tauri",
        "build",
        "--",
        "--no-bundle",
        "--features",
        "e2e-test",
        "--config",
        e2eConfig,
      ],
      { ...process.env, VITE_E2E: "true", SQLX_OFFLINE: "true" },
    );
  } else if (!existsSync(appBinary)) {
    throw new Error(`--skip-build was set, but ${appBinary} does not exist.`);
  }

  const tmpRoot = mkdtempSync(path.join(os.tmpdir(), "rookreader-screenshots-"));
  try {
    await buildTempLibraries(tmpRoot);

    const wdioConfig = path.join(scriptsDir, "wdio.conf.ts");
    for (const lang of CAPTURE_LANGS) {
      const env: NodeJS.ProcessEnv = {
        ...process.env,
        CAPTURE_LANG: lang,
        CAPTURE_TMP_DIR: tmpRoot,
      };
      if (useXvfb) {
        // Clear inactive WAYLAND_DISPLAY (e.g. DevContainer containerEnv) so GTK uses Xvfb's DISPLAY.
        delete env.WAYLAND_DISPLAY;
        runOrThrow("xvfb-run", ["--auto-servernum", "--", "npx", "wdio", "run", wdioConfig], env);
      } else {
        runOrThrow("npx", ["wdio", "run", wdioConfig], env);
      }
    }
  } finally {
    rmSync(tmpRoot, { recursive: true, force: true });
  }
}

main().catch((err: unknown) => {
  console.error(`[Error] ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
