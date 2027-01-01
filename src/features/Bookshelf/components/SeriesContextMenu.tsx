import Edit from "@mui/icons-material/Edit";
import LinkOff from "@mui/icons-material/LinkOff";
import MenuBookOutlined from "@mui/icons-material/MenuBookOutlined";
import Sort from "@mui/icons-material/Sort";
import { Divider, ListItemIcon, ListItemText, MenuItem } from "@mui/material";
import { useTranslation } from "react-i18next";
import ContextMenu, {
  type ContextMenuCloseReason,
} from "../../../components/ui/ContextMenu/ContextMenu";
import type { ContextMenuAnchor } from "../../../components/ui/ContextMenu/useContextMenuAnchor";
import type { Series } from "../../../domain/entities";
import type { DialogOrigin } from "../hooks/useBookshelfDialogs";
import { useBookshelfActions } from "./BookshelfActionsContext";

export interface SeriesContextMenuProps {
  /** The series associated with this menu */
  series: Series;
  /** Context menu anchor position */
  anchor: ContextMenuAnchor | null;
  /** Where the menu was opened from, passed on to the dialogs it opens */
  origin: DialogOrigin;
  /** Callback to close the menu, with the reason when the menu itself asked to close */
  onClose: (reason?: ContextMenuCloseReason) => void;
  /** Opens the series */
  onOpen: () => void;
  /** Asks to confirm ungrouping the series */
  onUngroupRequested: () => void;
}

/**
 * Context menu for a series card.
 * Handles series-specific actions like removing the series relationship.
 */
export default function SeriesContextMenu({
  series,
  anchor,
  origin,
  onClose,
  onOpen,
  onUngroupRequested,
}: SeriesContextMenuProps) {
  const { t } = useTranslation();
  const { openEditSeriesOrderDialog, openRenameSeriesDialog } = useBookshelfActions();

  const handleRemoveSeriesRequested = () => {
    onUngroupRequested();
    onClose();
  };

  const handleRename = () => {
    openRenameSeriesDialog(series.id, origin);
    onClose();
  };

  const handleEditOrder = () => {
    openEditSeriesOrderDialog(series.id, origin);
    onClose();
  };

  return (
    <ContextMenu anchor={anchor} onClose={onClose}>
      <MenuItem dense onClick={onOpen}>
        <ListItemIcon>
          <MenuBookOutlined />
        </ListItemIcon>
        <ListItemText>{t("bookshelf.menu.open")}</ListItemText>
      </MenuItem>
      <Divider />
      <MenuItem dense onClick={handleRename}>
        <ListItemIcon>
          <Edit />
        </ListItemIcon>
        <ListItemText>{t("bookshelf.series.rename-title")}</ListItemText>
      </MenuItem>
      <MenuItem dense onClick={handleEditOrder}>
        <ListItemIcon>
          <Sort />
        </ListItemIcon>
        <ListItemText>{t("bookshelf.series.edit-order.title")}</ListItemText>
      </MenuItem>
      <MenuItem dense onClick={handleRemoveSeriesRequested}>
        <ListItemIcon>
          <LinkOff />
        </ListItemIcon>
        <ListItemText>{t("bookshelf.series.ungroup-series")}</ListItemText>
      </MenuItem>
    </ContextMenu>
  );
}
