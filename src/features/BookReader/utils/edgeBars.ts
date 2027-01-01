/** How close to an edge the pointer asks for the bar there, in px. */
const ZONE = 6;
/** How far off a shown bar the pointer may go and still keep it, in px. */
const KEEP_MARGIN = 16;
/** How long the pointer rests at an edge before the bar comes. */
const SHOW_MS = 100;
/** How long a bar stays after the pointer left it. */
const HIDE_MS = 400;

/** A screen edge that a bar comes back at. */
export type Edge = "top" | "bottom" | "left";

/** Which bars are shown. */
export type ShownEdges = Readonly<Record<Edge, boolean>>;

const EDGES: readonly Edge[] = ["top", "bottom", "left"];

/** No bar is shown. */
export const NO_EDGES: ShownEdges = { top: false, bottom: false, left: false };

/** Decides when the bars that full screen hides come back at the edges. */
export interface EdgeBars {
  /** The pointer is at `point` in a window of the size `size`; `null`, or a point beyond it, is outside. */
  move: (point: { x: number; y: number } | null, size: { width: number; height: number }) => void;
  /**
   * A mouse button was pressed. At an edge it turns a page: no bar comes there, in the way of the
   * next press, until the pointer has left the edge.
   */
  press: () => void;
  /** Shows a bar for as long as something in it is in use, or gives it back to the pointer. */
  hold: (edge: Edge, isHeld: boolean) => void;
  /** Hides every bar at once and forgets the timers. */
  reset: () => void;
}

/**
 * Creates the rules for the bars at the edges. A bar comes after the pointer rested at its edge
 * for a moment, so that a pointer on its way to another monitor or a click at the edge brings
 * none, and goes a moment after the pointer left it. In a corner the horizontal bar wins.
 *
 * @param options.sizeOf - A bar's height (top, bottom) or width (left) in px, wherever the bar is
 *   while it slides.
 * @param options.onChange - Called with the bars shown now, on each change.
 * @returns The rules, with no bar shown.
 */
export const createEdgeBars = ({
  sizeOf,
  onChange,
}: {
  sizeOf: (edge: Edge) => number;
  onChange: (shown: ShownEdges) => void;
}): EdgeBars => {
  let shown = NO_EDGES;
  const held = new Set<Edge>();
  const wanted = new Set<Edge>();
  const pressed = new Set<Edge>();
  const showTimers = new Map<Edge, ReturnType<typeof setTimeout>>();
  const hideTimers = new Map<Edge, ReturnType<typeof setTimeout>>();

  const stop = (timers: typeof showTimers, edge: Edge) => {
    clearTimeout(timers.get(edge));
    timers.delete(edge);
  };
  const start = (timers: typeof showTimers, edge: Edge, isShown: boolean, delay: number) => {
    if (!timers.has(edge)) {
      timers.set(
        edge,
        setTimeout(() => {
          timers.delete(edge);
          set(edge, isShown);
        }, delay),
      );
    }
  };
  const set = (edge: Edge, isShown: boolean) => {
    if (shown[edge] !== isShown) {
      shown = { ...shown, [edge]: isShown };
      onChange(shown);
    }
  };

  /** Starts or stops the edge's timers after what it depends on changed. */
  const update = (edge: Edge) => {
    if (held.has(edge) || wanted.has(edge)) {
      stop(hideTimers, edge);
      if (!shown[edge]) {
        start(showTimers, edge, true, SHOW_MS);
      }
    } else {
      stop(showTimers, edge);
      if (shown[edge]) {
        start(hideTimers, edge, false, HIDE_MS);
      }
    }
  };

  return {
    move: (point, { width, height }) => {
      const isInWindow =
        point !== null && point.x >= 0 && point.x < width && point.y >= 0 && point.y < height;
      for (const edge of EDGES) {
        // How many px lie between the pointer and the edge.
        const distance = isInWindow
          ? { top: point.y, bottom: height - 1 - point.y, left: point.x }[edge]
          : Number.POSITIVE_INFINITY;
        const isInCorner =
          edge === "left" && isInWindow && Math.min(point.y, height - 1 - point.y) < ZONE;
        const isAtEdge = distance < ZONE && !isInCorner;
        if (!isAtEdge) {
          pressed.delete(edge);
        }
        const isWanted =
          (isAtEdge && !pressed.has(edge)) ||
          (shown[edge] && distance < sizeOf(edge) + KEEP_MARGIN);
        if (isWanted) {
          wanted.add(edge);
        } else {
          wanted.delete(edge);
        }
        update(edge);
      }
    },
    press: () => {
      for (const edge of EDGES) {
        if (wanted.has(edge) && !shown[edge]) {
          pressed.add(edge);
          wanted.delete(edge);
          stop(showTimers, edge);
        }
      }
    },
    hold: (edge, isHeld) => {
      if (isHeld) {
        held.add(edge);
        stop(showTimers, edge);
        stop(hideTimers, edge);
        set(edge, true);
      } else {
        held.delete(edge);
        update(edge);
      }
    },
    reset: () => {
      held.clear();
      wanted.clear();
      pressed.clear();
      for (const edge of EDGES) {
        stop(showTimers, edge);
        stop(hideTimers, edge);
      }
      if (EDGES.some((edge) => shown[edge])) {
        shown = NO_EDGES;
        onChange(shown);
      }
    },
  };
};
