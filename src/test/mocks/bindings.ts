import { vi } from "vitest";
import type { Api } from "../../bindings/api";

vi.mock("../../bindings/api", async () => {
  const { commands } =
    await vi.importActual<typeof import("../../bindings/bindings")>("../../bindings/bindings");
  const { api: actualApi } =
    await vi.importActual<typeof import("../../bindings/api")>("../../bindings/api");
  const actual = actualApi as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>;
  // Settings tests fake the backend at `invoke` (`mockSettingsCommands`), so these reach it.
  const passThrough = new Set<string>(["getSettings", "setSettings"]);
  // What a command resolves to when an empty list does not suit.
  const defaultResults = {
    registerBooks: () => ({ bookIds: [], alreadyPresent: 0, failures: [] }),
    openBook: () => ({
      entries: [],
      isDirectory: false,
      isNovel: false,
      hasPreviews: false,
      book: null,
      recordError: null,
      historyEpoch: 0,
    }),
    clearAllReadingHistory: () => 0,
    getFonts: () => ["Arial", "Times New Roman"],
    getLatestReadBook: () => null,
    canInstallUpdates: () => true,
    claimUpdatePrompt: () => true,
    settingsFileProblem: () => null,
    getNovelEntrySizes: () => ({}),
  } satisfies { [K in keyof Api]?: () => Awaited<ReturnType<Api[K]>> };
  const defaults: Partial<Record<string, () => unknown>> = defaultResults;
  const api = Object.fromEntries(
    Object.keys(commands).map((name) => [
      name,
      passThrough.has(name)
        ? vi.fn(actual[name])
        : vi.fn(() => Promise.resolve(name in defaults ? defaults[name]?.() : [])),
    ]),
  );
  return { api };
});

vi.mock("../../bindings/binaryApi", () => ({
  getImage: vi.fn(() => Promise.resolve(new ArrayBuffer(0))),
  getImageMagnified: vi.fn(() => Promise.resolve(new ArrayBuffer(0))),
  getImagePreview: vi.fn(() => Promise.resolve(new ArrayBuffer(0))),
  // Never settles: an empty answer means "ask again later", which would start a timer.
  getPageThumbnail: vi.fn(() => new Promise<ArrayBuffer>(() => {})),
  readNovelEntry: vi.fn(() => Promise.resolve(new ArrayBuffer(0))),
  getEntriesInDir: vi.fn(() => Promise.resolve(new ArrayBuffer(0))),
}));
