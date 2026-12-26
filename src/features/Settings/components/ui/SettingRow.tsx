import { Box, ListItem, ListItemIcon, ListItemText } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import { type ReactNode, useId } from "react";

/** The ids of a row's texts, for the control's `aria-labelledby` and `aria-describedby`. */
export interface SettingRowIds {
  /** The id of the title. */
  labelId: string;
  /** The id of the description; undefined when the row has none. */
  descriptionId: string | undefined;
}

/** Props for the SettingRow component. */
export interface SettingRowProps {
  /** The icon before the texts. */
  icon?: ReactNode;
  /** The setting's title. */
  primaryText: string;
  /** The setting's description. */
  secondaryText?: string;
  /** Styles of the description. */
  secondaryTextSx?: SxProps<Theme>;
  /** Whether the control takes the free width, as a path box does. */
  fillWidth?: boolean;
  /** Styles of the row. */
  sx?: SxProps<Theme>;
  /** Renders the control from the ids of the texts that name and describe it. */
  children: (ids: SettingRowIds) => ReactNode;
}

/**
 * A row of the settings: icon, title and description, and the control at the right end. A
 * control that does not fit beside the texts moves to the next line.
 */
export default function SettingRow({
  icon,
  primaryText,
  secondaryText,
  secondaryTextSx,
  fillWidth = false,
  sx,
  children,
}: SettingRowProps) {
  const labelId = useId();
  const secondaryId = useId();
  const descriptionId = secondaryText ? secondaryId : undefined;

  return (
    <ListItem sx={[{ flexWrap: "wrap" }, ...(Array.isArray(sx) ? sx : [sx])]}>
      {icon && <ListItemIcon>{icon}</ListItemIcon>}
      <ListItemText
        primary={primaryText}
        secondary={secondaryText}
        slotProps={{
          primary: { id: labelId },
          secondary: { id: descriptionId, sx: secondaryTextSx },
        }}
        sx={{ flex: fillWidth ? "1 1 120px" : "1 1 200px", marginRight: "10px" }}
      />
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          flex: fillWidth ? "4 1 260px" : "0 1 auto",
          marginLeft: "auto",
          minWidth: 0,
          maxWidth: "100%",
        }}
      >
        {children({ labelId, descriptionId })}
      </Box>
    </ListItem>
  );
}
