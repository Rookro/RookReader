import Check from "@mui/icons-material/Check";
import Close from "@mui/icons-material/Close";
import {
  Box,
  Button,
  Chip,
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
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import Tooltip from "../../../../components/ui/Tooltip";
import { getReadableTextColor } from "../../../../utils/ColorUtils";
import { isComposing } from "../../../BookReader/input/guards";

/** Props for the CreateTagDialog component */
export interface CreateTagDialogProps {
  /** Whether the dialog is open or closed. */
  open: boolean;
  /** Callback to create a book tag. */
  onCreate: (name: string, colorCode: string) => void;
  /** Callback to close the dialog. */
  onClose: () => void;
}

/** Colors available for book tags, paired with their i18n key IDs. */
export const tagColors = [
  { id: "red", code: "#F44336" },
  { id: "red-dark", code: "#D32F2F" },
  { id: "pink", code: "#E91E63" },
  { id: "pink-light", code: "#F06292" },

  { id: "purple", code: "#9C27B0" },
  { id: "purple-dark", code: "#7B1FA2" },
  { id: "deep-purple", code: "#673AB7" },
  { id: "deep-purple-dark", code: "#512DA8" },

  { id: "indigo", code: "#3F51B5" },
  { id: "indigo-dark", code: "#303F9F" },
  { id: "blue", code: "#2196F3" },
  { id: "blue-dark", code: "#1976D2" },
  { id: "light-blue", code: "#03A9F4" },
  { id: "light-blue-light", code: "#4FC3F7" },

  { id: "cyan", code: "#00BCD4" },
  { id: "cyan-dark", code: "#0097A7" },
  { id: "teal", code: "#009688" },
  { id: "teal-light", code: "#4DB6AC" },

  { id: "green", code: "#4CAF50" },
  { id: "green-dark", code: "#388E3C" },
  { id: "light-green", code: "#8BC34A" },
  { id: "lime", code: "#CDDC39" },

  { id: "yellow", code: "#FFEB3B" },
  { id: "amber", code: "#FFC107" },
  { id: "amber-dark", code: "#FFA000" },
  { id: "orange", code: "#FF9800" },
  { id: "orange-dark", code: "#F57C00" },
  { id: "deep-orange", code: "#FF5722" },

  { id: "brown", code: "#795548" },
  { id: "grey", code: "#9E9E9E" },
  { id: "blue-grey", code: "#607D8B" },
  { id: "blue-grey-dark", code: "#455A64" },
  { id: "black", code: "#212121" },
] as const;

/** Visual swatch for a tag colour radio option. */
function ColorSwatch({ code, selected }: { code: string; selected: boolean }) {
  return (
    <Box
      className="swatch"
      sx={{
        width: 48,
        height: 48,
        borderRadius: "50%",
        backgroundColor: code,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {selected && (
        <Check
          sx={(theme) => ({
            color: getReadableTextColor(theme, code),
            fontSize: "1.5rem",
          })}
        />
      )}
    </Box>
  );
}

/** Dialog for creating a book tag */
export default function CreateTagDialog({ open, onCreate, onClose }: CreateTagDialogProps) {
  const { t } = useTranslation();
  const [tagName, setTagName] = useState("");
  const [selectedColorId, setSelectedColorId] = useState<string>(tagColors[0].id);

  const selectedColorCode =
    tagColors.find((c) => c.id === selectedColorId)?.code ?? tagColors[0].code;

  const handleCreate = useCallback(() => {
    onCreate(tagName, selectedColorCode);
    setTagName("");
    setSelectedColorId(tagColors[0].id);
    onClose();
  }, [onCreate, onClose, tagName, selectedColorCode]);

  const handleClose = useCallback(() => {
    setTagName("");
    setSelectedColorId(tagColors[0].id);
    onClose();
  }, [onClose]);

  const isCreateEnabled = tagName.trim().length > 0;

  return (
    <Dialog open={open} onClose={handleClose}>
      <DialogTitle>{t("bookshelf.tag.creation.title")}</DialogTitle>
      <Tooltip title={t("common.close")}>
        <IconButton
          size="small"
          onClick={handleClose}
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
          label={t("bookshelf.tag.creation.name-placeholder")}
          autoFocus
          fullWidth
          value={tagName}
          onChange={(e) => setTagName(e.target.value)}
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
          {t("bookshelf.tag.creation.color-title")}
        </Typography>

        <Box
          sx={{
            maxHeight: 180,
            overflowY: "auto",
            overflowX: "hidden",
            marginBottom: 2,
            padding: 0.5,
          }}
        >
          <RadioGroup
            row
            aria-label={t("bookshelf.tag.creation.color-title")}
            value={selectedColorId}
            onChange={(_e, value) => setSelectedColorId(value)}
            sx={{ gap: 1 }}
          >
            {tagColors.map(({ id, code }) => (
              <Radio
                key={id}
                value={id}
                disableRipple
                icon={<ColorSwatch code={code} selected={false} />}
                checkedIcon={<ColorSwatch code={code} selected={true} />}
                slotProps={{
                  input: { "aria-label": t(`bookshelf.tag.colors.${id}`) },
                }}
                sx={{
                  padding: 0,
                  borderRadius: "50%",
                  "&:hover > .swatch": {
                    opacity: 0.8,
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

        <Typography variant="subtitle2" sx={{ color: "text.secondary", marginBottom: 1 }}>
          {t("bookshelf.tag.creation.preview-title")}
        </Typography>
        <Box sx={{ display: "flex", justifyContent: "center" }}>
          <TagPreview name={tagName} color={selectedColorCode} />
        </Box>
      </DialogContent>
      <DialogActions sx={{ paddingBottom: 3, paddingRight: 3 }}>
        <Button onClick={handleClose} sx={{ color: "text.secondary" }}>
          {t("bookshelf.tag.creation.cancel-button")}
        </Button>
        <Button onClick={handleCreate} variant="contained" disabled={!isCreateEnabled}>
          {t("bookshelf.tag.creation.creation-button")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

/** Props for the TagPreview component */
interface TagPreviewProps {
  name: string;
  color: string;
}

/** Preview of a book tag */
export function TagPreview({ name, color }: TagPreviewProps) {
  const { t } = useTranslation();
  return (
    <Chip
      label={name || t("bookshelf.tag.creation.preview-name")}
      sx={(theme) => ({
        backgroundColor: color,
        color: getReadableTextColor(theme, color),
        fontSize: "1rem",
      })}
    />
  );
}
