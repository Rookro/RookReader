import { error } from "@tauri-apps/plugin-log";
import { Paginator } from "foliate-js/paginator.js";
import type { View } from "foliate-js/view.js";
import type { Direction } from "./AdjacentBookResolver";

/** After this long, in ms, a move that still runs is taken for one that never ends. */
export const STUCK_MOVE_MS = 15_000;

/** Where to go in a novel: a CFI or a link's address, a section's index, or a share of the book. */
export type NovelJump = string | number | { fraction: number };

/** What {@link NovelMoves} tells its owner. */
export interface NovelMoveEvents {
  /** The reader turned a page at the first or last screen of the book. */
  onBookEdge: (direction: Direction) => void;
  /**
   * The view takes no moves any more: a turn failed, or a move does not end and the reader asked
   * for another. No further moves are made.
   */
  onStuck: () => void;
}

/** The moves of one view. */
export interface NovelMoves {
  /** Turns a page. Dropped while a move runs. `crossBook` false: the turn may not leave the book. */
  turn: (direction: Direction, crossBook?: boolean) => void;
  /** Jumps to a place, or keeps it as the next jump while a move runs. */
  jump: (target: NovelJump) => void;
  /** Whether a move runs. */
  isMoving: () => boolean;
  /** Makes the other moves wait for one made elsewhere, and makes none any more if it fails. */
  hold: <T>(move: Promise<T>) => Promise<T>;
  /** Makes no move any more: the view is gone. */
  cancel: () => void;
}

const describeJump = (target: NovelJump): string => {
  if (typeof target === "string") {
    return `CFI(${target})`;
  }
  return typeof target === "number" ? `index(${target})` : `fraction(${target.fraction})`;
};

/**
 * Runs every move of a foliate-js view, one at a time.
 *
 * Two moves at once can make foliate-js throw away a section that is still loading, and the
 * promise of that move then never settles.
 *
 * It also notices the end of the book. foliate-js's own `atEnd` is wrong while a section loads,
 * and the fixed-layout renderer has none. So the page is turned, and when nothing moved, the
 * reader was at the end.
 *
 * @param view - The view, with its book open.
 * @param events - What to tell the owner, see {@link NovelMoveEvents}.
 * @returns The moves of the view.
 */
export const createNovelMoves = (
  view: View,
  { onBookEdge, onStuck }: NovelMoveEvents,
): NovelMoves => {
  /** When the running move began; null while none runs. */
  let startedAt: number | null = null;
  let hasMoved = false;
  let pending: NovelJump | null = null;
  let isCancelled = false;

  view.renderer?.addEventListener("relocate", (e) => {
    // An "anchor" report lays the same place out again, for example with a font just loaded.
    if ((e as CustomEvent<{ reason: string | null }>).detail.reason !== "anchor") {
      hasMoved = true;
    }
  });

  const cancel = () => {
    isCancelled = true;
    pending = null;
  };

  const begin = () => {
    startedAt = performance.now();
    hasMoved = false;
  };

  const settle = () => {
    startedAt = null;
    if (pending !== null) {
      const next = pending;
      pending = null;
      send(next);
    }
  };

  const giveUp = () => {
    cancel();
    onStuck();
  };

  /** Whether a new move has to stand back for the running one. */
  const isBusy = (): boolean => {
    if (startedAt === null) {
      return false;
    }
    if (performance.now() - startedAt >= STUCK_MOVE_MS) {
      giveUp();
    }
    return true;
  };

  const send = (target: NovelJump) => {
    begin();
    (typeof target === "object" ? view.goToFraction(target.fraction) : view.goTo(target))
      .catch((e) => {
        error(`Failed to navigate to ${describeJump(target)}: ${e}`);
      })
      .finally(settle);
  };

  // A turn may also move nothing because foliate-js is locked. None of the moves here runs any
  // more, so its getters can be asked, except in two states in which both are true: a touch
  // swipe, which goes around these moves, is loading a section (the empty view has no blank
  // pages around it yet), or a section failed to load (it has no index).
  const isAtEdge = (direction: Direction): boolean => {
    const { renderer } = view;
    if (!(renderer instanceof Paginator)) {
      return true;
    }
    if (renderer.pages <= 1 || renderer.getContents()[0]?.index === undefined) {
      return false;
    }
    return direction === "next" ? renderer.atEnd : renderer.atStart;
  };

  return {
    turn: (direction, crossBook = true) => {
      if (isCancelled || isBusy()) {
        return;
      }
      begin();
      (direction === "next" ? view.next() : view.prev())
        .then(
          () => {
            if (crossBook && !hasMoved && pending === null && !isCancelled && isAtEdge(direction)) {
              onBookEdge(direction);
            }
          },
          (e) => {
            error(`Failed to turn to the ${direction} page: ${e}`);
            // The paginator stays locked and drops every later move without a word; the
            // fixed-layout renderer counts a spread it does not show.
            if (!isCancelled) {
              giveUp();
            }
          },
        )
        .finally(settle);
    },
    jump: (target) => {
      if (isCancelled) {
        return;
      }
      if (!isBusy()) {
        send(target);
      } else if (!isCancelled) {
        pending = target;
      }
    },
    isMoving: () => startedAt !== null,
    hold: async (move) => {
      begin();
      try {
        return await move;
      } catch (e) {
        cancel();
        throw e;
      } finally {
        settle();
      }
    },
    cancel,
  };
};
