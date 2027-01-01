/** A half of the reading area that a click binding may be limited to. */
export type ClickZone = "left" | "right";

/** A key or mouse button with its modifiers, as the shortcut notation names them. */
export interface Combo {
  key: string;
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  meta: boolean;
  /** The half a click is limited to; absent for the whole area and for every other key. */
  zone?: ClickZone;
}

/** The `KeyboardEvent.key` values of the four modifiers. */
export const MODIFIER_KEYS = ["Control", "Alt", "Shift", "Meta"];

const MOUSE_BUTTONS = ["MouseMiddle", "MouseBack", "MouseForward"];

/** The buttons bound as clicks in the reading area; only these take a `@left` / `@right` zone. */
export const CLICK_BUTTONS = ["MouseLeft", "MouseRight"] as const;

const isClickButton = (key: string): boolean => (CLICK_BUTTONS as readonly string[]).includes(key);

const isClickZone = (zone: string): zone is ClickZone => zone === "left" || zone === "right";

/** The notation's modifier tokens, in canonical order, with the combo field each one sets. */
const MODIFIERS = [
  { token: "Ctrl", field: "ctrl" },
  { token: "Alt", field: "alt" },
  { token: "Shift", field: "shift" },
  { token: "Meta", field: "meta" },
] as const;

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
 * @returns The key in the shortcut notation.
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
  (!key.startsWith("Mouse") || MOUSE_BUTTONS.includes(key) || isClickButton(key)) &&
  !NON_BINDABLE_KEYS.has(key);

/**
 * Parses `"Ctrl+Shift+L"` by the grammar the backend validates: known case-sensitive modifiers
 * without repeats, then exactly one bindable key (`+` itself is allowed). A click may end in
 * `@left` or `@right`.
 *
 * @param notation - A key or button combo as the settings record it.
 * @returns The combo, or null when the notation is not a bindable combo.
 */
export const parseCombo = (notation: string): Combo | null => {
  const combo: Combo = { key: notation, ctrl: false, alt: false, shift: false, meta: false };
  for (;;) {
    const modifier = MODIFIERS.find(({ token }) => combo.key.startsWith(`${token}+`));
    if (!modifier) {
      break;
    }
    if (combo[modifier.field]) {
      return null;
    }
    combo[modifier.field] = true;
    combo.key = combo.key.slice(modifier.token.length + 1);
  }
  const button = CLICK_BUTTONS.find((b) => combo.key.startsWith(b));
  if (button && combo.key !== button) {
    const zone = combo.key.slice(button.length + 1);
    if (combo.key[button.length] !== "@" || !isClickZone(zone)) {
      return null;
    }
    combo.key = button;
    combo.zone = zone;
  }
  combo.key = normalizeKey(combo.key);
  return isBindableKey(combo.key) ? combo : null;
};

/**
 * A combo's parts in the canonical order `Ctrl`, `Alt`, `Shift`, `Meta`, then the key, without
 * a click's zone.
 *
 * @param combo - The combo to split.
 * @returns The modifier tokens it holds, followed by its key.
 */
export const comboParts = (combo: Combo): string[] => [
  ...MODIFIERS.filter(({ field }) => combo[field]).map(({ token }) => token),
  combo.key,
];

/**
 * Writes a combo in the canonical order `Ctrl+Alt+Shift+Meta+Key`, then a click's `@zone`.
 *
 * @param combo - The combo to write.
 * @returns Its notation, which {@link parseCombo} reads back.
 */
export const comboToNotation = (combo: Combo): string =>
  comboParts(combo).join("+") + (combo.zone ? `@${combo.zone}` : "");

/**
 * Whether a combo is a left or right click.
 *
 * @param combo - The combo to check.
 * @returns True for `MouseLeft` and `MouseRight`, with any modifiers and zone.
 */
export const isClickCombo = (combo: Combo): boolean => isClickButton(combo.key);

/**
 * Whether a notation is a left or right click.
 *
 * @param notation - A key or button combo as the settings record it.
 * @returns True for a `MouseLeft` or `MouseRight` notation, with any modifiers and zone; false
 * for any other notation, including one that does not parse.
 */
export const isClickNotation = (notation: string): boolean => {
  const combo = parseCombo(notation);
  return combo !== null && isClickCombo(combo);
};

/**
 * Whether a combo is a click without modifiers.
 *
 * @param combo - The combo to check.
 * @returns True for `MouseLeft` and `MouseRight` with no modifier held, in any zone.
 */
export const isBareClick = (combo: Combo): boolean =>
  isClickCombo(combo) && !combo.ctrl && !combo.alt && !combo.shift && !combo.meta;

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
 * Exact equality of key, all four modifiers and zone.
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
  a.meta === b.meta &&
  a.zone === b.zone;
