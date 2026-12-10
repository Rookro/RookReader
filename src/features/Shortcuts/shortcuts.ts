import { DEFAULT_SHORTCUTS } from "../../bindings/bindings";
import type {
  BookshelfCommand,
  GlobalCommand,
  ReaderCommand,
  ShortcutScope,
  ShortcutSettings,
  ShortcutsPatch,
  SidePaneCommand,
} from "../../types/AppSettings";
import {
  comboToNotation,
  isBareClick,
  isClickCombo,
  parseCombo,
  sameCombo,
} from "../BookReader/input/combo";

/** An action that moves through pages. */
export type PageCommand =
  | "pageLeft"
  | "pageRight"
  | "nextPage"
  | "previousPage"
  | "firstPage"
  | "lastPage";

/** An action the reader view performs: a reader command or a global one. */
export type ReaderShortcutAction = ReaderCommand | GlobalCommand;

/** An action the side pane performs: a side-pane command or a global one. */
export type SidePaneAction = SidePaneCommand | GlobalCommand;

/** A side-pane command that acts in the File Navigator. */
export type FileNavigatorCommand = Extract<SidePaneCommand, `fileNavigator${string}`>;

/** An action the bookshelf performs: its commands, the global ones and the fixed Escape. */
export type BookshelfShortcutAction = BookshelfCommand | GlobalCommand | "returnToGrid";

/** The commands of one scope. */
export type CommandOf<S extends ShortcutScope> = keyof NonNullable<ShortcutSettings[S]> & string;

/** Every command's bindings, in canonical notation: its override, or its default. */
export type ResolvedShortcuts = {
  [S in ShortcutScope]: Readonly<Record<CommandOf<S>, readonly string[]>>;
};

/** One command of one scope. */
export type ShortcutRef = {
  [S in ShortcutScope]: { scope: S; command: CommandOf<S> };
}[ShortcutScope];

/** The scopes whose bindings a binding of the key scope may not share. */
export const SCOPE_COLLISIONS: Readonly<Record<ShortcutScope, readonly ShortcutScope[]>> = {
  reader: ["reader", "global"],
  sidePane: ["sidePane", "global"],
  bookshelf: ["bookshelf", "global"],
  global: ["reader", "sidePane", "bookshelf", "global"],
  settingsWindow: ["settingsWindow"],
};

/** The scopes that take mouse buttons. */
export const MOUSE_SCOPES: ReadonlySet<ShortcutScope> = new Set<ShortcutScope>([
  "reader",
  "global",
]);

/** The scopes that take left and right clicks. */
export const CLICK_SCOPES: ReadonlySet<ShortcutScope> = new Set<ShortcutScope>(["reader"]);

const SCOPES = Object.keys(DEFAULT_SHORTCUTS) as ShortcutScope[];

const defaultsOf = (ref: ShortcutRef): readonly string[] =>
  (DEFAULT_SHORTCUTS[ref.scope] as Readonly<Record<string, readonly string[]>>)[ref.command];

/**
 * A command's bindings.
 *
 * @param resolved - Every command's bindings.
 * @param ref - The command.
 * @returns Its bindings, in canonical notation.
 */
export const listOf = (resolved: ResolvedShortcuts, ref: ShortcutRef): readonly string[] =>
  (resolved[ref.scope] as Readonly<Record<string, readonly string[]>>)[ref.command];

const sameList = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((combo, i) => combo === b[i]);

const canonical = (notation: string): string => {
  const combo = parseCombo(notation);
  return combo ? comboToNotation(combo) : notation;
};

/**
 * Whether two inputs would both match one key or click: they are equal, or they are the same
 * click with the same modifiers and at least one of them covers the whole area.
 *
 * @param a - An input, such as `MouseLeft`.
 * @param b - Another input, such as `MouseLeft@left`.
 * @returns True when the inputs overlap.
 */
export const combosOverlap = (a: string, b: string): boolean => {
  const x = parseCombo(a);
  const y = parseCombo(b);
  if (!x || !y) {
    return a === b;
  }
  if (sameCombo(x, y)) {
    return true;
  }
  return (
    isClickCombo(x) &&
    (x.zone === undefined || y.zone === undefined) &&
    sameCombo({ ...x, zone: y.zone }, y)
  );
};

/**
 * Lays the stored overrides over the defaults.
 *
 * @param stored - The overrides in the settings; a missing command uses its default and `[]` unbinds it.
 * @returns Every command's bindings.
 */
