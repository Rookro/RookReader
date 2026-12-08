import type { TFunction } from "i18next";
import type { ShortcutScope } from "../../../../types/AppSettings";
import type { CommandOf, ShortcutRef } from "../../../Shortcuts/shortcuts";

type AnyCommand = { [S in ShortcutScope]: CommandOf<S> }[ShortcutScope];

/**
 * A command's label, such as "Next page".
 *
 * @param t - The translation function.
 * @param command - The command's name; names are unique across scopes.
 * @returns The localised label.
 */
export const commandLabel = (t: TFunction, command: string): string =>
  t(`settings.shortcuts.commands.${command as AnyCommand}`);

/**
 * Names commands with their groups, as a localised list: "Next area (Everywhere) and …".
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
        group: t(`settings.shortcuts.groups.${ref.scope}`),
      }),
    ),
  );
