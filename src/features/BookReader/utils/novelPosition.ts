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

/** Whether a node has no box; for a text, its own, as its parent may have none and still show it. */
const isHidden = (node: Node, range: Range): boolean => {
  if (node.nodeType === Node.ELEMENT_NODE) {
    return (node as Element).getClientRects().length === 0;
  }
  const text = range.cloneRange();
  text.selectNodeContents(node);
  return text.getClientRects().length === 0;
};

/**
 * Whether foliate-js's range of the screen may reach over other screens.
 *
 * It takes hidden elements, whose boxes are all zeros, for visible ones on the first screen of a
 * section, or on the last one when the text runs from right to left in horizontal lines. The
 * range then starts or ends at an element that can be anywhere in the section.
 *
 * @param range - The range on the screen, in the section's document.
 * @returns Whether it starts or ends at something hidden.
 */
export const isRangeTooLong = (range: Range | undefined): boolean =>
  range !== undefined &&
  (isHidden(range.startContainer, range) || isHidden(range.endContainer, range));

/**
 * Whether the place a CFI starts at is on the screen of a novel.
 *
 * @param cfi - The CFI of a place, such as a bookmark's. Of a range, only the start counts: the
 *   rest may be on the next screen after the font or the window changed.
 * @param screen - The CFI of the range on the screen.
 * @param isScreenTooLong - Whether that range may reach over other screens, see
 *   {@link isRangeTooLong}. Only a place at its very start counts then.
 * @returns Whether the place is on the screen.
 */
export const isCfiOnScreen = (cfi: string, screen: string, isScreenTooLong = false): boolean => {
  const place = collapse(parse(cfi));
  const range = parse(screen);
  const start = collapse(range);
  const toStart = compare(place, start);
  if (toStart <= 0) {
    return toStart === 0 || isBeginningOf(place, start);
  }
  if (isScreenTooLong) {
    return isBeginningOf(start, place);
  }
  // The next screen starts where this one ends in text. foliate-js ends a screen at an element,
  // such as a picture, only when all of it is shown.
  const end = collapse(range, true);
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