export const resolveShortcuts = (stored: Partial<ShortcutSettings>): ResolvedShortcuts =>
  Object.fromEntries(
    SCOPES.map((scope) => {
      const overrides = (stored[scope] ?? {}) as Readonly<Record<string, readonly string[]>>;
      return [
        scope,
        Object.fromEntries(
          Object.entries(DEFAULT_SHORTCUTS[scope]).map(([command, defaults]) => [
            command,
            [...(overrides[command] ?? defaults)],
          ]),
        ),
      ];
    }),
  ) as unknown as ResolvedShortcuts;

/**
 * Whether a command has its default bindings: the same list in the same order.
 *
 * @param resolved - The resolved shortcuts.
 * @param ref - The command to check.
 * @returns True when the list equals the default.
 */
export const isDefault = (resolved: ResolvedShortcuts, ref: ShortcutRef): boolean =>
  sameList(listOf(resolved, ref), defaultsOf(ref));

/**
 * The commands that hold an input overlapping `notation` and would clash with a binding of `scope`.
 *
 * @param resolved - The resolved shortcuts.
 * @param scope - The scope the input is to be bound in.
 * @param notation - The input, such as `Ctrl+Tab`.
 * @param except - A command to leave out, usually the one being edited.
 * @returns The colliding commands, in scope order of {@link SCOPE_COLLISIONS}.
 */
export const findCollisions = (
  resolved: ResolvedShortcuts,
  scope: ShortcutScope,
  notation: string,
  except?: ShortcutRef,
): ShortcutRef[] => {
  return SCOPE_COLLISIONS[scope].flatMap((other) =>
    Object.entries(resolved[other] as Readonly<Record<string, readonly string[]>>)
      .filter(
        ([command, list]) =>
          !(except?.scope === other && except.command === command) &&
          list.some((held) => combosOverlap(held, notation)),
      )
      .map(([command]) => ({ scope: other, command }) as ShortcutRef),
  );
};

type Changes = Map<string, { ref: ShortcutRef; list: readonly string[] }>;

const stage = (changes: Changes, resolved: ResolvedShortcuts, ref: ShortcutRef) => {
  const key = `${ref.scope}/${ref.command}`;
  let change = changes.get(key);
  if (!change) {
    change = { ref, list: listOf(resolved, ref) };
    changes.set(key, change);
  }
  return change;
};

// A list equal to its default is `null`, which drops the override; `[]` is kept for an unbound command.
const toPatch = (changes: Changes): ShortcutsPatch => {
  const patch: Record<string, Record<string, string[] | null>> = {};
  for (const { ref, list } of changes.values()) {
    patch[ref.scope] ??= {};
    patch[ref.scope][ref.command] = sameList(list, defaultsOf(ref)) ? null : [...list];
  }
  return patch as ShortcutsPatch;
};

// Takes every input overlapping `notation` from the commands that hold one in a colliding scope.
const takeFromHolders = (
  changes: Changes,
  resolved: ResolvedShortcuts,
  ref: ShortcutRef,
  notation: string,
) => {
  for (const holder of findCollisions(resolved, ref.scope, notation, ref)) {
    const change = stage(changes, resolved, holder);
    change.list = change.list.filter((held) => !combosOverlap(held, notation));
  }
};

/**
 * The inputs of a command that binding `notation` to it would replace: those overlapping it
 * without being equal to it, such as both halves of a click being bound to the whole area.
 *
 * @param resolved - The resolved shortcuts.
 * @param ref - The command to bind.
 * @param notation - The input to add.
 * @returns The command's inputs that overlap `notation` and are not equal to it.
 */
export const replacedInputs = (
  resolved: ResolvedShortcuts,
  ref: ShortcutRef,
  notation: string,
): string[] => {
  const wanted = canonical(notation);
  return listOf(resolved, ref).filter(
    (held) => canonical(held) !== wanted && combosOverlap(held, wanted),
  );
};

/**
 * The patch that binds an input to a command, taking it from any command that holds an
 * overlapping input and replacing the command's own overlapping inputs.
 *
 * @param resolved - The resolved shortcuts.
 * @param ref - The command to bind.
 * @param notation - The input to add.
 * @returns The patch for every command whose list changes, or null when the command already holds
 *   the input.
 */
export const addBindingPatch = (
  resolved: ResolvedShortcuts,
  ref: ShortcutRef,
  notation: string,
): ShortcutsPatch | null => {
  const wanted = canonical(notation);
  if (listOf(resolved, ref).some((held) => canonical(held) === wanted)) {
    return null;
  }
  const changes: Changes = new Map();
  takeFromHolders(changes, resolved, ref, wanted);
  const replaced = replacedInputs(resolved, ref, wanted);
  stage(changes, resolved, ref).list = [
    ...listOf(resolved, ref).filter((held) => !replaced.includes(held)),
    wanted,
  ];
  return toPatch(changes);
};

