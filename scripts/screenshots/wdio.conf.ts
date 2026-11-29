import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { TauriCapabilities } from "@wdio/tauri-service";
import type { AppSettings_Deserialize } from "../../src/bindings/bindings";
import { resolveCaptureLang } from "./manifest";

const lang = resolveCaptureLang(process.env.CAPTURE_LANG);
const tmpRoot = process.env.CAPTURE_TMP_DIR;
if (!tmpRoot) {
  throw new Error("CAPTURE_TMP_DIR must be set (run via `npm run screenshots`).");
}

const scriptsDir = import.meta.dirname;
const repoRoot = path.resolve(scriptsDir, "..", "..");
const appBinary = path.join(repoRoot, "src-tauri", "target", "release", "rook-reader");

const xdgBase = path.join(tmpRoot, `xdg-${lang}`);
const xdgData = path.join(xdgBase, "data");
const xdgConfig = path.join(xdgBase, "config");
const xdgCache = path.join(xdgBase, "cache");
const dataDir = path.join(xdgData, "io.github.rookro.rookreader");
const libDir = path.join(tmpRoot, lang);

const settings: AppSettings_Deserialize = {
  general: { theme: "dark" },
  startup: {
    initialView: "reader",
    restoreLastBook: false,
    checkUpdateOnStartup: false,
  },
  fileNavigator: {
    homeDirectory: libDir,
    watchDirectoryChanges: false,
  },
  reader: {
    comic: {
      enableSpread: true,
      showCoverAsSinglePage: true,
    },
  },
};

// Guard setup on WDIO_WORKER_ID: workers re-import this config while the spawned app is running.
if (!process.env.WDIO_WORKER_ID) {
  rmSync(xdgBase, { recursive: true, force: true });
  mkdirSync(dataDir, { recursive: true });
  mkdirSync(xdgConfig, { recursive: true });
  mkdirSync(xdgCache, { recursive: true });
  mkdirSync(path.join(repoRoot, "docs", "images", "ja_JP"), { recursive: true });

  writeFileSync(
    path.join(dataDir, "window-size.json"),
    JSON.stringify({ main: { width: 1280, height: 800 } }, null, 2),
  );

  writeFileSync(path.join(dataDir, "rook-reader_settings.json"), JSON.stringify(settings, null, 2));
}

/** WebdriverIO configuration for isolated documentation screenshot capture. */
export const config: Omit<WebdriverIO.Config, "capabilities"> & {
  capabilities: TauriCapabilities[];
} = {
  runner: "local",
  tsConfigPath: path.join(repoRoot, "tsconfig.json"),
  specs: [path.join(scriptsDir, "spec.ts")],
  maxInstances: 1,
  capabilities: [
    {
      browserName: "tauri",
      "wdio:enforceWebDriverClassic": true,
      "tauri:options": {
        application: appBinary,
      },
      "wdio:tauriServiceOptions": {
        appBinaryPath: appBinary,
        env: {
          XDG_DATA_HOME: xdgData,
          XDG_CONFIG_HOME: xdgConfig,
          XDG_CACHE_HOME: xdgCache,
          ROOKREADER_DATA_DIR: dataDir,
        },
      },
    },
  ],
  services: [
    [
      "@wdio/tauri-service",
      {
        driverProvider: "embedded",
        appBinaryPath: appBinary,
        startTimeout: 60000,
        statusPollTimeout: 8000,
      },
    ],
  ],
  reporters: ["spec"],
  framework: "mocha",
  mochaOpts: {
    ui: "bdd",
    timeout: 120000,
  },
};
