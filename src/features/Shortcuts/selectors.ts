import { createSelector } from "@reduxjs/toolkit";
import type { Binding } from "../../input/bindings";
import type { RootState } from "../../store/store";
import type { SettingsWindowCommand } from "../../types/AppSettings";
import {
  type BookshelfShortcutAction,
  type ReaderShortcutAction,
  type ResolvedShortcuts,
  resolveShortcuts,
  type SidePaneAction,
} from "./shortcuts";

// The bookshelf's fixed window-level binding; the rest come from the settings.
const FIXED_BOOKSHELF_BINDINGS: readonly Binding<BookshelfShortcutAction>[] = [
  { combo: "Escape", action: "returnToGrid" },
];

const toBindings = <A extends string>(
  ...scopes: Readonly<Record<string, readonly string[]>>[]
): Binding<A>[] =>
  scopes.flatMap((commands) =>
    Object.entries(commands).flatMap(([action, combos]) =>
      combos.map((combo) => ({ combo, action: action as A })),
    ),
  );

const sameResolved = (a: ResolvedShortcuts, b: ResolvedShortcuts): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * Every command's bindings. Settings replace the whole slice on each change, so the result
 * is compared structurally: unrelated changes keep its identity, and with it the tables below.
 */
export const selectResolvedShortcuts = createSelector(
  [(state: RootState) => state.settings.shortcuts],
  resolveShortcuts,
  { memoizeOptions: { resultEqualityCheck: sameResolved } },
);

/** The reader's bindings: its own, then the global ones. */
export const selectReaderBindings = createSelector(
  [selectResolvedShortcuts],
  (r): readonly Binding<ReaderShortcutAction>[] => toBindings(r.reader, r.global),
);

/** The side pane's bindings: its own, then the global ones. */
export const selectSidePaneBindings = createSelector(
  [selectResolvedShortcuts],
  (r): readonly Binding<SidePaneAction>[] => toBindings(r.sidePane, r.global),
);

/**
 * The bookshelf's bindings. The fixed `Escape` row comes first so that a binding of `Escape`
 * in `global` or `bookshelf` cannot shadow it.
 */
export const selectBookshelfBindings = createSelector(
  [selectResolvedShortcuts],
  (r): readonly Binding<BookshelfShortcutAction>[] => [
    ...FIXED_BOOKSHELF_BINDINGS,
    ...toBindings<BookshelfShortcutAction>(r.global, r.bookshelf),
  ],
);

/** The settings window's bindings. */
export const selectSettingsWindowBindings = createSelector(
  [selectResolvedShortcuts],
  (r): readonly Binding<SettingsWindowCommand>[] => toBindings(r.settingsWindow),
);
