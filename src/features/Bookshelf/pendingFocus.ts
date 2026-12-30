import type { BookWithState } from "../../domain/entities";
import type { RootState } from "../../store/store";
import { itemKey } from "./hooks/useGridKeyboardNavigation";
import type { GridItem } from "./utils/BookshelfUtils";

/** Where the grid's focus goes once, as soon as the grid can show it. Only one waits at a time. */
export type PendingFocus =
  /** The item with this key (`itemKey`), asked for from outside the grid; its series is opened. */
  | { kind: "item"; key: string; isSeriesChecked: boolean }
  /** The first volume of the series just opened. */
  | { kind: "firstVolume" }
  /** The card of the series just closed. */
  | { kind: "seriesCard"; seriesId: number };

/** What can happen while a target waits. */
export type PendingFocusEvent = "userInput" | "collectionChange" | "seriesChange";

interface PendingFocusRules {
  /** Whether each event drops the target. One that stays also keeps the event from setting another. */
  droppedBy: Record<PendingFocusEvent, boolean>;
  /** Whether the grid takes the DOM focus too, also when the books cannot be loaded. */
  takesDomFocus: boolean;
}

/** After a change of the series, the focus only follows what the user did elsewhere. */
const AFTER_SERIES_CHANGE: PendingFocusRules = {
  droppedBy: { userInput: true, collectionChange: true, seriesChange: true },
  takesDomFocus: false,
};

/** The rules of each kind of target. */
export const PENDING_FOCUS_RULES: Record<PendingFocus["kind"], PendingFocusRules> = {
  // Asked for by the user: it changes the collection and the series itself to reach the item.
  item: {
    droppedBy: { userInput: true, collectionChange: false, seriesChange: false },
    takesDomFocus: true,
  },
  firstVolume: AFTER_SERIES_CHANGE,
  seriesCard: AFTER_SERIES_CHANGE,
};

/** What the grid shows at a commit. */
export interface GridView {
  /** The items the grid lists. */
  items: GridItem[];
  /** Whether the virtualized grid can scroll: it has mounted and has its element. */
  hasGrid: boolean;
  /** The status of the books. */
  status: RootState["collection"]["status"];
  /** Whether the books in the store belong to the selected collection. */
  booksAreCurrent: boolean;
  /** The open series, or null at the top level. */
  seriesId: number | null;
  /** Reads the loaded books. */
  getBooks: () => BookWithState[];
}

/** What to do with a waiting target now. */
export type PendingFocusStep =
  | { type: "wait" }
  /** Opens the series, or closes the open one, and waits for `next`. */
  | { type: "changeSeries"; seriesId: number | null; next: PendingFocus }
  /** Focuses the item at `index`, or no item when it is null, and forgets the target. */
  | { type: "finish"; index: number | null };

const WAIT: PendingFocusStep = { type: "wait" };
const finish = (index: number): PendingFocusStep => ({
  type: "finish",
  index: index === -1 ? null : index,
});

/**
 * Decides what to do with a waiting target, given what the grid shows now.
 *
 * @param target - The waiting target.
 * @param view - What the grid shows.
 * @returns The next step.
 */
export const nextPendingFocusStep = (target: PendingFocus, view: GridView): PendingFocusStep => {
  const { items, hasGrid } = view;
  if (view.status === "failed") {
    return { type: "finish", index: null };
  }
  switch (target.kind) {
    case "item": {
      if (!view.booksAreCurrent) {
        return WAIT;
      }
      const index = items.findIndex((item) => itemKey(item) === target.key);
      // The series comes from the loaded books once: the reader's copy may be stale, and a book
      // gone from the library has no series to open.
      if (index === -1 && !target.isSeriesChecked) {
        const book = view.getBooks().find((b) => `book:${b.id}` === target.key);
        const seriesId = book?.seriesId ?? null;
        if (seriesId !== view.seriesId) {
          return { type: "changeSeries", seriesId, next: { ...target, isSeriesChecked: true } };
        }
      }
      if (items.length === 0) {
        return { type: "finish", index: null };
      }
      return hasGrid ? finish(Math.max(index, 0)) : WAIT;
    }
    // Both wait for the grid: leaving a series that showed nothing mounts it a render later.
    case "firstVolume":
      return items.length > 0 && hasGrid ? finish(0) : WAIT;
    case "seriesCard":
      return items.length > 0 && hasGrid
        ? finish(
            // The search typed in the series may not show its card.
            Math.max(
              items.findIndex((item) => itemKey(item) === `series:${target.seriesId}`),
              0,
            ),
          )
        : WAIT;
  }
};
