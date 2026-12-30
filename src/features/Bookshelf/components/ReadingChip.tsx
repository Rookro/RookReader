import MenuBook from "@mui/icons-material/MenuBook";
import { Chip } from "@mui/material";
import { useTranslation } from "react-i18next";

/** Props for {@link ReadingChip}. */
export interface ReadingChipProps {
  /** The chip's id, for the cell to refer to. */
  id?: string;
}

/** The mark in the corner of the card of the book being read, or of its series. */
export default function ReadingChip({ id }: ReadingChipProps) {
  const { t } = useTranslation();
  return (
    <Chip
      id={id}
      icon={<MenuBook fontSize="small" />}
      label={t("bookshelf.reading-chip-label")}
      color="secondary"
      size="small"
      sx={{
        position: "absolute",
        top: 4,
        left: 4,
        // Over a series' stack of covers, which takes 1 to 3.
        zIndex: 4,
        pointerEvents: "none",
      }}
    />
  );
}
