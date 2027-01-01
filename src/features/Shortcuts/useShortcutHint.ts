import { useTranslation } from "react-i18next";
import { isClickCombo, parseCombo } from "../../input/combo";
import { useAppSelector } from "../../store/store";
import { ariaKeyShortcut, displayCombo } from "./keyDisplay";
import { selectResolvedShortcuts } from "./selectors";
import { listOf, type ShortcutRef } from "./shortcuts";

/**
 * The key a command is bound to, for its tooltip and `aria-keyshortcuts`.
 *
 * @param ref - The command.
 * @returns `tooltip`: the label followed by the display name of its first non-click binding, or the
 * label alone when it has none; `key`: that display name; `aria`: its first keyboard binding in
 * WAI-ARIA notation, or undefined when there is none.
 */
export const useShortcutHint = (
  ref: ShortcutRef,
): { tooltip: (label: string) => string; key?: string; aria?: string } => {
  const { t } = useTranslation();
  const resolved = useAppSelector(selectResolvedShortcuts);
  const combos = listOf(resolved, ref);
  const first = combos.find((notation) => {
    const combo = parseCombo(notation);
    return combo !== null && !isClickCombo(combo);
  });
  const key = first === undefined ? undefined : displayCombo(first, t);
  return {
    tooltip: (label) => (key ? t("common.shortcut-tooltip", { label, key }) : label),
    key,
    aria: combos.map(ariaKeyShortcut).find((a) => a !== undefined),
  };
};
