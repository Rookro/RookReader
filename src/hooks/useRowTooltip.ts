import { useCallback, useState } from "react";
import { useTooltipShown } from "./useViewShown";

/** Props for the app `Tooltip` on a list row, from {@link useRowTooltip}. */
export interface RowTooltipProps {
  /** Whether the tooltip is shown. */
  open: boolean;
  /** Always on, so MUI keeps tracking the pointer; `slotProps` pins the keyboard's tooltip to the row. */
  followCursor: true;
  /** Marks the row as hovered; MUI calls it after its enter delay. */
  onOpen: () => void;
  /** Marks the row as no longer hovered; MUI calls it after its leave delay. */
  onClose: () => void;
  /** Receives the row element; MUI's `Tooltip` forwards its `ref` to its child. */
  ref: (row: HTMLElement | null) => void;
  /** Present only while the tooltip is anchored to the row. */
  slotProps?: { popper: { anchorEl: HTMLElement } };
}

/**
 * Controls a list row's tooltip, so the keyboard's active row shows it beside the row while a
 * hovered row shows it at the cursor, as an uncontrolled tooltip does. A tooltip keeps the anchor
 * it was shown with while it fades out. The tooltip is closed while its view is hidden.
 *
 * @param keyboardActive - Whether the row is the keyboard's active row in a focused list.
 * @returns Props to spread onto the row's app `Tooltip`.
 */
export function useRowTooltip(keyboardActive: boolean): RowTooltipProps {
  const shown = useTooltipShown();
  const [hovered, setHovered] = useState(false);
  const onOpen = useCallback(() => setHovered(true), []);
  const onClose = useCallback(() => setHovered(false), []);
  const [row, setRow] = useState<HTMLElement | null>(null);
  // A closing tooltip keeps the anchor it was shown with.
  const [followsCursor, setFollowsCursor] = useState(!keyboardActive);
  // A hidden view gets no mouseleave, so the row forgets the hover.
  if (!shown && hovered) {
    setHovered(false);
  }
  // While hidden, the anchor stays as it was, so a fading tooltip does not jump to the row.
  const next = !shown ? followsCursor : hovered ? true : keyboardActive ? false : followsCursor;
  if (next !== followsCursor) {
    setFollowsCursor(next);
  }
  return {
    open: shown && (hovered || keyboardActive),
    followCursor: true,
    onOpen,
    onClose,
    ref: setRow,
    ...(!next && row ? { slotProps: { popper: { anchorEl: row } } } : {}),
  };
}
