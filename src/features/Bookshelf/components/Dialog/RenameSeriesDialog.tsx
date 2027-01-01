import Close from "@mui/icons-material/Close";
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
} from "@mui/material";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import Tooltip from "../../../../components/ui/Tooltip";
import { useAppDispatch, useAppSelector, useAppStore } from "../../../../store/store";
import { useNameForm } from "../../hooks/useNameForm";
import { selectGridItems } from "../../selectors";
import { renameSeries } from "../../seriesSlice";
import { setSearchText } from "../../slice";
import NameField from "./NameField";

/** Props for the RenameSeriesDialog component */
export interface RenameSeriesDialogProps {
  /** Whether the dialog is open or closed. */
  open: boolean;
  /** The series to rename. */
  seriesId: number | null;
  /** Callback to close the dialog. */
  onClose: () => void;
  /** Leaves the focus where the closing puts it instead of on the element that opened it. */
  disableRestoreFocus?: boolean;
}

/** Dialog for renaming a series */
export default function RenameSeriesDialog({
  open,
  seriesId,
  onClose,
  disableRestoreFocus,
}: RenameSeriesDialogProps) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const store = useAppStore();
  const allSeries = useAppSelector((state) => state.series.series);
  const series = allSeries.find((item) => item.id === seriesId);
  const isOpen = open && series !== undefined;
  const form = useNameForm({
    open: isOpen,
    initialName: series?.name ?? "",
    items: allSeries,
    editedId: series?.id,
    onSave: async (name) => {
      if (!series || name === series.name) return true;
      if (!renameSeries.fulfilled.match(await dispatch(renameSeries({ id: series.id, name })))) {
        return false;
      }
      // A search by the old name would now hide the volumes of the open series.
      const state = store.getState();
      if (state.series.selectedId === series.id && selectGridItems(state).length === 0) {
        dispatch(setSearchText(""));
      }
      return true;
    },
    onClose,
  });

  const isGone = open && series === undefined;
  useEffect(() => {
    if (isGone) onClose();
  }, [isGone, onClose]);

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      disableRestoreFocus={disableRestoreFocus}
      fullWidth
      maxWidth="xs"
    >
      <DialogTitle>{t("bookshelf.series.rename-title")}</DialogTitle>
      <Tooltip title={t("common.close")}>
        <IconButton
          size="small"
          onClick={onClose}
          aria-label={t("common.close")}
          sx={{ position: "absolute", right: 8, top: 8, color: "text.secondary" }}
        >
          <Close fontSize="small" />
        </IconButton>
      </Tooltip>
      <DialogContent sx={{ paddingTop: 0 }}>
        <NameField
          label={t("bookshelf.series.creation.name-placeholder")}
          form={form}
          takenText={t("bookshelf.series.name-taken")}
          sx={{ marginTop: 1 }}
        />
      </DialogContent>
      <DialogActions sx={{ paddingBottom: 3, paddingRight: 3 }}>
        <Button onClick={onClose} sx={{ color: "text.secondary" }}>
          {t("common.cancel")}
        </Button>
        <Button onClick={form.save} variant="contained" disabled={!form.canSave}>
          {t("bookshelf.save")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
