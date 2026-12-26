import { Select, type SelectChangeEvent, type SelectProps } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import type { ReactNode } from "react";
import SettingRow from "./SettingRow";

export interface SelectSettingItemProps<T = unknown> extends Omit<SelectProps<T>, "onChange"> {
  icon?: ReactNode;
  primaryText: string;
  secondaryText?: string;
  secondaryTextSx?: SxProps<Theme>;
  onChange: (event: SelectChangeEvent<T>, child: React.ReactNode) => void;
  children: ReactNode;
  sx?: SxProps<Theme>;
}

export default function SelectSettingItem<T>({
  icon,
  primaryText,
  secondaryText,
  secondaryTextSx,
  onChange,
  children,
  sx,
  ...selectProps
}: SelectSettingItemProps<T>) {
  return (
    <SettingRow
      icon={icon}
      primaryText={primaryText}
      secondaryText={secondaryText}
      secondaryTextSx={secondaryTextSx}
      sx={sx}
    >
      {({ labelId, descriptionId }) => (
        <Select
          variant="standard"
          onChange={onChange}
          size="small"
          autoWidth
          labelId={labelId}
          aria-describedby={descriptionId}
          // Lets a value wider than the row be shortened.
          sx={{ minWidth: 0 }}
          {...selectProps}
        >
          {children}
        </Select>
      )}
    </SettingRow>
  );
}
