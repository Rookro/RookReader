import AutoAwesomeMotion from "@mui/icons-material/AutoAwesomeMotion";
import Delete from "@mui/icons-material/Delete";
import LibraryBooks from "@mui/icons-material/LibraryBooks";
import LocalOffer from "@mui/icons-material/LocalOffer";
import { Divider, ListItemIcon, ListItemText, MenuItem } from "@mui/material";
import { useTranslation } from "react-i18next";
import ContextMenu, {
  type ContextMenuCloseReason,
} from "../../../components/ui/ContextMenu/ContextMenu";
import type { ContextMenuAnchor } from "../../../components/ui/ContextMenu/useContextMenuAnchor";
import type { BookWithState } from "../../../domain/entities";
import type { DialogOrigin } from "../hooks/useBookshelfDialogs";
import { useBookshelfActions } from "./BookshelfActionsContext";

export interface BookContextMenuProps {
  /** The books the menu acts on: the selection, or the one book right-clicked */
  books: BookWithState[];
  /** Whether `books` is the selection, which a confirmed dialog then clears */
  onSelection: boolean;
  /** Context menu anchor position */
  anchor: ContextMenuAnchor | null;
  /** Where the menu was opened from, passed on to the dialogs it opens */
  origin: DialogOrigin;
  /** Callback to close the menu, with the reason when the menu itself asked to close */
  onClose: (reason?: ContextMenuCloseReason) => void;
}

/**
 * Context menu for the books right-clicked in the bookshelf.
 */
export default function BookContextMenu({
  books,
  onSelection,
  anchor,
  origin,
  onClose,
}: BookContextMenuProps) {
  const { t } = useTranslation();
  const { openDialog } = useBookshelfActions();
  const options = { onSelection, origin };

  return (
    <ContextMenu anchor={anchor} onClose={onClose}>
      <MenuItem
        dense
        onClick={() => {
          openDialog("set-collections", books, options);
          onClose();
        }}
      >
        <ListItemIcon>
          <LibraryBooks sx={{ color: "text.secondary" }} />
        </ListItemIcon>
        <ListItemText>{t("bookshelf.collection.set-title")}</ListItemText>
      </MenuItem>
      <MenuItem
        dense
        onClick={() => {
          openDialog("set-series", books, options);
          onClose();
        }}
      >
        <ListItemIcon>
          <AutoAwesomeMotion sx={{ color: "text.secondary" }} />
        </ListItemIcon>
        <ListItemText>{t("bookshelf.series.set-series")}</ListItemText>
      </MenuItem>
      <MenuItem
        dense
        onClick={() => {
          openDialog("set-tags", books, options);
          onClose();
        }}
      >
        <ListItemIcon>
          <LocalOffer sx={{ color: "text.secondary" }} />
        </ListItemIcon>
        <ListItemText>{t("bookshelf.tag.set-tags")}</ListItemText>
      </MenuItem>
      <Divider />
      <MenuItem
        dense
        onClick={() => {
          openDialog("delete-books", books, options);
          onClose();
        }}
      >
        <ListItemIcon>
          <Delete color="error" />
        </ListItemIcon>
        <ListItemText>{t("bookshelf.remove-book", { count: books.length })}</ListItemText>
      </MenuItem>
    </ContextMenu>
  );
}
