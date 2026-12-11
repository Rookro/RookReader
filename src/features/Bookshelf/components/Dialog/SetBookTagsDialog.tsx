import Add from "@mui/icons-material/Add";
import LocalOffer from "@mui/icons-material/LocalOffer";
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
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { BookWithState, Tag } from "../../../../domain/entities";
import { useAppDispatch } from "../../../../store/store";
import { useBookCheckStates } from "../../hooks/useBookCheckStates";
import type { DialogOutcome } from "../../hooks/useBookshelfDialogs";
import { addTag, updateBooksTags } from "../../tagSlice";
import CreateBookTagDialog from "./CreateBookTagDialog";

/** Props for the SetBookTagsDialog component */
export interface SetBookTagsDialogProps {
  /** Whether the dialog is open or closed. */
  open: boolean;
  /** The books for which tags are being set. */
  books: BookWithState[];
  /** The available tags to choose from. */
  availableTags: Tag[];
  /** Closes the dialog, telling whether it was confirmed or cancelled. */
  onClose: (outcome: DialogOutcome) => void;
  /** Leaves the focus where the closing puts it instead of on the element that opened it. */
  disableRestoreFocus?: boolean;
}

/** Dialog for setting book tags */
export default function SetBookTagsDialog({
  open,
  books,
  availableTags,
  onClose,
  disableRestoreFocus,
}: SetBookTagsDialogProps) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const itemsByBook = useMemo(() => new Map(books.map((book) => [book.id, book.tagIds])), [books]);
  const { stateOf, toggle, changes } = useBookCheckStates({
    open,
    itemsByBook,
    ids: availableTags.map((tag) => tag.id),
  });
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  // The books of the open session, or null while closed, so that a creation finishing in
  // a later session does not check its item there.
  const sessionRef = useRef<BookWithState[] | null>(null);
  useEffect(() => {
    sessionRef.current = open ? books : null;
  }, [open, books]);

  const handleSave = useCallback(async () => {
    if (books.length === 0 || changes === null) return;
    if (changes.length === 0) {
      onClose("confirmed");
      return;
    }
    const result = await dispatch(
      updateBooksTags(changes.map(({ bookId, ids }) => ({ bookId, tagIds: ids }))),
    );
    // On failure ErrorNotifier shows the error; stay open for retry.
    if (updateBooksTags.fulfilled.match(result)) {
      onClose("confirmed");
    }
  }, [books, changes, dispatch, onClose]);

  const handleCreate = useCallback(
    async (name: string, colorCode: string) => {
      const result = await dispatch(addTag({ name, colorCode }));
      // The `tags-changed` refetch may list the tag only later; checking it now still saves it.
      if (addTag.fulfilled.match(result) && sessionRef.current === books) {
        toggle(result.payload.id);
      }
    },
    [books, dispatch, toggle],
  );

  return (
    <Dialog
      open={open}
      onClose={() => onClose("cancelled")}
      disableRestoreFocus={disableRestoreFocus}
      fullWidth
    >
      <DialogTitle>{t("bookshelf.tag.set.title")}</DialogTitle>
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
            {availableTags.map((tag) => {
              return (
                <ListItem key={tag.id} disablePadding>
                  <ListItemIcon sx={{ minWidth: "auto", marginRight: "12px" }}>
                    <LocalOffer sx={{ color: tag.colorCode }} />
                  </ListItemIcon>
                  <ListItemText id={`checkbox-tag-list-label-${tag.id}`} primary={tag.name} />
                  <Checkbox
                    edge="end"
                    onChange={() => toggle(tag.id)}
                    checked={stateOf(tag.id) === "checked"}
                    indeterminate={stateOf(tag.id) === "mixed"}
                    slotProps={{
                      input: { "aria-labelledby": `checkbox-tag-list-label-${tag.id}` },
                    }}
                  />
                </ListItem>
              );
            })}
            {availableTags.length === 0 && (
              <ListItem>
                <ListItemText primary={t("bookshelf.tag.set.no-tags-available")} />
              </ListItem>
            )}
          </List>
        </Box>
        <Button
          startIcon={<Add />}
          fullWidth
          onClick={() => setIsCreateDialogOpen(true)}
          disabled={books.length > 0 && changes === null}
          sx={{ mt: 2, justifyContent: "flex-start", color: "text.secondary" }}
        >
          {t("bookshelf.tag.create")}
        </Button>
      </DialogContent>
      <DialogActions sx={{ paddingBottom: 3, paddingRight: 3 }}>
        <Button onClick={() => onClose("cancelled")} sx={{ color: "text.secondary" }}>
          {t("bookshelf.tag.set.cancel-button")}
        </Button>
        <Button
          variant="contained"
          onClick={handleSave}
          disabled={books.length > 0 && changes === null}
        >
          {t("bookshelf.tag.set.ok-button")}
        </Button>
      </DialogActions>
      <CreateBookTagDialog
        open={isCreateDialogOpen}
        onCreate={handleCreate}
        onClose={() => setIsCreateDialogOpen(false)}
      />
    </Dialog>
  );
}
