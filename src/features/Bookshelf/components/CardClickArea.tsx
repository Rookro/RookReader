import { Box, type SxProps, type Theme } from "@mui/material";
import TouchRipple, {
  type TouchRippleActions,
  type TouchRippleProps,
} from "@mui/material/ButtonBase/TouchRipple";
import { type ForwardRefExoticComponent, type ReactNode, type RefAttributes, useRef } from "react";

// MUI types the export as a render function; at runtime it is a forwardRef component.
const Ripple = TouchRipple as unknown as ForwardRefExoticComponent<
  TouchRippleProps & RefAttributes<TouchRippleActions>
>;

/** Props for {@link CardClickArea}. */
export interface CardClickAreaProps {
  /** Called on a click. */
  onClick: (e: React.MouseEvent) => void;
  /** Styles for the area. */
  sx?: SxProps<Theme>;
  children: ReactNode;
}

/**
 * The clickable face of a grid card, with `CardActionArea`'s ripple and hover look but no button
 * role and no tab stop: the grid keeps the keyboard focus, and a click focuses the grid.
 */
export default function CardClickArea({ onClick, sx, children }: CardClickAreaProps) {
  const ripple = useRef<TouchRippleActions>(null);
  return (
    <Box
      onClick={onClick}
      // Only the primary button clicks; a context menu or a drag takes the release away.
      onMouseDown={(e) => {
        if (e.button === 0) {
          ripple.current?.start(e);
        }
      }}
      onMouseUp={(e) => ripple.current?.stop(e)}
      onMouseLeave={(e) => ripple.current?.stop(e)}
      onContextMenu={(e) => ripple.current?.stop(e)}
      onDragLeave={(e) => ripple.current?.stop(e)}
      sx={[
        {
          position: "relative",
          cursor: "pointer",
          userSelect: "none",
          "&::after": {
            content: '""',
            position: "absolute",
            inset: 0,
            pointerEvents: "none",
            bgcolor: "action.hover",
            opacity: 0,
          },
          // The whole card, which may hold more than this area, such as the selection mark.
          ".MuiCard-root:hover &::after": { opacity: 1 },
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      {children}
      <Ripple ref={ripple} />
    </Box>
  );
}
