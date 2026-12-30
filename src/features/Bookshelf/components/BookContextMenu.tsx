import AutoAwesomeMotion from "@mui/icons-material/AutoAwesomeMotion";
import Delete from "@mui/icons-material/Delete";
import FolderOpen from "@mui/icons-material/FolderOpen";
import LibraryBooks from "@mui/icons-material/LibraryBooks";
import LocalOffer from "@mui/icons-material/LocalOffer";
import MenuBookOutlined from "@mui/icons-material/MenuBookOutlined";
import RemoveCircleOutlineOutlined from "@mui/icons-material/RemoveCircleOutlineOutlined";
import { Divider, ListItemIcon, ListItemText, MenuItem } from "@mui/material";
import { useTranslation } from "react-i18next";
import ContextMenu, {
  type ContextMenuCloseReason,
} from "../../../components/ui/ContextMenu/ContextMenu";
import type { ContextMenuAnchor } from "../../../components/ui/ContextMenu/useContextMenuAnchor";
import type { BookWithState } from "../../../domain/entities";
import { useAppSelector } from "../../../store/store";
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
  /** Opens the one book */
  onOpen: () => void;
  /** Shows the file of the one book in its folder */
  onReveal: () => void;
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
  onOpen,
  onReveal,
}: BookContextMenuProps) {
  const { t } = useTranslation();
  const { openDialog } = useBookshelfActions();
  const isInCollection = useAppSelector((state) => state.collection.selectedId !== null);
  const options = { onSelection, origin };

  const removeKey = isInCollection
    ? "bookshelf.remove-from-collection"
    : "bookshelf.remove-from-library";
  const removeLabel =
    books.length === 1 ? t(removeKey) : t(`${removeKey}-multiple`, { count: books.length });

  return (
    <ContextMenu anchor={anchor} onClose={onClose}>
      {/* An array: MUI's menu takes no fragment. */}
      {books.length === 1 && [
        <MenuItem key="open" dense onClick={onOpen}>
          <ListItemIcon>
            <MenuBookOutlined sx={{ color: "text.secondary" }} />
          </ListItemIcon>
          <ListItemText>{t("bookshelf.menu.open")}</ListItemText>
        </MenuItem>,
        <MenuItem key="open-file-location" dense onClick={onReveal}>
          <ListItemIcon>
            <FolderOpen sx={{ color: "text.secondary" }} />
          </ListItemIcon>
          <ListItemText>{t("bookshelf.menu.open-file-location")}</ListItemText>
        </MenuItem>,
        <Divider key="divider" />,
      ]}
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
          {isInCollection ? (
            <RemoveCircleOutlineOutlined sx={{ color: "text.secondary" }} />
          ) : (
            <Delete color="error" />
          )}
        </ListItemIcon>
        <ListItemText>{removeLabel}</ListItemText>
      </MenuItem>
    </ContextMenu>
  );
}
