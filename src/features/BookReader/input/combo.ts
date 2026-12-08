/** A key or mouse button with its modifiers, in the loupe's notation. */
export interface Combo {
  key: string;
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  meta: boolean;
}

const MODIFIER_KEYS = ["Control", "Alt", "Shift", "Meta"];

const MOUSE_BUTTONS = ["MouseMiddle", "MouseBack", "MouseForward"];

/** The notation's modifier tokens, in canonical order. */
const MODIFIER_TOKENS = ["Ctrl", "Alt", "Shift", "Meta"] as const;

/** Key names that are never a binding: modifiers, locks and IME or composition keys. Mirrors Rust's `NON_BINDABLE_KEYS`. */
export const NON_BINDABLE_KEYS: ReadonlySet<string> = new Set([
  "Control",
  "Alt",
  "Shift",
  "Meta",
  "AltGraph",
  "CapsLock",
  "NumLock",
  "ScrollLock",
  "OS",
  "Fn",
  "FnLock",
  "Super",
  "Hyper",
  "Symbol",
  "SymbolLock",
  "Process",
  "Dead",
  "Compose",
  "Convert",
  "NonConvert",
  "ModeChange",
  "AllCandidates",
  "CodeInput",
  "NextCandidate",
  "PreviousCandidate",
  "SingleCandidate",
  "GroupFirst",
  "GroupLast",
  "GroupNext",
  "GroupPrevious",
  "Alphanumeric",
  "KanaMode",
  "KanjiMode",
  "Hiragana",
  "Katakana",
  "HiraganaKatakana",
  "Zenkaku",
  "Hankaku",
  "ZenkakuHankaku",
  "Eisu",
  "Romaji",
  "HangulMode",
  "HanjaMode",
  "JunjaMode",
  "FinalMode",
]);

/**
 * `" "` → `"Space"`, one ASCII letter `a`-`z` → upper case, anything else unchanged.
 *
 * @param key - A `KeyboardEvent.key` or the key part of a notation.
 * @returns The key in the loupe's notation.
 */
export const normalizeKey = (key: string): string => {
  if (key === " ") {
    return "Space";
  }
  return /^[a-z]$/.test(key) ? key.toUpperCase() : key;
};

const isBindableKey = (key: string): boolean =>
  key !== "" &&
  (key === "+" || !key.includes("+")) &&
  !/\p{Cc}/u.test(key) &&
  key !== "Unidentified" &&
  (!key.startsWith("Mouse") || MOUSE_BUTTONS.includes(key)) &&
  !NON_BINDABLE_KEYS.has(key);

/**
 * Parses `"Ctrl+Shift+L"` by the grammar the backend validates: known case-sensitive modifiers
 * without repeats, then exactly one bindable key (`+` itself is allowed).
 *
 * @param notation - A key or button combo as the settings record it.
 * @returns The combo, or null when the notation is not a bindable combo.
 */
export const parseCombo = (notation: string): Combo | null => {
  const held = [false, false, false, false];
  let key = notation;
  for (;;) {
    const index = MODIFIER_TOKENS.findIndex((modifier) => key.startsWith(`${modifier}+`));
    if (index < 0) {
      break;
    }
    if (held[index]) {
      return null;
    }
    held[index] = true;
    key = key.slice(MODIFIER_TOKENS[index].length + 1);
  }
  key = normalizeKey(key);
  if (!isBindableKey(key)) {
    return null;
  }
  return { key, ctrl: held[0], alt: held[1], shift: held[2], meta: held[3] };
};

/**
 * Writes a combo in the canonical order `Ctrl+Alt+Shift+Meta+Key`.
 *
 * @param combo - The combo to write.
 * @returns Its notation, which {@link parseCombo} reads back.
 */
export const comboToNotation = (combo: Combo): string =>
  [
    ...(combo.ctrl ? ["Ctrl"] : []),
    ...(combo.alt ? ["Alt"] : []),
    ...(combo.shift ? ["Shift"] : []),
    ...(combo.meta ? ["Meta"] : []),
    combo.key,
  ].join("+");

/**
 * Whether a notation is a mouse button, with or without modifiers.
 *
 * @param notation - A key or button combo.
 * @returns True when its key is a bindable mouse button.
 */
export const isMouseNotation = (notation: string): boolean =>
  parseCombo(notation)?.key.startsWith("Mouse") ?? false;

/**
 * 1 → `MouseMiddle`, 3 → `MouseBack`, 4 → `MouseForward`, otherwise null.
 *
 * @param button - A `MouseEvent.button`.
 * @returns The button's name, or null for a button that cannot be bound.
 */
export const mouseButtonName = (button: number): string | null => {
  switch (button) {
    case 1:
      return "MouseMiddle";
    case 3:
      return "MouseBack";
    case 4:
      return "MouseForward";
    default:
      return null;
  }
};

/**
 * The key of a keyboard event, recovering `"Tab"` when WebKitGTK reports `"Unidentified"`.
 *
 * @param e - A keyboard event.
 * @returns The event's `key`, or `"Tab"` when `key` is `"Unidentified"` and `code` is `"Tab"`.
 */
export const keyValueOf = (e: KeyboardEvent): string => {
  // WebKitGTK reports Ctrl+Shift+Tab's key as "Unidentified".
  if (e.key === "Unidentified" && e.code === "Tab") {
    return "Tab";
  }
  return e.key;
};

/**
 * The combo of a keydown (null for a modifier-only key) or a mousedown (null for buttons 0 and 2).
 *
 * @param e - A keydown or mousedown event, possibly from an iframe's realm.
 * @returns The combo, or null when the event cannot be bound.
 */
export const comboOf = (e: KeyboardEvent | MouseEvent): Combo | null => {
  // `instanceof` fails for events from an iframe, which belong to another realm.
  let key: string | null;
  if ("key" in e) {
    const rawKey = keyValueOf(e);
    key = MODIFIER_KEYS.includes(rawKey) ? null : normalizeKey(rawKey);
  } else {
    key = mouseButtonName(e.button);
  }
  if (key === null) {
    return null;
  }
  return { key, ctrl: e.ctrlKey, alt: e.altKey, shift: e.shiftKey, meta: e.metaKey };
};

/**
 * Exact equality of key and all four modifiers.
 *
 * @param a - A combo.
 * @param b - Another combo.
 * @returns Whether both are the same combo.
 */
export const sameCombo = (a: Combo, b: Combo): boolean =>
  a.key === b.key &&
  a.ctrl === b.ctrl &&
  a.alt === b.alt &&
  a.shift === b.shift &&
  a.meta === b.meta;
