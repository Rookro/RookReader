import { useTranslation } from "react-i18next";
import { useAppSelector } from "../../store/store";
import { ariaKeyShortcut, displayCombo } from "./keyDisplay";
import { selectResolvedShortcuts } from "./selectors";
import type { ShortcutRef } from "./shortcuts";

/**
 * The key a command is bound to, for its tooltip and `aria-keyshortcuts`.
 *
 * @param ref - The command.
 * @returns `key`: the display name of its first binding; `aria`: its first keyboard binding in
 * WAI-ARIA notation. Each is undefined when there is none.
 */
export const useShortcutHint = (ref: ShortcutRef): { key?: string; aria?: string } => {
  const { t } = useTranslation();
  const resolved = useAppSelector(selectResolvedShortcuts);
  const combos = (resolved[ref.scope] as Readonly<Record<string, readonly string[]>>)[ref.command];
  return {
    key: combos[0] === undefined ? undefined : displayCombo(combos[0], t),
    aria: combos.map(ariaKeyShortcut).find((a) => a !== undefined),
  };
};
