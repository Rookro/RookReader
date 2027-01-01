import { type MouseEvent, useCallback, useState } from "react";
import { useTooltipShown } from "./useViewShown";

/** What {@link usePointedPart} returns. */
export interface PointedPart {
  /** The attribute's value of the part the pointer was last on, or null when it was elsewhere. */
  part: string | null;
  /** Whether the pointer is on the element. */
  isPointerIn: boolean;
  /** For the element. */
  onMouseOver: (e: MouseEvent) => void;
  /** For the element. */
  onMouseLeave: () => void;
}

/**
 * Tracks which marked part of an element the pointer is on, for an element whose one tooltip
 * says something else on its parts.
 *
 * `part` outlives the pointer, so the tooltip keeps its content while it fades out.
 *
 * @param attribute - The attribute that marks the parts, such as `data-tag-index`.
 * @returns The part, whether the pointer is on the element, and the handlers for the element.
 */
export function usePointedPart(attribute: string): PointedPart {
  const shown = useTooltipShown();
  const [part, setPart] = useState<string | null>(null);
  const [isPointerIn, setIsPointerIn] = useState(false);
  // A hidden view gets no mouseleave, so the element forgets the pointer.
  if (!shown && (isPointerIn || part !== null)) {
    setIsPointerIn(false);
    setPart(null);
  }

  const onMouseOver = useCallback(
    (e: MouseEvent) => {
      const marked = e.target instanceof Element ? e.target.closest(`[${attribute}]`) : null;
      setIsPointerIn(true);
      setPart(marked?.getAttribute(attribute) ?? null);
    },
    [attribute],
  );
  const onMouseLeave = useCallback(() => setIsPointerIn(false), []);

  return { part, isPointerIn, onMouseOver, onMouseLeave };
}
