import type { ClickToTurnPagesMode } from "../../../types/AppSettings";
import type { ReaderShortcutAction as ReaderAction } from "../../Shortcuts/shortcuts";
import { type Combo, parseCombo, sameCombo } from "./combo";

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

/** A click binding: a button, optionally limited to a horizontal range of the reading area. */
export interface ClickBinding {
  button: "left" | "right";
  /** `[from, to)` as fractions of the reading area's width (a zone ending at 1 also contains 1); the whole area when absent. */
  zone?: readonly [number, number];
  action: ReaderAction;
}

/** The click bindings of each "Click to turn pages" mode. */
export const CLICK_BINDINGS: Record<ClickToTurnPagesMode, readonly ClickBinding[]> = {
  anywhere: [
    { button: "left", action: "nextPage" },
    { button: "right", action: "previousPage" },
  ],
  bySide: [
    { button: "left", zone: [0, 0.5], action: "pageLeft" },
    { button: "left", zone: [0.5, 1], action: "pageRight" },
    { button: "right", action: "previousPage" },
  ],
};

// Half-open, except that 1 belongs to a zone ending at 1.
const inZone = (x: number, [from, to]: readonly [number, number]): boolean =>
  x >= from && (x < to || (x === 1 && to === 1));

/**
 * Finds the action bound to a click: the first row of the mode's table for the button whose zone,
 * if any, contains the position. A zoned row never matches without a position.
 *
 * @param mode - The "Click to turn pages" mode.
 * @param button - The clicked button.
 * @param x - Where the click landed, as a fraction of the reading area's width, or null when unknown.
 * @returns The bound action, or null when nothing matches.
 */
export const findClickAction = (
  mode: ClickToTurnPagesMode,
  button: "left" | "right",
  x: number | null,
): ReaderAction | null =>
  CLICK_BINDINGS[mode].find(
    (b) => b.button === button && (!b.zone || (x !== null && inZone(x, b.zone))),
  )?.action ?? null;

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
