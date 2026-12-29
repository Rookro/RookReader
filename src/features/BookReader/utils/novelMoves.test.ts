import { error } from "@tauri-apps/plugin-log";
import { Paginator } from "foliate-js/paginator.js";
import type { View } from "foliate-js/view.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createNovelMoves } from "./novelMoves";

vi.mock("@tauri-apps/plugin-log");
vi.mock("foliate-js/paginator.js", () => ({
  Paginator: class extends EventTarget {
    atStart = false;
    atEnd = false;
    pages = 5;
    index: number | undefined = 0;
    getContents = () => [{ index: this.index }];
  },
}));

/** A promise that the test settles. */
const defer = () => {
  let resolve!: () => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

/** Lets the settled promises run on. */
const flush = async () => {
  for (let i = 0; i < 10; i++) {
    await Promise.resolve();
  }
};

/** A view whose moves end when the test says so. */
const setup = (renderer: EventTarget = new Paginator()) => {
  const running: ReturnType<typeof defer>[] = [];
  const move = () => {
    const deferred = defer();
    running.push(deferred);
    return deferred.promise;
  };
  const view = {
    renderer,
    next: vi.fn(move),
    prev: vi.fn(move),
    goTo: vi.fn<(target: string | number) => Promise<void>>(move),
    goToFraction: vi.fn<(fraction: number) => Promise<void>>(move),
  };
  const onBookEdge = vi.fn();
  const onStuck = vi.fn();
  const moves = createNovelMoves(view as unknown as View, { onBookEdge, onStuck });
  return {
    view,
    moves,
    onBookEdge,
    onStuck,
    relocate: (reason: string | null) =>
      renderer.dispatchEvent(new CustomEvent("relocate", { detail: { reason } })),
    /** Ends the oldest move that still runs. */
    finish: async () => {
      running.shift()?.resolve();
      await flush();
    },
    fail: async (reason: unknown) => {
      running.shift()?.reject(reason);
      await flush();
    },
  };
};

const paginatorAt = (state: {
  atStart?: boolean;
  atEnd?: boolean;
  pages?: number;
  index?: number | undefined;
}) => Object.assign(new Paginator(), state);

describe("createNovelMoves", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("the end of the book", () => {
    it.each([
      ["next", { atEnd: true }],
      ["previous", { atStart: true }],
    ] as const)("reports a %s turn that moved nothing", async (direction, ends) => {
      const { moves, onBookEdge, finish } = setup(paginatorAt(ends));

      moves.turn(direction);
      await flush();
      expect(onBookEdge).not.toHaveBeenCalled();
      await finish();

      expect(onBookEdge.mock.calls).toEqual([[direction]]);
    });

    it("is reported for a fixed-layout book, which has no atEnd", async () => {
      const { moves, onBookEdge, finish } = setup(new EventTarget());

      moves.turn("next");
      await finish();

      expect(onBookEdge.mock.calls).toEqual([["next"]]);
    });

    it("is reported for a chapter without text, which has only its blank pages", async () => {
      const { moves, onBookEdge, finish } = setup(paginatorAt({ atEnd: true, pages: 2 }));

      moves.turn("next");
      await finish();

      expect(onBookEdge).toHaveBeenCalledOnce();
    });

    it("is not reported when foliate-js swallowed a turn in the middle of the book", async () => {
      const { moves, onBookEdge, finish } = setup(paginatorAt({}));

      moves.turn("next");
      await finish();

      expect(onBookEdge).not.toHaveBeenCalled();
    });

    it.each([
      ["next", { atStart: true }],
      ["previous", { atEnd: true }],
    ] as const)("is not reported for a %s turn at the other end", async (direction, ends) => {
      const { moves, onBookEdge, finish } = setup(paginatorAt(ends));

      moves.turn(direction);
      await finish();

      expect(onBookEdge).not.toHaveBeenCalled();
    });

    it.each(["page", "navigation", null])(
      "is not reported when the turn moved (%s)",
      async (reason) => {
        const { moves, relocate, onBookEdge, finish } = setup(paginatorAt({ atEnd: true }));

        moves.turn("next");
        relocate(reason);
        await finish();

        expect(onBookEdge).not.toHaveBeenCalled();
      },
    );

    it.each([
      // foliate-js has the new section's index by then, but shows nothing yet.
      ["a touch swipe is still loading a section", { pages: 1 }],
      // It then finds no section before or behind.
      ["foliate-js lost its section to a failed load", { index: undefined }],
    ])("is not reported while %s", async (_, state) => {
      const { moves, onBookEdge, finish } = setup(
        paginatorAt({ atStart: true, atEnd: true, ...state }),
      );

      moves.turn("next");
      await finish();
      moves.turn("previous");
      await finish();

      expect(onBookEdge).not.toHaveBeenCalled();
    });

    // A font that finished loading lays the same page out again.
    it("is reported when only the layout was refreshed", async () => {
      const { moves, relocate, onBookEdge, finish } = setup(paginatorAt({ atEnd: true }));

      moves.turn("next");
      relocate("anchor");
      await finish();

      expect(onBookEdge).toHaveBeenCalledOnce();
    });

    it("is reported again after a turn that moved", async () => {
      const { moves, relocate, onBookEdge, finish } = setup(paginatorAt({ atEnd: true }));

      moves.turn("next");
      relocate("page");
      await finish();
      moves.turn("next");
      await finish();

      expect(onBookEdge).toHaveBeenCalledOnce();
    });

    it("is not reported when the turn may not leave the book", async () => {
      const { moves, onBookEdge, finish } = setup(paginatorAt({ atEnd: true }));

      moves.turn("next", false);
      await finish();

      expect(onBookEdge).not.toHaveBeenCalled();
    });
  });

  describe("one move at a time", () => {
    it.each(["turn", "jump"] as const)("drops a turn made during a %s", async (running) => {
      const { moves, view, onBookEdge, finish } = setup(paginatorAt({ atEnd: true }));
      if (running === "turn") {
        moves.turn("previous", false);
      } else {
        moves.jump(1);
      }

      moves.turn("next");
      await finish();

      expect(view.next).not.toHaveBeenCalled();
      expect(onBookEdge).not.toHaveBeenCalled();
    });

    it("makes a jump asked for during a turn after it, and takes the turn for no end", async () => {
      const { moves, view, onBookEdge, finish } = setup(paginatorAt({ atEnd: true }));

      moves.turn("next");
      moves.jump("epubcfi(/6/4)");
      expect(view.goTo).not.toHaveBeenCalled();
      await finish();

      expect(view.goTo.mock.calls).toEqual([["epubcfi(/6/4)"]]);
      expect(onBookEdge).not.toHaveBeenCalled();
    });

    it("keeps only the latest of the jumps that wait", async () => {
      const { moves, view, finish } = setup();

      moves.jump(1);
      moves.jump(2);
      moves.jump(0);
      await finish();
      await finish();

      expect(view.goTo.mock.calls).toEqual([[1], [0]]);
    });

    it("goes on after a failed jump", async () => {
      const { moves, view, fail } = setup();

      moves.jump(1);
      moves.jump(2);
      await fail(new Error("boom"));

      expect(view.goTo.mock.calls).toEqual([[1], [2]]);
    });

    it("goes to a fraction of the book", async () => {
      const { moves, view, fail } = setup();

      moves.jump({ fraction: 1 });
      expect(view.goToFraction.mock.calls).toEqual([[1]]);
      await fail(new Error("boom"));

      expect(error).toHaveBeenCalledWith(expect.stringContaining("fraction(1)"));
    });

    it("tells whether a move runs", async () => {
      const { moves, finish } = setup();

      expect(moves.isMoving()).toBe(false);
      moves.jump(1);
      expect(moves.isMoving()).toBe(true);
      await finish();

      expect(moves.isMoving()).toBe(false);
    });
  });

  describe("a move that is held", () => {
    it("makes the others wait", async () => {
      const { moves, view, onBookEdge } = setup(paginatorAt({ atEnd: true }));
      const opening = defer();

      const held = moves.hold(opening.promise);
      moves.turn("next");
      moves.jump(3);
      expect(view.goTo).not.toHaveBeenCalled();
      opening.resolve();
      await held;
      await flush();

      expect(view.goTo.mock.calls).toEqual([[3]]);
      expect(view.next).not.toHaveBeenCalled();
      expect(onBookEdge).not.toHaveBeenCalled();
    });

    it("sends nothing more when it failed", async () => {
      const { moves, view } = setup();
      const opening = defer();

      const held = moves.hold(opening.promise);
      moves.jump(3);
      opening.reject(new Error("boom"));

      await expect(held).rejects.toThrow("boom");
      await flush();
      moves.turn("next");
      expect(view.goTo).not.toHaveBeenCalled();
      expect(view.next).not.toHaveBeenCalled();
    });
  });

  describe("a move that never ends", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    it("asks once to reopen the book when it is pressed on for too long", async () => {
      const { moves, view, onStuck, onBookEdge, finish } = setup(paginatorAt({ atEnd: true }));

      moves.turn("next");
      vi.advanceTimersByTime(14_999);
      moves.turn("next");
      expect(onStuck).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(onStuck).not.toHaveBeenCalled();
      moves.turn("next");
      moves.turn("next");
      expect(onStuck).toHaveBeenCalledOnce();

      // It ends after all.
      await finish();
      expect(onBookEdge).not.toHaveBeenCalled();
      expect(view.next).toHaveBeenCalledOnce();
    });

    // foliate-js stays locked after it, and every later move would end without an effect.
    it("is what a failed turn leaves behind", async () => {
      const { moves, view, onStuck, onBookEdge, fail } = setup(paginatorAt({ atEnd: true }));

      moves.turn("next");
      moves.jump(1);
      await fail(new Error("boom"));

      expect(error).toHaveBeenCalledWith(expect.stringContaining("boom"));
      expect(onStuck).toHaveBeenCalledOnce();
      expect(onBookEdge).not.toHaveBeenCalled();
      expect(view.goTo).not.toHaveBeenCalled();
    });

    it("asks nothing when a turn fails because the view is gone", async () => {
      const { moves, onStuck, fail } = setup();

      moves.turn("next");
      moves.cancel();
      await fail(new Error("boom"));

      expect(onStuck).not.toHaveBeenCalled();
    });

    it("asks to reopen on a jump too, and does not keep it", async () => {
      const { moves, view, onStuck, finish } = setup();

      moves.jump(1);
      vi.advanceTimersByTime(15_000);
      moves.jump(2);
      expect(onStuck).toHaveBeenCalledOnce();
      await finish();

      expect(view.goTo.mock.calls).toEqual([[1]]);
    });

    it("counts the time of a waiting jump from its own start", async () => {
      const { moves, onStuck, finish } = setup();

      moves.turn("next");
      moves.jump(1);
      vi.advanceTimersByTime(10_000);
      await finish();
      vi.advanceTimersByTime(10_000);
      moves.turn("next");

      expect(onStuck).not.toHaveBeenCalled();
    });
  });

  it("does nothing more once cancelled", async () => {
    const { moves, view, onBookEdge, finish } = setup(paginatorAt({ atEnd: true }));

    moves.turn("next");
    moves.cancel();
    await finish();
    moves.turn("next");
    moves.jump(1);
    await flush();

    expect(onBookEdge).not.toHaveBeenCalled();
    expect(view.next).toHaveBeenCalledOnce();
    expect(view.goTo).not.toHaveBeenCalled();
  });

  it("drops the waiting jump once cancelled", async () => {
    const { moves, view, finish } = setup();

    moves.turn("next");
    moves.jump(1);
    moves.cancel();
    await finish();

    expect(view.goTo).not.toHaveBeenCalled();
  });
});
