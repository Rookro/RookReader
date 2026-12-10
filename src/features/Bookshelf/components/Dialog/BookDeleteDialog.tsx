import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
} from "@mui/material";
import { useCallback } from "react";
import { Trans, useTranslation } from "react-i18next";
import type { BookWithState } from "../../../../domain/entities";
import { useAppDispatch, useAppSelector } from "../../../../store/store";
import type { DialogOutcome } from "../../hooks/useBookshelfDialogs";
import { deleteBooksFromCollection } from "../../slice";

/** Props for the BookDeleteDialog component. */
export interface BookDeleteDialogProps {
  /** Whether the dialog is open or closed. */
  open: boolean;
  /** The books to delete. */
  books: BookWithState[];
  /** Closes the dialog, telling whether it was confirmed or cancelled. */
  onClose: (outcome: DialogOutcome) => void;
  /** Leaves the focus where the closing puts it instead of on the element that opened it. */
  disableRestoreFocus?: boolean;
}

/** Dialog for deleting books from a collection, or from the library when none is selected. */
export default function BookDeleteDialog({
  open,
  books,
  onClose,
  disableRestoreFocus,
}: BookDeleteDialogProps) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const collections = useAppSelector((state) => state.collection.collections);
  const selectedId = useAppSelector((state) => state.collection.selectedId);

  const handleDelete = useCallback(async () => {
    if (books.length > 0) {
      const result = await dispatch(
        deleteBooksFromCollection({
          bookIds: books.map((b) => b.id),
          collectionId: selectedId,
        }),
      );
      // On failure ErrorNotifier shows the error; stay open for retry.
      if (!deleteBooksFromCollection.fulfilled.match(result)) return;
    }
    onClose("confirmed");
  }, [books, dispatch, onClose, selectedId]);

  const collectionName =
    collections.find((collection) => collection.id === selectedId)?.name ??
    t("bookshelf.collection.all-books");

  return (
    <Dialog
      open={open}
      onClose={() => onClose("cancelled")}
      disableRestoreFocus={disableRestoreFocus}
    >
      <DialogTitle>
        {books.length === 1
          ? t("bookshelf.book-deletion.title")
          : t("bookshelf.book-deletion.title-multiple", { count: books.length })}
      </DialogTitle>

      <DialogContent>
        <DialogContentText>
          <Box component="span" sx={{ whiteSpace: "pre-wrap" }}>
            {books.length === 1 ? (
              <Trans
                i18nKey="bookshelf.book-deletion.description"
                values={{
                  bookName: books[0].displayName,
                  collectionName,
                }}
                components={{
                  bold: <Box component="span" sx={{ fontWeight: "bold", color: "text.primary" }} />,
                }}
              />
            ) : (
              <Trans
                i18nKey="bookshelf.book-deletion.description-multiple"
                values={{
                  count: books.length,
                  collectionName,
                }}
                components={{
                  bold: <Box component="span" sx={{ fontWeight: "bold", color: "text.primary" }} />,
                }}
              />
            )}
          </Box>
        </DialogContentText>
      </DialogContent>

      <DialogActions sx={{ paddingBottom: 3, paddingRight: 3 }}>
        <Button onClick={() => onClose("cancelled")} autoFocus sx={{ color: "text.secondary" }}>
          {t("bookshelf.book-deletion.cancel-button")}
        </Button>
        <Button onClick={handleDelete} color="error" variant="contained">
          {t("bookshelf.book-deletion.delete-button")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
