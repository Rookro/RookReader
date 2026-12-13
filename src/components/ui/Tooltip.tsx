import { Tooltip as MuiTooltip, type TooltipProps } from "@mui/material";
import { useLayoutEffect, useRef, useState } from "react";
import { useTooltipShown } from "../../hooks/useViewShown";

/**
 * MUI's `Tooltip`, closed while the view it is in is hidden. A hidden view gets no `mouseleave` or
 * `blur`, so MUI alone would keep its tooltip shown over the other view.
 *
 * MUI is always controlled here, so its handling of a disabled child does not apply: wrap a child
 * that can be disabled in a `span`, as MUI recommends.
 *
 * @param props - MUI's tooltip props.
 */
export default function Tooltip({ open, onOpen, onClose, slotProps, ...props }: TooltipProps) {
  const shown = useTooltipShown();
  const shownRef = useRef(shown);
  useLayoutEffect(() => {
    shownRef.current = shown;
  }, [shown]);
  const isControlled = open !== undefined;
  const [isOpen, setIsOpen] = useState(false);
  // A hidden view gets no mouseleave or blur, so its tooltip forgets the hover.
  if (!shown && isOpen) {
    setIsOpen(false);
  }

  return (
    <MuiTooltip
      {...props}
      // A hidden anchor measures at (0,0), so a fade would show the tooltip at the window's corner.
      slotProps={shown ? slotProps : { ...slotProps, transition: { timeout: 0 } }}
      open={shown && (isControlled ? open : isOpen)}
      onOpen={(event) => {
        // MUI's enter delay calls the handler of the render that started it.
        if (!shownRef.current) {
          return;
        }
        if (!isControlled) {
          setIsOpen(true);
        }
        onOpen?.(event);
      }}
      onClose={(event) => {
        if (!isControlled) {
          setIsOpen(false);
        }
        onClose?.(event);
      }}
    />
  );
}
