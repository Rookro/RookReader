import { describe, expect, it } from "vitest";
import {
  checkSettingsSection,
  checkShortcutsTable,
  extractNpmScripts,
  extractRepoPaths,
} from "./wiki-checks";

describe("extractRepoPaths", () => {
  it("returns prefixed paths from code spans and strips trailing slashes", () => {
    const md = "See `src/store/store.ts` and `src-tauri/src/page/`.\nNot `page/cache.rs`.";
    expect(extractRepoPaths(md)).toEqual([
      { line: 1, path: "src/store/store.ts" },
      { line: 1, path: "src-tauri/src/page" },
    ]);
  });

  it("ignores placeholders and globs", () => {
    expect(extractRepoPaths("`src/features/<Feature>/` `src/bindings/*Commands.ts`")).toEqual([]);
  });
});

describe("extractNpmScripts", () => {
  it("finds every npm run invocation with its line", () => {
    expect(extractNpmScripts("Run `npm run check`.\n`npm run gen:bindings:check`")).toEqual([
      { line: 1, script: "check" },
      { line: 2, script: "gen:bindings:check" },
    ]);
  });
});

describe("checkSettingsSection", () => {
  const enUs = {
    settings: {
      general: { "tab-name": "General", theme: { title: "Theme" } },
      rendering: {
        "tab-name": "Rendering & Performance",
        cache: { "preload-page-count": { title: "Preload page count" } },
      },
    },
  };
  const defaults = { reader: { comic: { cache: { preloadPageCount: 10 } } } };
  const page = (body: string) =>
    `## Basic\n\n## Settings & Customization\n${body}\n## Next\n- **Not checked**`;

  it("accepts known tabs, labels and defaults", () => {
    const md = page(
      "### General\n- **Theme**: x\n### Rendering & Performance\n- **Preload page count** (default 10).",
    );
    expect(checkSettingsSection(md, enUs, defaults)).toEqual([]);
  });

  it("reports an unknown tab, an unknown label and a wrong default", () => {
    const md = page("### Rendering\n- **Colour**: x\n- **Preload page count** (default 5).");
    expect(checkSettingsSection(md, enUs, defaults).map((f) => f.message)).toEqual([
      'unknown settings tab "Rendering"',
      '"Colour" is not a settings string in en-US.json',
      '"Preload page count" says default 5 but reader.comic.cache.preloadPageCount is 10',
    ]);
  });

  it("only checks the Settings section", () => {
    expect(checkSettingsSection(page("### General"), enUs, defaults)).toEqual([]);
  });

  it("reports a missing Settings section", () => {
    expect(checkSettingsSection("## Basic", enUs, defaults)).toEqual([
      { line: 1, message: 'missing "## Settings & Customization" section' },
    ]);
  });
});

describe("checkShortcutsTable", () => {
  const defaults = {
    reader: {
      nextPage: ["Space", "PageDown"],
      pageLeft: ["ArrowLeft"],
      toggleLoupe: ["MouseMiddle"],
    },
    sidePane: { returnToReader: ["Escape"], nextSidePanel: ["Ctrl+Tab"], fileNavigatorHome: [] },
    global: { nextArea: ["F6"], previousArea: ["Shift+F6"], openSettings: ["Ctrl+,"] },
    bookshelf: { focusSearch: ["Ctrl+F"] },
  };
  const table = (keyboard: string[]) =>
    [
      "## Basic",
      "### Keyboard Shortcuts & Controls",
      "| Action | Mouse | Keyboard |",
      "| :--- | :--- | :--- |",
      ...keyboard.map((cell) => `| **Row** | — | ${cell} |`),
      "",
      "### Next",
      "| **Other** | — | `Q` |",
    ].join("\n");
  const full = [
    "`Left Arrow`, `Space`, `Page Down`",
    "`F6` / `Shift+F6`, or `Esc`",
    "`Ctrl+Tab`, `Ctrl+,`",
  ];

  it("passes when the table equals the defaults", () => {
    expect(checkShortcutsTable(table(full), defaults)).toEqual([]);
  });

  it("reports a missing default", () => {
    const md = table(["`Left Arrow`, `Space`, `Page Down`", "`F6`, `Esc`", "`Ctrl+Tab`, `Ctrl+,`"]);
    expect(checkShortcutsTable(md, defaults).map((f) => f.message)).toEqual([
      "default shortcut Shift+F6 is not in the table",
    ]);
  });

  it("reports an extra key with its line", () => {
    const findings = checkShortcutsTable(table([...full, "`X`"]), defaults);
    expect(findings).toEqual([{ line: 8, message: "`X` in the table is not a default shortcut" }]);
  });

  it("ignores mouse defaults and unbound commands", () => {
    const mouseOnly = {
      reader: { historyBack: ["MouseBack"], toggleLoupe: ["MouseMiddle"] },
      sidePane: { fileNavigatorHome: [] },
      global: { openSettings: ["Ctrl+,"], nextArea: ["MouseForward"] },
    };
    expect(checkShortcutsTable(table(["`Ctrl+,`"]), mouseOnly)).toEqual([]);
  });

  it("maps Left Arrow, Esc and Page Down", () => {
    const md = table([
      "`Left Arrow` `Esc` `Page Down` `Space` `F6` `Shift+F6` `Ctrl+Tab` `Ctrl+,`",
    ]);
    expect(checkShortcutsTable(md, defaults)).toEqual([]);
  });

  it("reports a missing section", () => {
    expect(checkShortcutsTable("## Basic", defaults)).toEqual([
      { line: 1, message: 'missing "### Keyboard Shortcuts & Controls" section' },
    ]);
  });
});
