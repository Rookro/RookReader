import AccessTime from "@mui/icons-material/AccessTime";
import History from "@mui/icons-material/History";
import SortByAlpha from "@mui/icons-material/SortByAlpha";
import { Box, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import type { BookshelfSortOrder } from "../../types/AppSettings";

const LABEL_KEYS = {
  name_asc: "bookshelf.sort.name-asc",
  name_desc: "bookshelf.sort.name-desc",
  date_asc: "bookshelf.sort.date-asc",
  date_desc: "bookshelf.sort.date-desc",
  last_read_desc: "bookshelf.sort.last-read-desc",
} as const satisfies Record<BookshelfSortOrder, string>;

const ICONS = {
  name_asc: SortByAlpha,
  name_desc: SortByAlpha,
  date_asc: AccessTime,
  date_desc: AccessTime,
  last_read_desc: History,
} as const satisfies Record<BookshelfSortOrder, unknown>;

/** The File Navigator's sort orders, in the order its menu lists them. */
export const SORT_ORDERS = ["name_asc", "name_desc", "date_asc", "date_desc"] as const;

/** The bookshelf's sort orders, in the order its menu lists them. */
export const BOOKSHELF_SORT_ORDERS = [...SORT_ORDERS, "last_read_desc"] as const;

/** Props for {@link SortOrderLabel}. */
interface SortOrderLabelProps {
  /** The sort order to name. */
  sortOrder: BookshelfSortOrder;
}

/** A sort order in a menu: its icon and its full name, the same in every sort menu. */
export default function SortOrderLabel({ sortOrder }: SortOrderLabelProps) {
  const { t } = useTranslation();
  const Icon = ICONS[sortOrder];
  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
      <Icon fontSize="small" />
      <Typography variant="body2" noWrap>
        {t(LABEL_KEYS[sortOrder])}
      </Typography>
    </Box>
  );
}
