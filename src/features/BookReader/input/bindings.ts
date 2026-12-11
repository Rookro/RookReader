import type { ReaderShortcutAction as ReaderAction } from "../../Shortcuts/shortcuts";
import { type ClickZone, type Combo, isBareClick, parseCombo, sameCombo } from "./combo";

export type {
  FileNavigatorCommand,
  PageCommand,
  ReaderShortcutAction as ReaderAction,
  SidePaneAction,
} from "../../Shortcuts/shortcuts";

/** A key or button combo, in the shortcut notation, bound to an action. */
export interface Binding<A extends string = ReaderAction> {
  combo: string;
  action: A;
}

/** Actions that run again while their key is held down. */
export const REPEATABLE_ACTIONS: ReadonlySet<ReaderAction> = new Set<ReaderAction>([
  "pageLeft",
  "pageRight",
  "nextPage",
  "previousPage",
  "firstPage",
  "lastPage",
]);

interface ParsedBinding<A extends string> {
  combo: Combo;
  action: A;
}

const parseBindings = <A extends string>(bindings: readonly Binding<A>[]): ParsedBinding<A>[] =>
  bindings.flatMap(({ combo, action }) => {
    const parsed = parseCombo(combo);
    return parsed ? [{ combo: parsed, action }] : [];
  });

const parsedTables = new WeakMap<readonly Binding<string>[], ParsedBinding<string>[]>();

const parsedTable = <A extends string>(bindings: readonly Binding<A>[]): ParsedBinding<A>[] => {
  let table = parsedTables.get(bindings) as ParsedBinding<A>[] | undefined;
  if (!table) {
    table = parseBindings(bindings);
    parsedTables.set(bindings, table);
  }
  return table;
};

// The left half is [0, 0.5), the right half [0.5, 1].
const inZone = (x: number, zone: ClickZone): boolean => (zone === "left" ? x < 0.5 : x >= 0.5);

/**
 * Finds the action bound to a click: the first binding of its button and modifiers whose half,
 * if any, contains the position, then, with a modifier held and nothing found, the same lookup
 * without modifiers. A binding limited to a half never matches without a position.
 *
 * @param input - The click's combo, without a zone.
 * @param bindings - The table to search.
 * @param x - Where the click landed, as a fraction of the reading area's width, or null when unknown.
 * @returns The bound action, or null when nothing matches.
 */
export const findClickAction = <A extends string>(
  input: Combo,
  bindings: readonly Binding<A>[],
  x: number | null,
): A | null => {
  const table = parsedTable(bindings);
  const find = (click: Combo): A | null =>
    table.find(
      ({ combo }) =>
        sameCombo(combo, { ...click, zone: combo.zone }) &&
        (!combo.zone || (x !== null && inZone(x, combo.zone))),
    )?.action ?? null;
  const action = find(input);
  if (action || isBareClick(input)) {
    return action;
  }
  return find({ ...input, ctrl: false, alt: false, shift: false, meta: false });
};

/**
 * Finds the action bound to an input: an exact match first (so a Shift binding wins), then, for an
 * input with only Shift held and unless `shiftFallback` is false, the binding without Shift.
 *
 * @param input - The combo of a keydown or mousedown.
 * @param bindings - The table to search.
 * @param options - `shiftFallback`: whether Shift may be ignored (default true).
 * @returns The bound action, or null when nothing matches.
 */
export const findAction = <A extends string>(
  input: Combo,
  bindings: readonly Binding<A>[],
  { shiftFallback = true }: { shiftFallback?: boolean } = {},
): A | null => {
  const table = parsedTable(bindings);
  const exact = table.find((b) => sameCombo(b.combo, input));
  if (exact) {
    return exact.action;
  }
  if (!shiftFallback || !input.shift || input.ctrl || input.alt || input.meta) {
    return null;
  }
  const unshifted = { ...input, shift: false };
  return table.find((b) => sameCombo(b.combo, unshifted))?.action ?? null;
};
