import type { TFunction } from "i18next";
import { parseCombo } from "../BookReader/input/combo";

// Keys with a name in `settings.shortcuts.keys`; any other key shows as it is.
const NAMED_KEYS = [
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "PageUp",
  "PageDown",
  "Home",
  "End",
  "Space",
  "Escape",
  "Enter",
  "Tab",
  "Backspace",
  "Delete",
  "Insert",
  "ContextMenu",
  "Ctrl",
  "Alt",
  "Shift",
  "Meta",
  "MouseMiddle",
  "MouseBack",
  "MouseForward",
] as const;

type NamedKey = (typeof NAMED_KEYS)[number];

const isNamed = (key: string): key is NamedKey => (NAMED_KEYS as readonly string[]).includes(key);

const ARIA_KEYS: Readonly<Record<string, string>> = { Ctrl: "Control", "+": "Plus" };

/**
 * A combo as people read it, such as `Ctrl+Page Down` or `←`.
 *
 * @param notation - A combo in the settings' notation.
 * @param t - The translation function.
 * @returns The localised name; the notation itself when it does not parse.
 */
export const displayCombo = (notation: string, t: TFunction): string => {
  const combo = parseCombo(notation);
  if (!combo) {
    return notation;
  }
  const name = (key: string) => (isNamed(key) ? t(`settings.shortcuts.keys.${key}`) : key);
  return [
    ...(combo.ctrl ? [name("Ctrl")] : []),
    ...(combo.alt ? [name("Alt")] : []),
    ...(combo.shift ? [name("Shift")] : []),
    ...(combo.meta ? [name("Meta")] : []),
    name(combo.key),
  ].join("+");
};

/**
 * A keyboard combo in the notation of `aria-keyshortcuts` (`Ctrl` → `Control`, `+` → `Plus`).
 *
 * @param notation - A combo in the settings' notation.
 * @returns The WAI-ARIA form, or undefined for a mouse button or an unreadable combo.
 */
export const ariaKeyShortcut = (notation: string): string | undefined => {
  const combo = parseCombo(notation);
  if (!combo || combo.key.startsWith("Mouse")) {
    return undefined;
  }
  return [
    ...(combo.ctrl ? ["Ctrl"] : []),
    ...(combo.alt ? ["Alt"] : []),
    ...(combo.shift ? ["Shift"] : []),
    ...(combo.meta ? ["Meta"] : []),
    combo.key,
  ]
    .map((part) => ARIA_KEYS[part] ?? part)
    .join("+");
};
