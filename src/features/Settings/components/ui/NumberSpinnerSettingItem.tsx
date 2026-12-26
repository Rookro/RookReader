import { Typography } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import { type ReactNode, useState } from "react";
import NumberSpinner from "../../../../components/ui/NumberSpinner";
import SettingRow from "./SettingRow";

export interface NumberSpinnerSettingItemProps {
  icon?: ReactNode;
  primaryText: string;
  secondaryText?: string;
  secondaryTextSx?: SxProps<Theme>;
  /** The stored value; the field shows it whenever it changes. */
  value: number;
  min?: number;
  max?: number;
  step?: number;
  error?: boolean;
  helperText?: string;
  onValueCommitted: (value: number | null) => void | Promise<void>;
  inputSx?: SxProps<Theme>;
  unit?: string;
  sx?: SxProps<Theme>;
}

export default function NumberSpinnerSettingItem({
  icon,
  primaryText,
  secondaryText,
  secondaryTextSx,
  value,
  min,
  max,
  step,
  error,
  helperText,
  onValueCommitted,
  inputSx,
  unit,
  sx,
}: NumberSpinnerSettingItemProps) {
  const [draft, setDraft] = useState<number | null>(value);
  const [shownValue, setShownValue] = useState(value);
  // While this field's own saves are on their way, the store reports the older ones.
  const [savesInFlight, setSavesInFlight] = useState(0);
  if (savesInFlight === 0 && value !== shownValue) {
    setShownValue(value);
    setDraft(value);
  }

  return (
    <SettingRow
      icon={icon}
      primaryText={primaryText}
      secondaryText={secondaryText}
      secondaryTextSx={secondaryTextSx}
      sx={sx}
    >
      {({ labelId, descriptionId }) => (
        <>
          <NumberSpinner
            aria-labelledby={labelId}
            aria-describedby={descriptionId}
            value={draft}
            onValueChange={setDraft}
            min={min}
            max={max}
            step={step}
            // Typed out-of-range values pass through to the backend (the validation source of
            // truth) so the inline error is shown; the step buttons/arrows still clamp to and
            // disable at min/max, which is purely a UI affordance.
            allowOutOfRange
            size="small"
            error={error}
            helperText={helperText}
            onValueCommitted={(committed) => {
              // A cleared field saves the default; until the store has it, show the stored value.
              if (committed === null) setDraft(value);
              setSavesInFlight((count) => count + 1);
              Promise.resolve(onValueCommitted(committed)).finally(() =>
                setSavesInFlight((count) => count - 1),
              );
            }}
            sx={inputSx}
          />
          {unit && (
            <Typography variant="body2" sx={{ marginLeft: 1 }}>
              {unit}
            </Typography>
          )}
        </>
      )}
    </SettingRow>
  );
}
