import AccessTime from "@mui/icons-material/AccessTime";
import SortByAlpha from "@mui/icons-material/SortByAlpha";
import { Box, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import type { SortOrder } from "../../types/AppSettings";

const LABEL_KEYS = {
  name_asc: "bookshelf.sort.name-asc",
  name_desc: "bookshelf.sort.name-desc",
  date_asc: "bookshelf.sort.date-asc",
  date_desc: "bookshelf.sort.date-desc",
} as const satisfies Record<SortOrder, string>;

/** Every sort order, in the order the menus list them. */
export const SORT_ORDERS = ["name_asc", "name_desc", "date_asc", "date_desc"] as const;

/** Props for {@link SortOrderLabel}. */
interface SortOrderLabelProps {
  /** The sort order to name. */
  sortOrder: SortOrder;
}

/** A sort order in a menu: its icon and its full name, the same in every sort menu. */
export default function SortOrderLabel({ sortOrder }: SortOrderLabelProps) {
  const { t } = useTranslation();
  const Icon = sortOrder.startsWith("name") ? SortByAlpha : AccessTime;
  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
      <Icon fontSize="small" />
      <Typography variant="body2" noWrap>
        {t(LABEL_KEYS[sortOrder])}
      </Typography>
    </Box>
  );
}