/**
 * The patch that unbinds an input from a command.
 *
 * @param resolved - The resolved shortcuts.
 * @param ref - The command to change.
 * @param notation - The input to remove.
 * @returns The patch for the command, or null when the command does not hold the input.
 */
export const removeBindingPatch = (
  resolved: ResolvedShortcuts,
  ref: ShortcutRef,
  notation: string,
): ShortcutsPatch | null => {
  const wanted = canonical(notation);
  const current = listOf(resolved, ref);
  const list = current.filter((held) => canonical(held) !== wanted);
  if (list.length === current.length) {
    return null;
  }
  const changes: Changes = new Map();
  stage(changes, resolved, ref).list = list;
  return toPatch(changes);
};

/**
 * The patch that restores a command's defaults, taking each default input, and any input
 * overlapping it, from any command that holds one now.
 *
 * @param resolved - The resolved shortcuts.
 * @param ref - The command to reset.
 * @returns The patch for every command whose list changes.
 */
export const resetCommandPatch = (
  resolved: ResolvedShortcuts,
  ref: ShortcutRef,
): ShortcutsPatch => {
  const changes: Changes = new Map();
  for (const notation of defaultsOf(ref)) {
    takeFromHolders(changes, resolved, ref, notation);
  }
  stage(changes, resolved, ref).list = defaultsOf(ref);
  return toPatch(changes);
};

/** The patch that resets every scope to its defaults. */
export const RESET_ALL_PATCH: ShortcutsPatch = Object.fromEntries(
  SCOPES.map((scope) => [scope, null]),
);

/** A mode of **Click to turn pages**. */
export type ClickPreset = "anywhere" | "bySide";

/** The unmodified clicks each {@link ClickPreset} binds in `reader`. */
export const CLICK_PRESETS: Readonly<
  Record<ClickPreset, Readonly<Partial<Record<CommandOf<"reader">, readonly string[]>>>>
> = {
  anywhere: { nextPage: ["MouseLeft"], previousPage: ["MouseRight"] },
  bySide: {
    pageLeft: ["MouseLeft@left"],
    pageRight: ["MouseLeft@right"],
    previousPage: ["MouseRight"],
  },
};

const PRESETS = Object.keys(CLICK_PRESETS) as ClickPreset[];

/**
 * Whether `value` names a {@link ClickPreset}.
 *
 * @param value - The value to check.
 * @returns `true` for a preset name.
 */
export const isClickPreset = (value: unknown): value is ClickPreset =>
  PRESETS.includes(value as ClickPreset);

const isBareClickInput = (notation: string): boolean => {
  const combo = parseCombo(notation);
  return combo !== null && isBareClick(combo);
};

// Each `command input` pair of an unmodified click.
const bareClickPairs = (
  commands: Readonly<Partial<Record<string, readonly string[]>>>,
): Set<string> =>
  new Set(
    Object.entries(commands).flatMap(([command, list = []]) =>
      list.filter(isBareClickInput).map((notation) => `${command} ${canonical(notation)}`),
    ),
  );

/**
 * The preset the reader's unmodified clicks match, comparing which command holds each click.
 *
 * @param resolved - The resolved shortcuts.
 * @returns The matching preset, or `"custom"` when none matches (including no click at all).
 */
export const clickPresetOf = (resolved: ResolvedShortcuts): ClickPreset | "custom" => {
  const current = bareClickPairs(resolved.reader);
  return (
    PRESETS.find((preset) => {
      const pairs = bareClickPairs(CLICK_PRESETS[preset]);
      return pairs.size === current.size && [...pairs].every((pair) => current.has(pair));
    }) ?? "custom"
  );
};

/**
 * The patch that replaces every unmodified click in `reader` with a preset's, keeping keys,
 * other mouse buttons and modified clicks.
 *
 * @param resolved - The resolved shortcuts.
 * @param preset - The preset to apply.
 * @returns The patch for every command whose list changes.
 */
export const applyClickPresetPatch = (
  resolved: ResolvedShortcuts,
  preset: ClickPreset,
): ShortcutsPatch => {
  const changes: Changes = new Map();
  for (const command of Object.keys(resolved.reader) as CommandOf<"reader">[]) {
    const ref: ShortcutRef = { scope: "reader", command };
    const current = listOf(resolved, ref);
    const list = [
      ...current.filter((notation) => !isBareClickInput(notation)),
      ...(CLICK_PRESETS[preset][command] ?? []),
    ];
    if (!sameList(list, current)) {
      stage(changes, resolved, ref).list = list;
    }
  }
  return toPatch(changes);
};
