import { memo } from "react";
import type { BookWithState } from "../../../../domain/entities";
import { useAppSelector } from "../../../../store/store";
import type { BookshelfDialogType, DialogOutcome } from "../../hooks/useBookshelfDialogs";
import BookDeleteDialog from "./BookDeleteDialog";
import EditSeriesOrderDialog from "./EditSeriesOrderDialog";
import RenameSeriesDialog from "./RenameSeriesDialog";
import SetBookTagsDialog from "./SetBookTagsDialog";
import SetCollectionsDialog from "./SetCollectionsDialog";
import SetSeriesDialog from "./SetSeriesDialog";

/** Props for the BookshelfDialogs component. */
export interface BookshelfDialogsProps {
  /** The dialog currently open, or null. */
  dialogType: BookshelfDialogType;
  /** The books a book dialog acts on. */
  dialogBooks: BookWithState[];
  /** The IDs of `dialogBooks`. */
  dialogBookIds: number[];
  /** The series the edit-order or the rename dialog acts on. */
  dialogSeriesId: number | null;
  /** Closes a book dialog, telling whether it was confirmed or cancelled. */
  onBookDialogClose: (outcome: DialogOutcome) => void;
  /** Closes the edit-order or the rename dialog. */
  onSeriesDialogClose: () => void;
  /** Keeps every dialog from putting the focus back on what opened it. */
  disableRestoreFocus: boolean;
}

/** The dialogs opened from the book grid, keyed by the dialog type. */
const BookshelfDialogs = memo(function BookshelfDialogs({
  dialogType,
  dialogBooks,
  dialogBookIds,
  dialogSeriesId,
  onBookDialogClose,
  onSeriesDialogClose,
  disableRestoreFocus,
}: BookshelfDialogsProps) {
  const availableCollections = useAppSelector((state) => state.collection.collections);
  const availableTags = useAppSelector((state) => state.tag.tags);
  const availableSeries = useAppSelector((state) => state.series.series);

  return (
    <>
      <SetCollectionsDialog
        open={dialogType === "set-collections"}
        bookIds={dialogBookIds}
        availableCollections={availableCollections}
        onClose={onBookDialogClose}
        disableRestoreFocus={disableRestoreFocus}
      />
      <SetBookTagsDialog
        open={dialogType === "set-tags"}
        books={dialogBooks}
        availableTags={availableTags}
        onClose={onBookDialogClose}
        disableRestoreFocus={disableRestoreFocus}
      />
      <SetSeriesDialog
        open={dialogType === "set-series"}
        books={dialogBooks}
        availableSeries={availableSeries}
        onClose={onBookDialogClose}
        disableRestoreFocus={disableRestoreFocus}
      />
      <BookDeleteDialog
        open={dialogType === "delete-books"}
        books={dialogBooks}
        onClose={onBookDialogClose}
        disableRestoreFocus={disableRestoreFocus}
      />
      <EditSeriesOrderDialog
        open={dialogType === "edit-series-order"}
        seriesId={dialogSeriesId}
        onClose={onSeriesDialogClose}
        disableRestoreFocus={disableRestoreFocus}
      />
      <RenameSeriesDialog
        open={dialogType === "rename-series"}
        seriesId={dialogSeriesId}
        onClose={onSeriesDialogClose}
        disableRestoreFocus={disableRestoreFocus}
      />
    </>
  );
});

export default BookshelfDialogs;
