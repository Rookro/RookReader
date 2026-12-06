import Add from "@mui/icons-material/Add";
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
  OutlinedInput,
  Radio,
} from "@mui/material";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { BookWithState, Series } from "../../../../domain/entities";
import { useAppDispatch } from "../../../../store/store";
import type { DialogOutcome } from "../../hooks/useBookshelfDialogs";
import { addSeries, updateBooksSeries } from "../../seriesSlice";

/** Props for the SetSeriesDialog component */
export interface SetSeriesDialogProps {
  /** Whether the dialog is open or closed. */
  open: boolean;
  /** The books to update. */
  books: BookWithState[];
  /** The available series to choose from. */
  availableSeries: Series[];
  /** Closes the dialog, telling whether it was confirmed or cancelled. */
  onClose: (outcome: DialogOutcome) => void;
  /** Leaves the focus where the closing puts it instead of on the element that opened it. */
  disableRestoreFocus?: boolean;
}

/** Dialog for setting a series for one or more books */
export default function SetSeriesDialog({
  open,
  books,
  availableSeries,
  onClose,
  disableRestoreFocus,
}: SetSeriesDialogProps) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  // `null` is "No series"; `undefined` is no choice yet, when the books are in different
  // series and there is no common one to keep.
  const [selectedSeriesId, setSelectedSeriesId] = useState<number | null | undefined>(null);
  const [searchText, setSearchText] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [newSeriesName, setNewSeriesName] = useState("");

  // Reset state when dialog opens, starting from the series the books are already in.
  // biome-ignore lint/correctness/useExhaustiveDependencies: seed only when the dialog opens.
  useEffect(() => {
    if (open) {
      const seriesIds = new Set(books.map((book) => book.seriesId));
      setSelectedSeriesId(
        seriesIds.size > 1 ? undefined : (seriesIds.values().next().value ?? null),
      );
      setSearchText("");
      setIsCreating(false);
      setNewSeriesName("");
    }
  }, [open]);

  const filteredSeries = useMemo(() => {
    if (!searchText) return availableSeries;
    const lowerSearch = searchText.toLowerCase();
    return availableSeries.filter((s) => s.name.toLowerCase().includes(lowerSearch));
  }, [availableSeries, searchText]);

  const handleToggle = useCallback((seriesId: number | null) => {
    setSelectedSeriesId(seriesId);
  }, []);

  const handleSave = useCallback(async () => {
    if (books.length === 0) {
      onClose("confirmed");
      return;
    }
    if (selectedSeriesId === undefined) return;
    const bookIds = books.map((book) => book.id);
    const result = await dispatch(updateBooksSeries({ bookIds, seriesId: selectedSeriesId }));
    // On failure ErrorNotifier shows the error and the backend's
    // `books-changed` refetch reflects any partial success; stay open for retry.
    if (updateBooksSeries.fulfilled.match(result)) {
      onClose("confirmed");
    }
  }, [books, selectedSeriesId, dispatch, onClose]);

  const handleCreateSeries = useCallback(async () => {
    if (!newSeriesName.trim()) return;
    const result = await dispatch(addSeries(newSeriesName.trim()));
    if (addSeries.fulfilled.match(result)) {
      setSelectedSeriesId(result.payload.id);
      setNewSeriesName("");
      setIsCreating(false);
    }
  }, [newSeriesName, dispatch]);

  return (
    <Dialog
      open={open}
      onClose={() => onClose("cancelled")}
      disableRestoreFocus={disableRestoreFocus}
      fullWidth
      maxWidth="xs"
    >
      <DialogTitle>{t("bookshelf.series.set.title")}</DialogTitle>
      <DialogContent>
        <Box sx={{ mb: 2, mt: 1 }}>
          <OutlinedInput
            placeholder={t("bookshelf.series.set.search-placeholder")}
            fullWidth
            size="small"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
          />
        </Box>

        <Box
          sx={{
            maxHeight: 300,
            overflowY: "auto",
            overflowX: "hidden",
          }}
        >
          <List disablePadding>
            <ListItem component="div" onClick={() => handleToggle(null)} sx={{ cursor: "pointer" }}>
              <ListItemIcon sx={{ minWidth: "auto", marginRight: "12px" }}>
                <Radio
                  edge="start"
                  checked={selectedSeriesId === null}
                  tabIndex={-1}
                  disableRipple
                />
              </ListItemIcon>
              <ListItemText primary={t("bookshelf.series.set.none")} />
            </ListItem>
            <Divider />
            {filteredSeries.map((series) => (
              <ListItem
                key={series.id}
                component="div"
                onClick={() => handleToggle(series.id)}
                sx={{ cursor: "pointer" }}
              >
                <ListItemIcon sx={{ minWidth: "auto", marginRight: "12px" }}>
                  <Radio
                    edge="start"
                    checked={selectedSeriesId === series.id}
                    tabIndex={-1}
                    disableRipple
                  />
                </ListItemIcon>
                <ListItemText primary={series.name} />
              </ListItem>
            ))}
            {filteredSeries.length === 0 && searchText && (
              <ListItem>
                <ListItemText
                  secondary={t("bookshelf.series.set.no-search-results", { searchText })}
                />
              </ListItem>
            )}
          </List>
        </Box>

        <Box sx={{ mt: 2 }}>
          {isCreating ? (
            <Box sx={{ display: "flex", gap: 1 }}>
              <OutlinedInput
                fullWidth
                size="small"
                value={newSeriesName}
                onChange={(e) => setNewSeriesName(e.target.value)}
                placeholder={t("bookshelf.series.creation.name-placeholder")}
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleCreateSeries();
                  if (e.key === "Escape") setIsCreating(false);
                }}
              />
              <Button
                variant="contained"
                onClick={handleCreateSeries}
                disabled={!newSeriesName.trim()}
              >
                {t("bookshelf.series.creation.creation-button")}
              </Button>
            </Box>
          ) : (
            <Button
              startIcon={<Add />}
              fullWidth
              onClick={() => setIsCreating(true)}
              sx={{ justifyContent: "flex-start", color: "text.secondary" }}
            >
              {t("bookshelf.series.creation.create-new")}
            </Button>
          )}
        </Box>
      </DialogContent>
      <DialogActions sx={{ paddingBottom: 3, paddingRight: 3 }}>
        <Button onClick={() => onClose("cancelled")} sx={{ color: "text.secondary" }}>
          {t("bookshelf.collection.cancel-button")}
        </Button>
        <Button variant="contained" onClick={handleSave} disabled={selectedSeriesId === undefined}>
          {t("bookshelf.collection.ok-button")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
