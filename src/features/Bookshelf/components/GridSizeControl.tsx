import { ToggleButton, ToggleButtonGroup } from "@mui/material";
import { useTranslation } from "react-i18next";
import Tooltip from "../../../components/ui/Tooltip";

/** The sizes, at the index the setting holds */
const SIZES = ["small", "medium", "large"] as const;

interface GridSizeControlProps {
  /** Current grid size value (0, 1, or 2) */
  value: number;
  /** Callback for when the grid size changes */
  onChange: (newValue: number) => void;
}

/** The buttons that choose the grid size of the bookshelf. */
export default function GridSizeControl({ value, onChange }: GridSizeControlProps) {
  const { t } = useTranslation();

  return (
    <ToggleButtonGroup
      exclusive
      size="small"
      value={value}
      // A press on the size in use reports null.
      onChange={(_e, newValue: number | null) => newValue !== null && onChange(newValue)}
      aria-label={t("bookshelf.grid-size-change")}
      sx={{ flexShrink: 0, height: 32 }}
    >
      {SIZES.map((size, index) => (
        <Tooltip
          key={size}
          title={t("bookshelf.grid-size.option", { size: t(`bookshelf.grid-size.${size}`) })}
        >
          <ToggleButton value={index} sx={{ minWidth: 30, paddingX: 0.75, paddingY: 0 }}>
            {t(`bookshelf.grid-size.${size}-short`)}
          </ToggleButton>
        </Tooltip>
      ))}
    </ToggleButtonGroup>
  );
}
