import Close from "@mui/icons-material/Close";
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Radio,
  RadioGroup,
  Typography,
} from "@mui/material";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import Tooltip from "../../../../components/ui/Tooltip";
import type { Collection } from "../../../../domain/entities";
import { useAppSelector } from "../../../../store/store";
import { useNameForm } from "../../hooks/useNameForm";
import { useResetOnOpen } from "../../hooks/useResetOnOpen";
import { CollectionIcons } from "../CollectionIcons";
import NameField from "./NameField";

/** Visual swatch for a collection icon radio option. */
function IconSwatch({ icon, selected }: { icon: ReactNode; selected: boolean }) {
  return (
    <Box
      className="swatch"
      sx={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        p: 1.5,
        border: "2px solid",
        borderColor: selected ? "primary.main" : "divider",
        color: selected ? "primary.contrastText" : "action.active",
        backgroundColor: selected ? "primary.main" : "background.paper",
        borderRadius: "12px",
      }}
    >
      {icon}
    </Box>
  );
}

/** Props for the CollectionDialog component */
export interface CollectionDialogProps {
  /** Whether the dialog is open or closed. */
  open: boolean;
  /** The collection to edit; without one the dialog creates. Kept while the dialog closes. */
  collection?: Collection;
  /** Saves the collection; resolves to whether it was saved. The dialog then closes itself. */
  onSave: (name: string, iconId: string) => Promise<boolean>;
  /** Callback to close the dialog. */
  onClose: () => void;
  /** Leaves the focus where the closing puts it instead of on the element that opened it. */
  disableRestoreFocus?: boolean;
}

/** Dialog for creating or editing a collection */
export function CollectionDialog({
  open,
  collection,
  onSave,
  onClose,
  disableRestoreFocus,
}: CollectionDialogProps) {
  const { t } = useTranslation();
  const collections = useAppSelector((state) => state.collection.collections);
  const initialIconId = collection?.iconId ?? CollectionIcons[0].key;
  const [iconId, setIconId] = useState(initialIconId);
  const form = useNameForm({
    open,
    initialName: collection?.name ?? "",
    items: collections,
    editedId: collection?.id,
    onSave: async (name) =>
      (name === collection?.name && iconId === collection.iconId) || onSave(name, iconId),
    onClose,
  });
  useResetOnOpen(open, () => setIconId(initialIconId));

  return (
    <Dialog open={open} onClose={onClose} disableRestoreFocus={disableRestoreFocus}>
      <DialogTitle>
        {t(collection ? "bookshelf.collection.edit-title" : "bookshelf.collection.creation.title")}
      </DialogTitle>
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
          label={t("bookshelf.collection.creation.name-placeholder")}
          form={form}
          takenText={t("bookshelf.collection.name-taken")}
          sx={{ marginBottom: 3, marginTop: 1 }}
        />

        <Typography variant="subtitle2" sx={{ color: "text.secondary", marginBottom: 1 }}>
          {t("bookshelf.collection.creation.icon-selection-title")}
        </Typography>

        <Box
          sx={{
            maxHeight: 180,
            overflowY: "auto",
            overflowX: "hidden",
            padding: 0.5,
          }}
        >
          <RadioGroup
            row
            aria-label={t("bookshelf.collection.creation.icon-selection-title")}
            value={iconId}
            onChange={(_e, value) => setIconId(value)}
            sx={{ gap: 1 }}
          >
            {CollectionIcons.map(({ key, icon }) => (
              <Radio
                key={key}
                value={key}
                disableRipple
                icon={<IconSwatch icon={icon} selected={false} />}
                checkedIcon={<IconSwatch icon={icon} selected={true} />}
                slotProps={{
                  input: { "aria-label": t(`bookshelf.collection.icons.${key}`) },
                }}
                sx={{
                  padding: 0,
                  borderRadius: "12px",
                  "&:hover > .swatch": {
                    backgroundColor: "action.hover",
                    borderColor: "text.primary",
                  },
                  "&.Mui-checked:hover > .swatch": {
                    backgroundColor: "primary.dark",
                    borderColor: "primary.dark",
                  },
                  "&.Mui-focusVisible": {
                    outline: "2px solid",
                    outlineColor: "text.primary",
                    outlineOffset: 2,
                  },
                }}
              />
            ))}
          </RadioGroup>
        </Box>
      </DialogContent>

      <DialogActions sx={{ paddingBottom: 3, paddingRight: 3 }}>
        <Button onClick={onClose} sx={{ color: "text.secondary" }}>
          {t("bookshelf.collection.creation.cancel-button")}
        </Button>
        <Button onClick={form.save} variant="contained" disabled={!form.canSave}>
          {t(collection ? "bookshelf.save" : "bookshelf.collection.creation.creation-button")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
