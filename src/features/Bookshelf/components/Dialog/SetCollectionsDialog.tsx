import Add from "@mui/icons-material/Add";
import LibraryBooks from "@mui/icons-material/LibraryBooks";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  List,
  ListItem,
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
import CheckStateRow from "./CheckStateRow";
import { CollectionDialog } from "./CollectionDialog";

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
  const { stateOf, toggle, changes, loadFailed } = useBookCheckStates({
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
      const isSaved = addCollection.fulfilled.match(result);
      if (isSaved && sessionRef.current === bookIds) {
        toggle(result.payload.id);
      }
      return isSaved;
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
        {loadFailed ? (
          <Alert severity="error" variant="outlined">
            {t("bookshelf.collection.load-failed")}
          </Alert>
        ) : (
          <Box
            sx={{
              maxHeight: 300,
              overflowY: "auto",
              overflowX: "hidden",
            }}
          >
            <List disablePadding>
              {availableCollections.map((collection) => {
                const icon = CollectionIcons.find((i) => i.key === collection.iconId)?.icon ?? (
                  <LibraryBooks color="action" />
                );
                return (
                  <CheckStateRow
                    key={collection.id}
                    icon={icon}
                    name={collection.name}
                    state={stateOf(collection.id)}
                    onToggle={() => toggle(collection.id)}
                  />
                );
              })}
              {availableCollections.length === 0 && (
                <ListItem>
                  <ListItemText primary={t("bookshelf.collection.no-collections-available")} />
                </ListItem>
              )}
            </List>
          </Box>
        )}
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
      <CollectionDialog
        open={isCreateDialogOpen}
        onSave={handleCreate}
        onClose={() => setIsCreateDialogOpen(false)}
      />
    </Dialog>
  );
}
