import { describe, expect, it } from "vitest";
import { setActiveView } from "../../MainView/slice";
import reducer, {
  type AdjacentBookState,
  adjacentBookCancelled,
  adjacentBookConfirmed,
  adjacentBookInvalidated,
  adjacentBookNoticesShown,
  initialAdjacentBookState,
  noticePushed,
  offerMade,
  pressQueued,
  queuedTaken,
  resolutionEnded,
  resolutionStarted,
} from "./adjacentBookSlice";

const offer = {
  book: { filePath: "/b.zip", displayName: "B" },
  direction: "next" as const,
  fromSeries: false,
};

const busy: AdjacentBookState = {
  queued: { direction: "next" },
  resolvingId: 3,
  lastId: 4,
  pendingConfirm: offer,
  notices: [{ id: 4, kind: "error" }],
};

describe("adjacentBookSlice", () => {
  it("numbers notices and removes only those shown", () => {
    let s = reducer(initialAdjacentBookState, noticePushed({ kind: "none", direction: "next" }));
    s = reducer(s, noticePushed({ kind: "error" }));
    expect(s.notices.map((n) => n.id)).toEqual([1, 2]);

    s = reducer(s, adjacentBookNoticesShown(1));
    expect(s.notices).toEqual([{ id: 2, kind: "error" }]);
    expect(reducer(s, adjacentBookNoticesShown(1)).notices).toHaveLength(1);
  });

  it("keeps only the last queued press", () => {
    let s = reducer(initialAdjacentBookState, pressQueued({ direction: "next" }));
    s = reducer(s, pressQueued({ direction: "previous" }));
    expect(s.queued).toEqual({ direction: "previous" });
    expect(reducer(s, queuedTaken()).queued).toBeNull();
  });

  it("ends only the lookup it started", () => {
    const s = reducer(reducer(initialAdjacentBookState, resolutionStarted()), resolutionStarted());
    expect(s.resolvingId).toBe(2);
    expect(reducer(s, resolutionEnded(1)).resolvingId).toBe(2);
    expect(reducer(s, resolutionEnded(2)).resolvingId).toBeNull();
  });

  it("clears the offer when it is confirmed or cancelled", () => {
    const offered = reducer(initialAdjacentBookState, offerMade(offer));
    expect(offered.pendingConfirm).toEqual(offer);
    expect(reducer(offered, adjacentBookConfirmed()).pendingConfirm).toBeNull();
    expect(reducer(offered, adjacentBookCancelled()).pendingConfirm).toBeNull();
  });

  it.each([true, false])(
    "invalidation keeps the queued press only when asked (%s)",
    (keepQueued) => {
      const s = reducer(busy, adjacentBookInvalidated({ keepQueued }));
      expect(s).toEqual({
        ...busy,
        queued: keepQueued ? { direction: "next" } : null,
        resolvingId: null,
        pendingConfirm: null,
        notices: [],
      });
    },
  );

  it("drops everything when the bookshelf is shown, nothing when the reader is", () => {
    expect(reducer(busy, setActiveView("bookshelf"))).toEqual({
      ...busy,
      queued: null,
      resolvingId: null,
      pendingConfirm: null,
      notices: [],
    });
    expect(reducer(busy, setActiveView("reader"))).toEqual(busy);
  });
});
