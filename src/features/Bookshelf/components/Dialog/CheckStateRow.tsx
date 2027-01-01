import { Box, Checkbox, ListItem, ListItemIcon, ListItemText } from "@mui/material";
import type { ReactNode } from "react";
import type { CheckState } from "../../utils/checkSelection";

/** Props for the CheckStateRow component. */
export interface CheckStateRowProps {
  /** The icon before the name. */
  icon: ReactNode;
  /** The item's name, which also names the checkbox. */
  name: string;
  /** Whether all, some or none of the edited books have the item. */
  state: CheckState;
  /** Moves the item to its next state. */
  onToggle: () => void;
}

/**
 * A row of a dialog that sets items (tags, collections, …) on books. The whole row is the
 * checkbox's label, so a click anywhere on it toggles the item.
 */
export default function CheckStateRow({ icon, name, state, onToggle }: CheckStateRowProps) {
  return (
    <ListItem disablePadding>
      <Box
        component="label"
        sx={{
          display: "flex",
          alignItems: "center",
          width: "100%",
          paddingX: 2,
          cursor: "pointer",
          "&:hover": { bgcolor: "action.hover" },
          // Not :focus-visible, which the shim for WebKitGTK corrects in script only.
          "&:has(.Mui-focusVisible)": { bgcolor: "action.focus" },
        }}
      >
        <ListItemIcon sx={{ minWidth: "auto", marginRight: "12px", color: "text.secondary" }}>
          {icon}
        </ListItemIcon>
        <ListItemText primary={name} />
        <Checkbox
          edge="end"
          onChange={onToggle}
          checked={state === "checked"}
          indeterminate={state === "mixed"}
        />
      </Box>
    </ListItem>
  );
}
