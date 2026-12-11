import Add from "@mui/icons-material/Add";
import LibraryBooks from "@mui/icons-material/LibraryBooks";
import {
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
} from "@mui/material";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../../../bindings/api";
import type { Collection } from "../../../../domain/entities";
import { useAppDispatch } from "../../../../store/store";
import { useBookCheckStates } from "../../hooks/useBookCheckStates";
import type { DialogOutcome } from "../../hooks/useBookshelfDialogs";
import { addCollection, setCollectionsForBooks } from "../../slice";
import { CollectionIcons } from "../CollectionIcons";
import { CreateCollectionDialog } from "./CreateCollectionDialog";

/** Props for the SetCollectionsDialog component */
export interface SetCollectionsDialogProps {
  /** Whether the dialog is open or closed. */
  open: boolean;
  /** The IDs of the books whose collections are being set. */
  bookIds: number[];
  /** The available collections to choose from. */
  availableCollections: Collection[];
  /** Closes the dialog, telling whether it was confirmed or cancelled. */
  onClose: (outcome: DialogOutcome) => void;
  /** Leaves the focus where the closing puts it instead of on the element that opened it. */
  disableRestoreFocus?: boolean;
}

const loadCollectionsBatch = async (ids: number[]): Promise<Map<number, number[]>> => {
  const rows = await api.getCollectionsForBooks(ids);
  return new Map(rows.map((row) => [row.bookId, row.collectionIds]));
};

/** Dialog for setting the collections that contain books */
export default function SetCollectionsDialog({
  open,
  bookIds,
  availableCollections,
  onClose,
  disableRestoreFocus,
}: SetCollectionsDialogProps) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { stateOf, toggle, changes } = useBookCheckStates({
    open,
    bookIds,
    ids: availableCollections.map((collection) => collection.id),
    loadBatch: loadCollectionsBatch,
    loadErrorMessage: "Failed to fetch collections for books",
  });
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  // The books of the open session, or null while closed, so that a creation finishing in
  // a later session does not check its item there.
  const sessionRef = useRef<number[] | null>(null);
  useEffect(() => {
    sessionRef.current = open ? bookIds : null;
  }, [open, bookIds]);

  const handleSave = useCallback(async () => {
    if (bookIds.length === 0 || changes?.length === 0) {
      onClose("confirmed");
      return;
    }
    if (changes === null) return;
    const result = await dispatch(
      setCollectionsForBooks(changes.map(({ bookId, ids }) => ({ bookId, collectionIds: ids }))),
    );
    // On failure ErrorNotifier shows the error and the backend's
    // `books-changed` refetch reflects any partial success; stay open for retry.
    if (setCollectionsForBooks.fulfilled.match(result)) {
      onClose("confirmed");
    }
  }, [bookIds, changes, dispatch, onClose]);

  const handleCreate = useCallback(
    async (name: string, iconId: string) => {
      const result = await dispatch(addCollection({ name, iconId }));
      // The `collections-changed` refetch may list it only later; checking it now still saves it.
      if (addCollection.fulfilled.match(result) && sessionRef.current === bookIds) {
        toggle(result.payload.id);
      }
    },
    [bookIds, dispatch, toggle],
  );

  return (
    <Dialog
      open={open}
      onClose={() => onClose("cancelled")}
      disableRestoreFocus={disableRestoreFocus}
      fullWidth
    >
      <DialogTitle>{t("bookshelf.collection.set-title")}</DialogTitle>
      <DialogContent>
        <Box
          sx={{
            maxHeight: 300,
            overflowY: "auto",
            overflowX: "hidden",
            paddingX: 2,
          }}
        >
          <List disablePadding>
            {availableCollections.map((collection) => {
              const icon = CollectionIcons.find((i) => i.key === collection.iconId)?.icon ?? (
                <LibraryBooks color="action" />
              );
              return (
                <ListItem key={collection.id} disablePadding>
                  <ListItemIcon
                    sx={{ minWidth: "auto", marginRight: "12px", color: "text.secondary" }}
                  >
                    {icon}
                  </ListItemIcon>
                  <ListItemText
                    id={`checkbox-collection-list-label-${collection.id}`}
                    primary={collection.name}
                  />
                  <Checkbox
                    edge="end"
                    onChange={() => toggle(collection.id)}
                    checked={stateOf(collection.id) === "checked"}
                    indeterminate={stateOf(collection.id) === "mixed"}
                    slotProps={{
                      input: {
                        "aria-labelledby": `checkbox-collection-list-label-${collection.id}`,
                      },
                    }}
                  />
                </ListItem>
              );
            })}
            {availableCollections.length === 0 && (
              <ListItem>
                <ListItemText primary={t("bookshelf.collection.no-collections-available")} />
              </ListItem>
            )}
          </List>
        </Box>
        <Button
          startIcon={<Add />}
          fullWidth
          onClick={() => setIsCreateDialogOpen(true)}
          disabled={bookIds.length > 0 && changes === null}
          sx={{ mt: 2, justifyContent: "flex-start", color: "text.secondary" }}
        >
          {t("bookshelf.collection.create")}
        </Button>
      </DialogContent>
      <DialogActions sx={{ paddingBottom: 3, paddingRight: 3 }}>
        <Button onClick={() => onClose("cancelled")} sx={{ color: "text.secondary" }}>
          {t("bookshelf.collection.cancel-button")}
        </Button>
        <Button
          variant="contained"
          onClick={handleSave}
          disabled={bookIds.length > 0 && changes === null}
        >
          {t("bookshelf.collection.ok-button")}
        </Button>
      </DialogActions>
      <CreateCollectionDialog
        open={isCreateDialogOpen}
        onCreate={handleCreate}
        onClose={() => setIsCreateDialogOpen(false)}
      />
    </Dialog>
  );
}
