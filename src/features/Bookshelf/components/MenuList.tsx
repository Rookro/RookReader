import Add from "@mui/icons-material/Add";
import AutoStories from "@mui/icons-material/AutoStories";
import Delete from "@mui/icons-material/Delete";
import FolderOutlined from "@mui/icons-material/FolderOutlined";
import LocalOffer from "@mui/icons-material/LocalOffer";
import MenuBook from "@mui/icons-material/MenuBook";
import {
  Box,
  Divider,
  IconButton,
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  ListSubheader,
  MenuItem,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import ConfirmDialog from "../../../components/ui/ConfirmDialog";
import ContextMenu from "../../../components/ui/ContextMenu/ContextMenu";
import { useAppDispatch, useAppSelector } from "../../../store/store";
import { setActiveView } from "../../MainView/slice";
import { useBookshelfKeyboard } from "../BookshelfKeyboardContext";
import { removeCollection, setSelectedCollection } from "../slice";
import { removeTag, setSelectedTag } from "../tagSlice";
import { CollectionIcons } from "./CollectionIcons";

/** Props for the MenuList of bookshelf component */
export interface MenuListProps {
  /** Callback for clicking the menu item to add a collection */
  onClickAddCollection: () => void;
  /** Callback for clicking the menu item to add a book tag */
  onClickAddBookTag: () => void;
}

/** Menu list of bookshelf component */
export default function MenuList({ onClickAddCollection, onClickAddBookTag }: MenuListProps) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const collections = useAppSelector((state) => state.collection.collections);
  const selectedCollectionId = useAppSelector((state) => state.collection.selectedId);
  const tags = useAppSelector((state) => state.tag.tags);
  const selectedTagId = useAppSelector((state) => state.tag.selectedId);

  const [contextMenu, setContextMenu] = useState<{
    mouseX: number;
    mouseY: number;
    type: "collection" | "tag";
    id: number;
  } | null>(null);

  const [pendingDelete, setPendingDelete] = useState<{
    type: "collection" | "tag";
    id: number;
    name: string;
  } | null>(null);

  const rootRef = useRef<HTMLDivElement>(null);
  const collectionsRef = useRef<HTMLUListElement>(null);
  const { registerArea } = useBookshelfKeyboard();
  useEffect(
    () =>
      registerArea("leftPane", {
        root: () => rootRef.current,
        // The selected collection, else All Books (the first row).
        focus: () => {
          const list = collectionsRef.current;
          const row =
            list?.querySelector<HTMLElement>(".Mui-selected") ??
            list?.querySelector<HTMLElement>(".MuiListItemButton-root");
          row?.focus();
        },
      }),
    [registerArea],
  );

  const handleReturnToReaderClicked = useCallback(
    (e: React.MouseEvent<HTMLButtonElement>) => {
      // A button pressed with Enter or Space clicks with detail 0.
      dispatch(setActiveView("reader", e.detail === 0));
    },
    [dispatch],
  );

  const handleCollectionClicked = useCallback(
    (id: number | null) => {
      dispatch(setSelectedCollection(id));
    },
    [dispatch],
  );

  const handleTagClicked = useCallback(
    (id: number | null) => {
      dispatch(setSelectedTag(selectedTagId === id ? null : id));
    },
    [dispatch, selectedTagId],
  );

  const handleContextMenu = useCallback(
    (event: React.MouseEvent, type: "collection" | "tag", id: number) => {
      event.preventDefault();
      setContextMenu({ mouseX: event.clientX, mouseY: event.clientY, type, id });
    },
    [],
  );

  const handleClose = () => {
    setContextMenu(null);
  };

  // Deleting a collection or a tag is not undoable, so confirm before dispatching.
  const handleDeleteRequested = () => {
    if (contextMenu) {
      const items = contextMenu.type === "collection" ? collections : tags;
      const name = items.find((item) => item.id === contextMenu.id)?.name ?? "";
      setPendingDelete({ type: contextMenu.type, id: contextMenu.id, name });
    }
    handleClose();
  };

  const handleDeleteConfirmed = () => {
    if (pendingDelete?.type === "collection") {
      dispatch(removeCollection(pendingDelete.id));
    } else if (pendingDelete?.type === "tag") {
      dispatch(removeTag(pendingDelete.id));
    }
    setPendingDelete(null);
  };

  return (
    <Stack ref={rootRef} direction="column" sx={{ width: "100%", height: "100%" }}>
      <Stack
        direction="row"
        sx={{
          alignItems: "center",
        }}
      >
        <Tooltip title={t("bookshelf.return-to-reader")} color="primary">
          <IconButton onClick={handleReturnToReaderClicked} aria-label="book-reader">
            <AutoStories />
          </IconButton>
        </Tooltip>
        <Box
          sx={{
            flexGrow: 1,
            display: "flex",
            justifyContent: "center",
            paddingRight: 5,
          }}
        >
          <Typography variant="h6">{t("bookshelf.title")}</Typography>
        </Box>
      </Stack>
      <Box sx={{ flexGrow: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
        <Divider />
        <List
          ref={collectionsRef}
          dense
          subheader={
            <ListSubheader
              sx={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                paddingRight: 1,
              }}
            >
              <Typography variant="body1">{t("bookshelf.collection.title")}</Typography>
              <Tooltip title={t("bookshelf.collection.create")}>
                <IconButton
                  edge="end"
                  size="small"
                  onClick={onClickAddCollection}
                  aria-label="add-bookshelf"
                  sx={{ color: "text.secondary" }}
                >
                  <Add />
                </IconButton>
              </Tooltip>
            </ListSubheader>
          }
          sx={{ height: "50%", overflow: "auto" }}
        >
          <Tooltip title={t("bookshelf.collection.all-books")} followCursor placement="right-start">
            <ListItem disablePadding>
              <ListItemButton
                selected={selectedCollectionId === null}
                onClick={() => handleCollectionClicked(null)}
              >
                <ListItemIcon sx={{ minWidth: "auto", marginRight: "12px" }}>
                  <MenuBook />
                </ListItemIcon>
                <ListItemText primary={t("bookshelf.collection.all-books")} />
              </ListItemButton>
            </ListItem>
          </Tooltip>
          {collections.map((item) => (
            <Tooltip key={item.id} title={item.name} followCursor placement="right-start">
              <ListItem disablePadding key={item.id}>
                <ListItemButton
                  selected={selectedCollectionId === item.id}
                  onClick={() => handleCollectionClicked(item.id)}
                  onContextMenu={(e) => handleContextMenu(e, "collection", item.id)}
                >
                  <ListItemIcon sx={{ minWidth: "auto", marginRight: "12px" }}>
                    {CollectionIcons.find((icon) => icon.key === item.iconId)?.icon ?? (
                      <FolderOutlined />
                    )}
                  </ListItemIcon>
                  <ListItemText primary={item.name} slotProps={{ primary: { noWrap: true } }} />
                </ListItemButton>
              </ListItem>
            </Tooltip>
          ))}
        </List>
        <Divider />
        <List
          dense
          subheader={
            <ListSubheader
              sx={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                paddingRight: 1,
              }}
            >
              <Typography variant="body1">{t("bookshelf.tag.title")}</Typography>
              <Tooltip title={t("bookshelf.tag.create")}>
                <IconButton
                  edge="end"
                  size="small"
                  onClick={onClickAddBookTag}
                  aria-label="add-tag"
                  sx={{ color: "text.secondary" }}
                >
                  <Add />
                </IconButton>
              </Tooltip>
            </ListSubheader>
          }
          sx={{ height: "50%", overflow: "auto" }}
        >
          {tags.map((item) => (
            <Tooltip key={item.id} title={item.name} followCursor placement="right-start">
              <ListItem disablePadding key={item.id}>
                <ListItemButton
                  selected={selectedTagId === item.id}
                  onClick={() => handleTagClicked(item.id)}
                  onContextMenu={(e) => handleContextMenu(e, "tag", item.id)}
                >
                  <ListItemIcon sx={{ minWidth: "auto", marginRight: "12px" }}>
                    <LocalOffer sx={{ color: item.colorCode }} />
                  </ListItemIcon>
                  <ListItemText primary={item.name} slotProps={{ primary: { noWrap: true } }} />
                </ListItemButton>
              </ListItem>
            </Tooltip>
          ))}
        </List>
      </Box>
      <ContextMenu anchor={contextMenu} onClose={handleClose}>
        <MenuItem dense onClick={handleDeleteRequested}>
          <ListItemIcon>
            <Delete color="error" />
          </ListItemIcon>
          <ListItemText>{t("bookshelf.delete")}</ListItemText>
        </MenuItem>
      </ContextMenu>
      <ConfirmDialog
        open={pendingDelete !== null}
        title={t(
          pendingDelete?.type === "tag"
            ? "bookshelf.tag.deletion.title"
            : "bookshelf.collection.deletion.title",
        )}
        description={t(
          pendingDelete?.type === "tag"
            ? "bookshelf.tag.deletion.description"
            : "bookshelf.collection.deletion.description",
          { name: pendingDelete?.name ?? "" },
        )}
        confirmLabel={t("bookshelf.delete")}
        onConfirm={handleDeleteConfirmed}
        onCancel={() => setPendingDelete(null)}
      />
    </Stack>
  );
}
