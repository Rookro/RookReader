import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createEdgeBars, type Edge, type ShownEdges } from "./edgeBars";

const SIZE = { width: 1000, height: 800 };
const MIDDLE = { x: 500, y: 400 };
const NONE: ShownEdges = { top: false, bottom: false, left: false };
const BAR_SIZES: Record<Edge, number> = { top: 40, bottom: 34, left: 40 };

describe("createEdgeBars", () => {
  const onChange = vi.fn<(shown: ShownEdges) => void>();
  const setup = () => {
    const bars = createEdgeBars({ sizeOf: (edge) => BAR_SIZES[edge], onChange });
    return { bars, move: (x: number, y: number) => bars.move({ x, y }, SIZE) };
  };
  const shown = () => onChange.mock.lastCall?.[0] ?? NONE;

  beforeEach(() => {
    vi.useFakeTimers();
    onChange.mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ["top", 500, 5],
    ["bottom", 500, 795],
    ["left", 5, 400],
  ] as const)("shows the %s bar after the pointer rested there for 100 ms", (edge, x, y) => {
    const { move } = setup();
    move(x, y);
    vi.advanceTimersByTime(99);
    expect(onChange).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onChange).toHaveBeenCalledExactlyOnceWith({ ...NONE, [edge]: true });
  });

  it.each([
    [500, 6],
    [500, 793],
    [6, 400],
  ])("shows nothing for a pointer beside the edge (%i, %i)", (x, y) => {
    const { move } = setup();
    move(x, y);
    vi.advanceTimersByTime(1000);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("counts from the first move into the edge, and starts again after a move out of it", () => {
    const { move } = setup();
    move(500, 2);
    vi.advanceTimersByTime(60);
    move(510, 0);
    vi.advanceTimersByTime(40);
    expect(shown().top).toBe(true);

    move(MIDDLE.x, MIDDLE.y);
    vi.advanceTimersByTime(400);
    move(2, 400);
    vi.advanceTimersByTime(60);
    move(50, 400);
    vi.advanceTimersByTime(1000);
    expect(shown()).toEqual(NONE);
  });

  it.each([
    [0, 0, "top"],
    [0, 799, "bottom"],
  ] as const)("shows only the horizontal bar in the corner (%i, %i)", (x, y, edge) => {
    const { move } = setup();
    move(x, y);
    vi.advanceTimersByTime(1000);
    expect(shown()).toEqual({ ...NONE, [edge]: true });
  });

  it.each([
    ["top", [500, 0], [500, 55], [500, 57]],
    ["bottom", [500, 799], [500, 751], [500, 749]],
    ["left", [0, 400], [55, 400], [57, 400]],
  ] as const)(
    "keeps the %s bar near the pointer and hides it 400 ms after",
    (edge, at, near, off) => {
      const { move } = setup();
      move(at[0], at[1]);
      vi.advanceTimersByTime(100);
      move(near[0], near[1]);
      vi.advanceTimersByTime(5000);
      expect(shown()[edge]).toBe(true);

      move(off[0], off[1]);
      vi.advanceTimersByTime(399);
      expect(shown()[edge]).toBe(true);
      vi.advanceTimersByTime(1);
      expect(shown()[edge]).toBe(false);
    },
  );

  it("keeps a bar the pointer comes back to in time", () => {
    const { move } = setup();
    move(500, 0);
    vi.advanceTimersByTime(100);
    move(500, 300);
    vi.advanceTimersByTime(300);
    move(500, 20);
    vi.advanceTimersByTime(5000);
    expect(shown().top).toBe(true);
  });

  it.each([
    ["no point", null],
    ["a drag released above it", { x: 500, y: -3 }],
    ["a drag released right of it", { x: 1200, y: 3 }],
  ])("hides the bars when the pointer is outside the window (%s)", (_, point) => {
    const { bars, move } = setup();
    move(500, 0);
    vi.advanceTimersByTime(100);
    bars.move(point, SIZE);
    vi.advanceTimersByTime(400);
    expect(shown()).toEqual(NONE);
  });

  it("shows no bar at an edge that was pressed until the pointer has left it", () => {
    const { bars, move } = setup();
    move(2, 400);
    vi.advanceTimersByTime(50);
    // Two page turns with a small move between.
    bars.press();
    move(2, 400);
    vi.advanceTimersByTime(1000);
    move(3, 401);
    bars.press();
    move(3, 401);
    vi.advanceTimersByTime(1000);
    expect(onChange).not.toHaveBeenCalled();

    move(20, 400);
    move(2, 400);
    vi.advanceTimersByTime(100);
    expect(shown().left).toBe(true);
  });

  it("leaves a shown bar on a press in it", () => {
    const { bars, move } = setup();
    move(500, 0);
    vi.advanceTimersByTime(100);
    bars.press();
    move(500, 0);
    vi.advanceTimersByTime(5000);
    expect(shown().top).toBe(true);
  });

  it("shows a held bar at once and keeps it without the pointer", () => {
    const { bars, move } = setup();
    bars.hold("top", true);
    expect(shown().top).toBe(true);
    move(MIDDLE.x, MIDDLE.y);
    vi.advanceTimersByTime(5000);
    expect(shown().top).toBe(true);

    bars.hold("top", false);
    vi.advanceTimersByTime(399);
    expect(shown().top).toBe(true);
    vi.advanceTimersByTime(1);
    expect(shown().top).toBe(false);
  });

  it("keeps a bar that is no longer held while the pointer is on it", () => {
    const { bars, move } = setup();
    move(500, 0);
    vi.advanceTimersByTime(100);
    bars.hold("top", true);
    bars.hold("top", false);
    vi.advanceTimersByTime(5000);
    expect(shown().top).toBe(true);
  });

  it("forgets everything on a reset", () => {
    const { bars, move } = setup();
    bars.hold("bottom", true);
    move(500, 0);
    bars.reset();
    expect(shown()).toEqual(NONE);
    expect(vi.getTimerCount()).toBe(0);
    onChange.mockClear();
    bars.reset();
    expect(onChange).not.toHaveBeenCalled();
  });
});
