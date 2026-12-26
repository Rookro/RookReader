import { Autocomplete, TextField } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import type { ReactNode } from "react";
import SettingRow from "./SettingRow";

export interface AutocompleteOption {
  label: string;
  value: string;
}

export interface AutocompleteSettingItemProps {
  icon?: ReactNode;
  primaryText: string;
  secondaryText?: string;
  secondaryTextSx?: SxProps<Theme>;
  options: AutocompleteOption[];
  value: string;
  onChange: (value: string) => void;
  renderOption?: (
    props: React.HTMLAttributes<HTMLLIElement>,
    option: AutocompleteOption,
  ) => React.ReactNode;
  noOptionsText?: ReactNode;
  sx?: SxProps<Theme>;
}

export default function AutocompleteSettingItem({
  icon,
  primaryText,
  secondaryText,
  secondaryTextSx,
  options,
  value,
  onChange,
  renderOption,
  noOptionsText,
  sx,
}: AutocompleteSettingItemProps) {
  const selectedOption = options.find((opt) => opt.value === value);

  return (
    <SettingRow
      icon={icon}
      primaryText={primaryText}
      secondaryText={secondaryText}
      secondaryTextSx={secondaryTextSx}
      sx={sx}
    >
      {({ labelId, descriptionId }) => (
        <Autocomplete
          options={options}
          getOptionLabel={(option) => option.label}
          value={selectedOption}
          onChange={(_, newValue) => {
            if (newValue) {
              onChange(newValue.value);
            }
          }}
          renderOption={renderOption}
          noOptionsText={noOptionsText}
          disableClearable
          size="small"
          sx={{ width: 250 }}
          slotProps={{ listbox: { "aria-labelledby": labelId } }}
          renderInput={(params) => (
            <TextField
              {...params}
              variant="standard"
              slotProps={{
                ...params.slotProps,
                htmlInput: {
                  ...params.slotProps.htmlInput,
                  "aria-labelledby": labelId,
                  "aria-describedby": descriptionId,
                },
              }}
            />
          )}
        />
      )}
    </SettingRow>
  );
}
