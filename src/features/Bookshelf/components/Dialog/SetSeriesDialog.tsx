import Add from "@mui/icons-material/Add";
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  OutlinedInput,
  Radio,
  RadioGroup,
  TextField,
  Typography,
} from "@mui/material";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { BookWithState, Series } from "../../../../domain/entities";
import { useAppDispatch } from "../../../../store/store";
import { isComposing } from "../../../BookReader/input/guards";
import type { DialogOutcome } from "../../hooks/useBookshelfDialogs";
import { addSeries, updateBooksSeries } from "../../seriesSlice";
import { isNameTaken } from "../../utils/names";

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

/** Shows the text under the new series field, which a low window has below the visible part. */
const scrollToText = (text: HTMLElement | null) => text?.scrollIntoView?.({ block: "nearest" });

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
  const radioGroupRef = useRef<HTMLDivElement>(null);
  const createNewButtonRef = useRef<HTMLButtonElement>(null);
  const focusAfterFieldRef = useRef<"created" | "cancelled" | null>(null);
  const sessionIdRef = useRef(0);
  const isSubmittingRef = useRef(false);
  // The new series joins `availableSeries` before its creation closes the field.
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Reset state when dialog opens, starting from the series the books are already in.
  // biome-ignore lint/correctness/useExhaustiveDependencies: seed only when the dialog opens.
  useEffect(() => {
    sessionIdRef.current += 1;
    isSubmittingRef.current = false;
    setIsSubmitting(false);
    focusAfterFieldRef.current = null;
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

  // biome-ignore lint/correctness/useExhaustiveDependencies: wait until the new series row has rendered in filteredSeries before focusing it.
  useEffect(() => {
    if (isCreating || focusAfterFieldRef.current === null) return;
    const reason = focusAfterFieldRef.current;
    focusAfterFieldRef.current = null;
    if (reason === "created") {
      const checked = radioGroupRef.current?.querySelector<HTMLInputElement>(
        'input[type="radio"]:checked',
      );
      if (checked) {
        checked.focus();
        return;
      }
    }
    createNewButtonRef.current?.focus();
  }, [isCreating, filteredSeries]);

  const radioValue =
    selectedSeriesId === undefined
      ? ""
      : selectedSeriesId === null
        ? "none"
        : String(selectedSeriesId);

  const handleRadioChange = useCallback((value: string) => {
    if (value === "none") {
      setSelectedSeriesId(null);
    } else if (value !== "") {
      setSelectedSeriesId(Number(value));
    }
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

  const isNewSeriesNameTaken = !isSubmitting && isNameTaken(newSeriesName, availableSeries);

  const handleCreateSeries = useCallback(async () => {
    const trimmed = newSeriesName.trim();
    if (!trimmed || isNewSeriesNameTaken || isSubmittingRef.current) return;
    const session = sessionIdRef.current;
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    try {
      const result = await dispatch(addSeries(trimmed));
      if (sessionIdRef.current !== session) return;
      if (addSeries.fulfilled.match(result)) {
        focusAfterFieldRef.current = "created";
        setSelectedSeriesId(result.payload.id);
        setNewSeriesName("");
        setIsCreating(false);
      }
    } finally {
      if (sessionIdRef.current === session) {
        isSubmittingRef.current = false;
        setIsSubmitting(false);
      }
    }
  }, [newSeriesName, isNewSeriesNameTaken, dispatch]);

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
            slotProps={{ input: { "aria-label": t("bookshelf.series.set.search-label") } }}
            fullWidth
            size="small"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            onKeyDown={(e) => {
              if (isComposing(e.nativeEvent) && e.key === "Escape") {
                e.stopPropagation();
              }
            }}
          />
        </Box>

        <Box
          sx={{
            maxHeight: 300,
            overflowY: "auto",
            overflowX: "hidden",
          }}
        >
          <RadioGroup
            ref={radioGroupRef}
            aria-label={t("bookshelf.series.set.title")}
            value={radioValue}
            onChange={(_e, value) => handleRadioChange(value)}
          >
            <FormControlLabel
              value="none"
              control={<Radio />}
              label={t("bookshelf.series.set.none")}
              sx={{ mx: 0, px: 1, py: 1 }}
            />
            <Divider />
            {filteredSeries.map((series) => (
              <FormControlLabel
                key={series.id}
                value={String(series.id)}
                control={<Radio />}
                label={series.name}
                sx={{ mx: 0, px: 1, py: 1 }}
              />
            ))}
            {filteredSeries.length === 0 && searchText && (
              <Typography variant="body2" color="text.secondary" sx={{ px: 2, py: 1 }}>
                {t("bookshelf.series.set.no-search-results", { searchText })}
              </Typography>
            )}
          </RadioGroup>
        </Box>

        <Box sx={{ mt: 2 }}>
          {isCreating ? (
            <Box sx={{ display: "flex", alignItems: "flex-start", gap: 1 }}>
              <TextField
                fullWidth
                size="small"
                value={newSeriesName}
                onChange={(e) => setNewSeriesName(e.target.value)}
                placeholder={t("bookshelf.series.creation.name-placeholder")}
                error={isNewSeriesNameTaken}
                helperText={isNewSeriesNameTaken ? t("bookshelf.series.name-taken") : undefined}
                slotProps={{
                  htmlInput: { "aria-label": t("bookshelf.series.creation.name-placeholder") },
                  formHelperText: { role: "alert", ref: scrollToText },
                }}
                autoFocus
                onKeyDown={(e) => {
                  if (isComposing(e.nativeEvent)) {
                    // MUI's Modal only skips Escape when `which === 229`; stop propagation so
                    // the IME can close its candidate window without closing the dialog.
                    if (e.key === "Escape") e.stopPropagation();
                    return;
                  }
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleCreateSeries();
                  } else if (e.key === "Escape") {
                    e.preventDefault();
                    e.stopPropagation();
                    sessionIdRef.current += 1;
                    isSubmittingRef.current = false;
                    setIsSubmitting(false);
                    focusAfterFieldRef.current = "cancelled";
                    setIsCreating(false);
                  }
                }}
              />
              <Button
                variant="contained"
                onClick={handleCreateSeries}
                disabled={!newSeriesName.trim() || isNewSeriesNameTaken}
                sx={{ flexShrink: 0 }}
              >
                {t("bookshelf.series.creation.creation-button")}
              </Button>
            </Box>
          ) : (
            <Button
              ref={createNewButtonRef}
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
