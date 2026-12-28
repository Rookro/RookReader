import { type CfiPoint, collapse, compare, parse } from "foliate-js/epubcfi.js";

/** Whether a point is an element; a point in text ends in an odd step. */
const isElement = (point: CfiPoint): boolean => {
  const step = point.at(-1)?.at(-1);
  return step !== undefined && step.index % 2 === 0;
};

/**
 * Whether `inner` is the very beginning of `element`. foliate-js names a paragraph by its
 * element while all of it is on the screen, and by its first text once it goes on to the next.
 */
const isBeginningOf = (element: CfiPoint, inner: CfiPoint): boolean => {
  const steps = element.at(-1) ?? [];
  const innerSteps = inner.at(-1) ?? [];
  return (
    compare(element, [...inner.slice(0, -1), innerSteps.slice(0, steps.length)]) === 0 &&
    // The first text (1) or the first element (2) of each element on the way.
    innerSteps.slice(steps.length).every(({ index, offset }) => index <= 2 && !offset)
  );
};

/**
 * Whether the place a CFI starts at is on the screen of a novel.
 *
 * @param cfi - The CFI of a place, such as a bookmark's. Of a range, only the start counts: the
 *   rest may be on the next screen after the font or the window changed.
 * @param screen - The CFI of the range on the screen.
 * @returns Whether the place is on the screen.
 */
export const isCfiOnScreen = (cfi: string, screen: string): boolean => {
  const place = collapse(parse(cfi));
  const range = parse(screen);
  const start = collapse(range);
  const end = collapse(range, true);
  const toStart = compare(place, start);
  if (toStart <= 0) {
    return toStart === 0 || isBeginningOf(place, start);
  }
  // The next screen starts where this one ends in text. foliate-js ends a screen at an element,
  // such as a picture, only when all of it is shown.
  const toEnd = compare(place, end);
  return toEnd < 0 || (toEnd === 0 && isElement(end));
};

/**
 * Where to send foliate-js for a stored CFI.
 *
 * It scrolls to the rectangles of the range, and a range from an element to a picture inside it,
 * as on a screen with only that picture, has none. The start alone brings it to the element. Any
 * other range stays: from a single point in text, foliate-js can go to the character before it.
 *
 * @param cfi - The stored CFI.
 * @returns The CFI to go to.
 */
export const jumpTarget = (cfi: string): string => {
  const range = parse(cfi);
  const isIntoElement =
    "parent" in range && range.start.flat().length === 0 && isElement(collapse(range, true));
  return isIntoElement ? collapse(cfi) : cfi;
};
