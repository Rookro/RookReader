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
  TextField,
  Typography,
} from "@mui/material";
import { type ReactNode, useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import Tooltip from "../../../../components/ui/Tooltip";
import { isComposing } from "../../../BookReader/input/guards";
import { CollectionIcons } from "../CollectionIcons";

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

/** Props for the CreateCollectionDialog component */
export interface CreateCollectionDialogProps {
  /** Whether the dialog is open or closed. */
  open: boolean;
  /** Callback to create a collection. */
  onCreate: (name: string, iconId: string) => void;
  /** Callback to close the dialog. */
  onClose: () => void;
}

/** Dialog for creating a collection */
export function CreateCollectionDialog({ open, onCreate, onClose }: CreateCollectionDialogProps) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [selectedIconKey, setSelectedIconKey] = useState<string>(CollectionIcons[0].key);

  const handleCreate = useCallback(() => {
    onCreate(name, selectedIconKey);
    setName("");
    setSelectedIconKey(CollectionIcons[0].key);
    onClose();
  }, [name, onCreate, onClose, selectedIconKey]);

  const handleCancelClicked = useCallback(() => {
    setName("");
    setSelectedIconKey(CollectionIcons[0].key);
    onClose();
  }, [onClose]);

  const isCreateEnabled = name.trim().length > 0;

  return (
    <Dialog open={open} onClose={handleCancelClicked}>
      <DialogTitle>{t("bookshelf.collection.creation.title")}</DialogTitle>
      <Tooltip title={t("common.close")}>
        <IconButton
          size="small"
          onClick={handleCancelClicked}
          aria-label={t("common.close")}
          sx={{ position: "absolute", right: 8, top: 8, color: "text.secondary" }}
        >
          <Close fontSize="small" />
        </IconButton>
      </Tooltip>
      <DialogContent sx={{ paddingTop: 0 }}>
        <TextField
          type="text"
          variant="outlined"
          label={t("bookshelf.collection.creation.name-placeholder")}
          autoFocus
          fullWidth
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (isComposing(e.nativeEvent)) {
              if (e.key === "Escape") e.stopPropagation();
              return;
            }
            if (e.key === "Enter" && isCreateEnabled) {
              e.preventDefault();
              handleCreate();
            }
          }}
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
            value={selectedIconKey}
            onChange={(_e, value) => setSelectedIconKey(value)}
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
        <Button onClick={handleCancelClicked} sx={{ color: "text.secondary" }}>
          {t("bookshelf.collection.creation.cancel-button")}
        </Button>
        <Button onClick={handleCreate} variant="contained" disabled={!isCreateEnabled}>
          {t("bookshelf.collection.creation.creation-button")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
