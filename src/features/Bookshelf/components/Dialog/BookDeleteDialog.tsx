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

  const isInCollection = selectedId !== null;
  const isMultiple = books.length !== 1;
  // "..." while the name is not known, as in the breadcrumb.
  const collectionName =
    collections.find((collection) => collection.id === selectedId)?.name ?? "...";
  const texts = `bookshelf.book-deletion.${isInCollection ? "collection" : "library"}` as const;

  return (
    <Dialog
      open={open}
      onClose={() => onClose("cancelled")}
      disableRestoreFocus={disableRestoreFocus}
    >
      <DialogTitle>
        {isMultiple ? t(`${texts}.title-multiple`, { count: books.length }) : t(`${texts}.title`)}
      </DialogTitle>

      <DialogContent>
        <DialogContentText>
          <Box component="span" sx={{ whiteSpace: "pre-wrap" }}>
            <Trans
              i18nKey={isMultiple ? `${texts}.description-multiple` : `${texts}.description`}
              values={{
                ...(isMultiple ? { count: books.length } : { bookName: books[0].displayName }),
                ...(isInCollection && { collectionName }),
              }}
              components={{
                bold: <Box component="span" sx={{ fontWeight: "bold", color: "text.primary" }} />,
              }}
            />
          </Box>
        </DialogContentText>
        {!isInCollection && (
          <DialogContentText sx={{ marginTop: 1 }}>
            {isMultiple
              ? t("bookshelf.book-deletion.library.files-kept-multiple")
              : t("bookshelf.book-deletion.library.files-kept")}
          </DialogContentText>
        )}
      </DialogContent>

      <DialogActions sx={{ paddingBottom: 3, paddingRight: 3 }}>
        <Button onClick={() => onClose("cancelled")} autoFocus sx={{ color: "text.secondary" }}>
          {t("bookshelf.book-deletion.cancel-button")}
        </Button>
        <Button
          onClick={handleDelete}
          color={isInCollection ? "primary" : "error"}
          variant="contained"
        >
          {t(isInCollection ? "bookshelf.remove-from-collection" : "bookshelf.remove-from-library")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
