import { Tooltip as MuiTooltip, type TooltipProps } from "@mui/material";
import { useLayoutEffect, useRef, useState } from "react";
import { useViewShown } from "../../hooks/useViewShown";

/**
 * MUI's `Tooltip`, closed while the view it is in is hidden. A hidden view gets no `mouseleave` or
 * `blur`, so MUI alone would keep its tooltip shown over the other view.
 *
 * @param props - MUI's tooltip props.
 */
export default function Tooltip({ open, onOpen, onClose, ...props }: TooltipProps) {
  const shown = useViewShown();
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
