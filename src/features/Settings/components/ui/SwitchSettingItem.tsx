import { ListItem, ListItemIcon, ListItemText, Switch, type SwitchProps } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import { type ReactNode, useId } from "react";

export interface SwitchSettingItemProps
  extends Omit<SwitchProps, "onChange" | "checked" | "defaultChecked"> {
  icon?: ReactNode;
  primaryText: string;
  secondaryText?: string;
  checked?: boolean;
  defaultChecked?: boolean;
  onChange: (event: React.ChangeEvent<HTMLInputElement>, checked: boolean) => void;
  secondaryActionSx?: SxProps<Theme>;
  sx?: SxProps<Theme>;
}

export default function SwitchSettingItem({
  icon,
  primaryText,
  secondaryText,
  checked,
  defaultChecked,
  onChange,
  secondaryActionSx,
  sx,
  slotProps,
  ...switchProps
}: SwitchSettingItemProps) {
  const labelId = useId();
  const descriptionId = useId();

  return (
    <ListItem
      sx={sx}
      secondaryAction={
        <Switch
          edge="end"
          checked={checked}
          defaultChecked={defaultChecked}
          onChange={onChange}
          sx={secondaryActionSx}
          {...switchProps}
          slotProps={{
            ...slotProps,
            input: {
              "aria-labelledby": labelId,
              "aria-describedby": secondaryText ? descriptionId : undefined,
              ...slotProps?.input,
            },
          }}
        />
      }
    >
      {icon && <ListItemIcon>{icon}</ListItemIcon>}
      <ListItemText
        primary={primaryText}
        secondary={secondaryText}
        slotProps={{ primary: { id: labelId }, secondary: { id: descriptionId } }}
        sx={{ marginRight: 3 }}
      />
    </ListItem>
  );
}
