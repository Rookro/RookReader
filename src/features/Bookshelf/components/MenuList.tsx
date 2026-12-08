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
  ListItemIcon,
  ListItemText,
  ListSubheader,
  MenuItem,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";
import {
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import ConfirmDialog from "../../../components/ui/ConfirmDialog";
import ContextMenu, {
  type ContextMenuCloseReason,
} from "../../../components/ui/ContextMenu/ContextMenu";
import { useAfterCommit } from "../../../hooks/useAfterCommit";
import { useAppDispatch, useAppSelector } from "../../../store/store";
import { setActiveView } from "../../MainView/slice";
import { useShortcutHint } from "../../Shortcuts/useShortcutHint";
import { useBookshelfKeyboard } from "../BookshelfKeyboardContext";
import { removeCollection, setSelectedCollection } from "../slice";
import { removeTag, setSelectedTag } from "../tagSlice";
import { CollectionIcons } from "./CollectionIcons";
import LeftPaneList, { type LeftPaneListHandle, type LeftPaneRow } from "./LeftPaneList";

/** Props for the MenuList of bookshelf component */
export interface MenuListProps {
  /** Callback for clicking the menu item to add a collection */
  onClickAddCollection: () => void;
  /** Callback for clicking the menu item to add a book tag */
  onClickAddBookTag: () => void;
}

type ItemType = "collection" | "tag";

/** A section heading with its + button, outside the list so the list holds only rows. */
function SectionHeading({
  title,
  addLabel,
  addRef,
  onAdd,
}: {
  title: string;
  addLabel: string;
  addRef: RefObject<HTMLButtonElement | null>;
  onAdd: () => void;
}) {
  return (
    <ListSubheader
      component="div"
      sx={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        paddingRight: 1,
      }}
    >
      <Typography variant="body1">{title}</Typography>
      <Tooltip title={addLabel}>
        <IconButton
          ref={addRef}
          edge="end"
          size="small"
          onClick={onAdd}
          aria-label={addLabel}
          sx={{ color: "text.secondary" }}
        >
          <Add />
        </IconButton>
      </Tooltip>
    </ListSubheader>
  );
}

