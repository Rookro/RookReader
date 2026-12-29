import type { TFunction } from "i18next";
import type { ShortcutScope } from "../../../../types/AppSettings";
import type { CommandOf, ShortcutRef } from "../../../Shortcuts/shortcuts";

/**
 * A command's label, such as "Next page".
 *
 * @param t - The translation function.
 * @param command - The command's name; names are unique across scopes.
 * @returns The localised label.
 */
export const commandLabel = (t: TFunction, command: ShortcutRef["command"]): string =>
  t(`settings.shortcuts.commands.${command}`);

/** A heading of the Shortcuts tab and the commands listed under it, all of one scope. */
export type ShortcutGroup = {
  [S in ShortcutScope]: {
    id: "pageTurning" | S;
    scope: S;
    commands: readonly CommandOf<S>[];
  };
}[ShortcutScope];

/** The Shortcuts tab's headings, in order. */
export const SHORTCUT_GROUPS: readonly ShortcutGroup[] = [
  {
    id: "pageTurning",
    scope: "reader",
    commands: [
      "pageLeft",
      "pageRight",
      "nextPage",
      "previousPage",
      "firstPage",
      "lastPage",
      "nextBook",
      "previousBook",
    ],
  },
  {
    id: "reader",
    scope: "reader",
    commands: [
      "toggleSpread",
      "shiftSpread",
      "toggleDirection",
      "toggleBookmark",
      "toggleSidePane",
      "historyBack",
      "historyForward",
      "toggleLoupe",
    ],
  },
  {
    id: "sidePane",
    scope: "sidePane",
    commands: [
      "returnToReader",
      "nextSidePanel",
      "previousSidePanel",
      "fileNavigatorParentFolder",
      "fileNavigatorHome",
      "fileNavigatorBack",
      "fileNavigatorForward",
      "fileNavigatorRefresh",
      "fileNavigatorFocusPath",
    ],
  },
  { id: "bookshelf", scope: "bookshelf", commands: ["focusSearch", "goToReadingBook"] },
  {
    id: "global",
    scope: "global",
    commands: [
      "toggleReaderBookshelf",
      "openSettings",
      "toggleFullscreen",
      "nextArea",
      "previousArea",
    ],
  },
  {
    id: "settingsWindow",
    scope: "settingsWindow",
    commands: ["nextTab", "previousTab", "close", "closeNow"],
  },
];

// Every command is listed under a heading; the scope is the fallback the types require.
const groupOf = (ref: ShortcutRef): ShortcutGroup["id"] =>
  SHORTCUT_GROUPS.find(
    (group) =>
      group.scope === ref.scope && (group.commands as readonly string[]).includes(ref.command),
  )?.id ?? ref.scope;

/**
 * Names commands with the headings the Shortcuts tab lists them under, as a localised list:
 * "Everywhere: Next area and …".
 *
 * @param t - The translation function.
 * @param language - The language to join the names in.
 * @param refs - The commands.
 * @returns The joined names.
 */
export const commandList = (t: TFunction, language: string, refs: readonly ShortcutRef[]): string =>
  new Intl.ListFormat(language, { type: "conjunction" }).format(
    refs.map((ref) =>
      t("settings.shortcuts.owner", {
        command: commandLabel(t, ref.command),
        group: t(`settings.shortcuts.groups.${groupOf(ref)}`),
      }),
    ),
  );
