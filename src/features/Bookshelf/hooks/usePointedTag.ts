import { type MouseEvent, useCallback, useState } from "react";
import { useTooltipShown } from "../../../hooks/useViewShown";

/** What {@link usePointedTag} returns. */
export interface PointedTag {
  /** The `data-tag-index` the pointer was last on in the card, or null when it was elsewhere. */
  pointedTag: number | null;
  /** Whether the pointer is on the card. */
  isPointerIn: boolean;
  /** For the card. */
  onMouseOver: (e: MouseEvent) => void;
  /** For the card. */
  onMouseLeave: () => void;
}

/**
 * Tracks which of a card's tag dots the pointer is on.
 *
 * `pointedTag` outlives the pointer, so a tooltip that names the tags keeps its content while it
 * fades out.
 *
 * @returns The dot, whether the pointer is on the card, and the handlers for the card.
 */
export function usePointedTag(): PointedTag {
  const shown = useTooltipShown();
  const [pointedTag, setPointedTag] = useState<number | null>(null);
  const [isPointerIn, setIsPointerIn] = useState(false);
  // A hidden view gets no mouseleave, so the card forgets the pointer.
  if (!shown && (isPointerIn || pointedTag !== null)) {
    setIsPointerIn(false);
    setPointedTag(null);
  }

  const onMouseOver = useCallback((e: MouseEvent) => {
    const dot = e.target instanceof Element ? e.target.closest("[data-tag-index]") : null;
    setIsPointerIn(true);
    setPointedTag(dot ? Number(dot.getAttribute("data-tag-index")) : null);
  }, []);
  const onMouseLeave = useCallback(() => setIsPointerIn(false), []);

  return { pointedTag, isPointerIn, onMouseOver, onMouseLeave };
}
