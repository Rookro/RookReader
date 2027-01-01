import { Box } from "@mui/material";
import type { ReactNode } from "react";

/** Props for {@link ScreenPill}. */
export interface ScreenPillProps {
  /** The text, and an icon if any. */
  children: ReactNode;
  /** For a pill that is its own live region. */
  role?: "status";
}

/** A short text over the page, at the top center, for full screen. It takes no pointer events. */
export default function ScreenPill({ children, role }: ScreenPillProps) {
  return (
    <Box
      role={role}
      sx={(theme) => ({
        position: "absolute",
        // Where the toolbar would be: the update notice stands right below that.
        top: 8,
        left: "50%",
        transform: "translateX(-50%)",
        // Else `left` would leave it only half of the width.
        width: "max-content",
        maxWidth: "calc(100% - 16px)",
        // Above the loupe and the bars.
        zIndex: theme.zIndex.appBar + 2,
        pointerEvents: "none",
        padding: "4px 16px",
        borderRadius: 4,
        bgcolor: "rgba(20, 20, 20, 0.88)",
        color: "common.white",
        fontSize: "0.875rem",
        textAlign: "center",
      })}
    >
      {children}
    </Box>
  );
}
