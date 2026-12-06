import Close from "@mui/icons-material/Close";
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  IconButton,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { isComposing } from "../../../BookReader/input/guards";
import { CollectionIcons } from "../CollectionIcons";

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
  const [selectedIconIndex, setSelectedIconIndex] = useState(0);

  const handleCreate = useCallback(() => {
    onCreate(name, CollectionIcons[selectedIconIndex].key);
    setName("");
    setSelectedIconIndex(0);
    onClose();
  }, [name, onCreate, onClose, selectedIconIndex]);

  const handleCancelClicked = useCallback(() => {
    setName("");
    setSelectedIconIndex(0);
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
            if (e.key === "Enter" && !isComposing(e.nativeEvent) && isCreateEnabled) {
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
          <Grid container spacing={1}>
            {CollectionIcons.map(({ key, icon }, index) => {
              const isSelected = selectedIconIndex === index;
              return (
                <Grid key={key}>
                  <IconButton
                    size="large"
                    onClick={() => setSelectedIconIndex(index)}
                    sx={{
                      border: "2px solid",
                      borderColor: isSelected ? "primary.main" : "divider",
                      color: isSelected ? "primary.contrastText" : "action.active",
                      backgroundColor: isSelected ? "primary.main" : "background.paper",
                      borderRadius: "12px",
                      "&:hover": {
                        backgroundColor: isSelected ? "primary.dark" : "action.hover",
                        borderColor: isSelected ? "primary.dark" : "text.primary",
                      },
                    }}
                  >
                    {icon}
                  </IconButton>
                </Grid>
              );
            })}
          </Grid>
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
