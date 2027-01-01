import {
  type Announcements,
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  type UniqueIdentifier,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { restrictToFirstScrollableAncestor, restrictToVerticalAxis } from "@dnd-kit/modifiers";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  List,
} from "@mui/material";
import { error as logError } from "@tauri-apps/plugin-log";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../../../bindings/api";
import type { BookWithState } from "../../../../domain/entities";
import { useAppDispatch } from "../../../../store/store";
import { sortBySeriesOrder } from "../../../../utils/BookSortUtils";
import { markSyntheticKeyEvent } from "../../../../utils/syntheticKeyEvent";
import { updateSeriesOrdersThunk } from "../../seriesSlice";
import SortableBookItem from "./SortableBookItem";

/** Props for the EditSeriesOrderDialog component. */
export interface EditSeriesOrderDialogProps {
  /** Whether the dialog is open. */
  open: boolean;
  /** The series whose volumes are reordered, or null when none is chosen. */
  seriesId: number | null;
  /** Called when the dialog closes. */
  onClose: () => void;
  /** Leaves the focus where the closing puts it instead of on the element that opened it. */
  disableRestoreFocus?: boolean;
}

/**
 * Dialog for dragging the volumes of a series into reading order.
 *
 * Lists every volume of the series, not only those in the collection on screen, since
 * saving renumbers the whole list from 1.
 */
export default function EditSeriesOrderDialog({
  open,
  seriesId,
  onClose,
  disableRestoreFocus,
}: EditSeriesOrderDialogProps) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();

  // Null while loading or after a failed read: saving then would renumber volumes the
  // dialog never saw.
  const [orderedBooks, setOrderedBooks] = useState<BookWithState[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [dialogContentEl, setDialogContentEl] = useState<HTMLDivElement | null>(null);
  // dnd-kit fires onDragOver immediately on pick-up with over === active; skip that first
  // self-over so the "picked up" announcement is not overwritten before the user moves.
  const hasMovedRef = useRef(false);

  // Loaded once per opening, so a bookshelf refresh cannot discard a drag in progress.
  useEffect(() => {
    if (!open || seriesId === null) {
      setIsDragging(false);
      return;
    }
    setOrderedBooks(null);
    setLoadFailed(false);
    let stale = false;
    api
      .getBooksBySeries(seriesId)
      .then((books) => {
        if (!stale) setOrderedBooks([...books].sort(sortBySeriesOrder));
      })
      .catch((e) => {
        logError(`Failed to fetch the books of series ${seriesId}: ${e}`);
        if (!stale) setLoadFailed(true);
      });
    return () => {
      stale = true;
    };
  }, [open, seriesId]);

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const nameOf = (id: UniqueIdentifier) =>
    orderedBooks?.find((b) => b.id === id)?.displayName ?? "";

  const positionOf = (id: UniqueIdentifier) => {
    if (!orderedBooks) return -1;
    return orderedBooks.findIndex((b) => b.id === id) + 1;
  };

  const announcements: Announcements = {
    onDragStart({ active }) {
      hasMovedRef.current = false;
      return t("bookshelf.series.edit-order.picked-up", { name: nameOf(active.id) });
    },
    onDragOver({ active, over }) {
      if (!over || !orderedBooks) return undefined;
      if (!hasMovedRef.current && over.id === active.id) return undefined;
      const position = positionOf(over.id);
      if (position <= 0) return undefined;
      hasMovedRef.current = true;
      return t("bookshelf.series.edit-order.moved", {
        name: nameOf(active.id),
        position,
        total: orderedBooks.length,
      });
    },
    onDragEnd({ active, over }) {
      hasMovedRef.current = false;
      if (!over || !orderedBooks) {
        return t("bookshelf.series.edit-order.cancelled", { name: nameOf(active.id) });
      }
      const position = positionOf(over.id);
      if (position <= 0) {
        return t("bookshelf.series.edit-order.cancelled", { name: nameOf(active.id) });
      }
      return t("bookshelf.series.edit-order.dropped", {
        name: nameOf(active.id),
        position,
        total: orderedBooks.length,
      });
    },
    onDragCancel({ active }) {
      hasMovedRef.current = false;
      return t("bookshelf.series.edit-order.cancelled", { name: nameOf(active.id) });
    },
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setIsDragging(false);
    const { active, over } = event;

    if (over && active.id !== over.id) {
      setOrderedBooks((items) => {
        if (!items) return items;
        const oldIndex = items.findIndex((item) => item.id === active.id);
        const newIndex = items.findIndex((item) => item.id === over.id);
        return arrayMove(items, oldIndex, newIndex);
      });
    }
  };

  const cancelDragIfActive = () => {
    if (isDragging) {
      // MUI Modal calls stopPropagation() on Escape before onClose, and dnd-kit's KeyboardSensor
      // does not detach on unmount; dispatch a marked non-bubbling Escape on document so sensors
      // cancel/detach without BookshelfKeyboardProvider's window capture listener turning
      // keyboard-in-use back on after a mouse click.
      const escapeEvent = new KeyboardEvent("keydown", { key: "Escape", code: "Escape" });
      markSyntheticKeyEvent(escapeEvent);
      document.dispatchEvent(escapeEvent);
    }
  };

  const handleClose = () => {
    cancelDragIfActive();
    onClose();
  };

  const handleSave = () => {
    if (!orderedBooks) return;
    cancelDragIfActive();
    const orderedIds = orderedBooks.map((b) => b.id);
    dispatch(updateSeriesOrdersThunk(orderedIds));
    onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={(_e, reason) => {
        if (reason === "escapeKeyDown" && isDragging) {
          cancelDragIfActive();
          return;
        }
        handleClose();
      }}
      disableRestoreFocus={disableRestoreFocus}
      slotProps={{ paper: { sx: { minWidth: "40%" } } }}
    >
      <DialogTitle>{t("bookshelf.series.edit-order.title")}</DialogTitle>
      <DialogContent ref={setDialogContentEl} sx={{ padding: 1, overflowX: "hidden" }}>
        {loadFailed ? (
          <Alert severity="error" variant="outlined" sx={{ marginX: 2, marginY: 1 }}>
            {t("bookshelf.series.edit-order.load-failed")}
          </Alert>
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragStart={() => setIsDragging(true)}
            onDragEnd={handleDragEnd}
            onDragCancel={() => setIsDragging(false)}
            onDragAbort={() => setIsDragging(false)}
            accessibility={{
              restoreFocus: open,
              container: dialogContentEl ?? undefined,
              screenReaderInstructions: {
                draggable: t("bookshelf.series.edit-order.instructions"),
              },
              announcements,
            }}
            modifiers={[restrictToVerticalAxis, restrictToFirstScrollableAncestor]}
          >
            <SortableContext
              items={(orderedBooks ?? []).map((b) => b.id)}
              strategy={verticalListSortingStrategy}
            >
              <List disablePadding>
                {(orderedBooks ?? []).map((book, index) => (
                  <SortableBookItem key={book.id} book={book} index={index} />
                ))}
              </List>
            </SortableContext>
          </DndContext>
        )}
      </DialogContent>
      <DialogActions sx={{ paddingBottom: 3, paddingRight: 3 }}>
        <Button onClick={handleClose} sx={{ color: "text.secondary" }}>
          {t("bookshelf.collection.cancel-button")}
        </Button>
        <Button variant="contained" onClick={handleSave} disabled={!orderedBooks}>
          {t("bookshelf.collection.ok-button")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