/** Menu list of bookshelf component */
export default function MenuList({ onClickAddCollection, onClickAddBookTag }: MenuListProps) {
  const { t } = useTranslation();
  const toggleShelf = useShortcutHint({ scope: "global", command: "toggleReaderBookshelf" });
  const dispatch = useAppDispatch();
  const collections = useAppSelector((state) => state.collection.collections);
  const selectedCollectionId = useAppSelector((state) => state.collection.selectedId);
  const tags = useAppSelector((state) => state.tag.tags);
  const selectedTagId = useAppSelector((state) => state.tag.selectedId);
  const afterCommit = useAfterCommit();

  const [contextMenu, setContextMenu] = useState<{
    mouseX: number;
    mouseY: number;
    fromKeyboard?: boolean;
    type: ItemType;
    id: number;
  } | null>(null);

  const [pendingDelete, setPendingDelete] = useState<{
    type: ItemType;
    id: number;
    name: string;
    fromKeyboard: boolean;
  } | null>(null);
  // Apart from `pendingDelete`, which outlives the close so the fading dialog keeps its text.
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const collectionsRef = useRef<LeftPaneListHandle>(null);
  const tagsRef = useRef<LeftPaneListHandle>(null);
  const addCollectionRef = useRef<HTMLButtonElement>(null);
  const addTagRef = useRef<HTMLButtonElement>(null);
  const { registerArea } = useBookshelfKeyboard();
  useEffect(
    () =>
      registerArea("leftPane", {
        root: () => rootRef.current,
        // The selected collection, else All Books (the first row).
        focus: () => {
          collectionsRef.current?.focusList("current");
        },
      }),
    [registerArea],
  );

  /** Gives the focus back to the list a keyboard menu or deletion came from. */
  const refocusList = useCallback(
    (type: ItemType) => {
      afterCommit(() => {
        const [list, add] =
          type === "collection" ? [collectionsRef, addCollectionRef] : [tagsRef, addTagRef];
        if (!list.current?.focusList("active")) {
          add.current?.focus();
        }
      });
    },
    [afterCommit],
  );

  const handleReturnToReaderClicked = useCallback(
    (e: React.MouseEvent<HTMLButtonElement>) => {
      // A button pressed with Enter or Space clicks with detail 0.
      dispatch(setActiveView("reader", e.detail === 0));
    },
    [dispatch],
  );

  const handleCollectionChosen = useCallback(
    (key: number | "all") => {
      dispatch(setSelectedCollection(key === "all" ? null : key));
    },
    [dispatch],
  );

  const handleTagChosen = useCallback(
    (id: number) => {
      dispatch(setSelectedTag(selectedTagId === id ? null : id));
    },
    [dispatch, selectedTagId],
  );

  const handleContextMenu = useCallback((event: React.MouseEvent, type: ItemType, id: number) => {
    event.preventDefault();
    setContextMenu({ mouseX: event.clientX, mouseY: event.clientY, type, id });
  }, []);

  const openMenuAtRow = useCallback((type: ItemType, id: number, row: HTMLElement) => {
    const rect = row.getBoundingClientRect();
    setContextMenu({ mouseX: rect.left, mouseY: rect.bottom, fromKeyboard: true, type, id });
  }, []);

  const handleMenuClosed = (reason?: ContextMenuCloseReason) => {
    setContextMenu(null);
    // A keyboard menu that closes itself gives the focus back; Delete hands it to its dialog.
    if (contextMenu?.fromKeyboard && reason !== undefined) {
      refocusList(contextMenu.type);
    }
  };

  // Deleting a collection or a tag is not undoable, so confirm before dispatching.
  const handleDeleteRequested = () => {
    if (contextMenu) {
      const items = contextMenu.type === "collection" ? collections : tags;
      const name = items.find((item) => item.id === contextMenu.id)?.name ?? "";
      setPendingDelete({
        type: contextMenu.type,
        id: contextMenu.id,
        name,
        fromKeyboard: contextMenu.fromKeyboard === true,
      });
      setIsDeleteOpen(true);
    }
    setContextMenu(null);
  };

  const closeDelete = (confirmed: boolean) => {
    if (!pendingDelete || !isDeleteOpen) return;
    if (confirmed && pendingDelete.type === "collection") {
      dispatch(removeCollection(pendingDelete.id));
    } else if (confirmed) {
      dispatch(removeTag(pendingDelete.id));
    }
    if (pendingDelete.fromKeyboard) {
      refocusList(pendingDelete.type);
    }
    setIsDeleteOpen(false);
  };

  const collectionRows = useMemo<LeftPaneRow<number | "all">[]>(
    () => [
      { key: "all", name: t("bookshelf.collection.all-books"), icon: <MenuBook /> },
      ...collections.map((item) => ({
        key: item.id,
        name: item.name,
        icon: (CollectionIcons.find((icon) => icon.key === item.iconId)?.icon ?? (
          <FolderOutlined />
        )) as ReactNode,
      })),
    ],
    [collections, t],
  );
  const tagRows = useMemo<LeftPaneRow<number>[]>(
    () =>
      tags.map((item) => ({
        key: item.id,
        name: item.name,
        icon: <LocalOffer sx={{ color: item.colorCode }} />,
      })),
    [tags],
  );

  return (
    <Stack ref={rootRef} direction="column" sx={{ width: "100%", height: "100%" }}>
      <Stack
        direction="row"
        sx={{
          alignItems: "center",
        }}
      >
        <Tooltip
          title={
            toggleShelf.key
              ? t("common.shortcut-tooltip", {
                  label: t("bookshelf.return-to-reader"),
                  key: toggleShelf.key,
                })
              : t("bookshelf.return-to-reader")
          }
          color="primary"
        >
          <IconButton
            onClick={handleReturnToReaderClicked}
            aria-label={t("bookshelf.return-to-reader-label")}
            aria-keyshortcuts={toggleShelf.aria}
            data-testid="return-to-reader"
          >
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
        <Box sx={{ height: "50%", display: "flex", flexDirection: "column" }}>
          <SectionHeading
            title={t("bookshelf.collection.title")}
            addLabel={t("bookshelf.collection.create")}
            addRef={addCollectionRef}
            onAdd={onClickAddCollection}
          />
          <LeftPaneList
            ref={collectionsRef}
            label={t("bookshelf.collection.title")}
            rows={collectionRows}
            currentKey={selectedCollectionId ?? "all"}
            onChoose={handleCollectionChosen}
            onOpenMenu={(key, row) => {
              if (key !== "all") openMenuAtRow("collection", key, row);
            }}
            onRowContextMenu={(key, e) => {
              if (key !== "all") handleContextMenu(e, "collection", key);
            }}
          />
        </Box>
        <Divider />
        <Box sx={{ height: "50%", display: "flex", flexDirection: "column" }}>
          <SectionHeading
            title={t("bookshelf.tag.title")}
            addLabel={t("bookshelf.tag.create")}
            addRef={addTagRef}
            onAdd={onClickAddBookTag}
          />
          <LeftPaneList
            ref={tagsRef}
            label={t("bookshelf.tag.title")}
            rows={tagRows}
            currentKey={selectedTagId}
            onChoose={handleTagChosen}
            onOpenMenu={(key, row) => openMenuAtRow("tag", key, row)}
            onRowContextMenu={(key, e) => handleContextMenu(e, "tag", key)}
            onBecameEmpty={() => addTagRef.current?.focus()}
          />
        </Box>
      </Box>
      <ContextMenu anchor={contextMenu} onClose={handleMenuClosed}>
        <MenuItem dense onClick={handleDeleteRequested}>
          <ListItemIcon>
            <Delete color="error" />
          </ListItemIcon>
          <ListItemText>{t("bookshelf.delete")}</ListItemText>
        </MenuItem>
      </ContextMenu>
      <ConfirmDialog
        open={isDeleteOpen}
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
        disableRestoreFocus={pendingDelete?.fromKeyboard === true}
        onConfirm={() => closeDelete(true)}
        onCancel={() => closeDelete(false)}
      />
    </Stack>
  );
}
