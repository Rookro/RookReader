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
  Typography,
} from "@mui/material";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import Tooltip from "../../../../components/ui/Tooltip";
import type { Tag } from "../../../../domain/entities";
import { useAppSelector } from "../../../../store/store";
import { getReadableTextColor } from "../../../../utils/ColorUtils";
import { useNameForm } from "../../hooks/useNameForm";
import { useResetOnOpen } from "../../hooks/useResetOnOpen";
import NameField from "./NameField";

/** Props for the BookTagDialog component */
export interface BookTagDialogProps {
  /** Whether the dialog is open or closed. */
  open: boolean;
  /** The tag to edit; without one the dialog creates. Kept while the dialog closes. */
  tag?: Tag;
  /** Saves the tag; resolves to whether it was saved. The dialog then closes itself. */
  onSave: (name: string, colorCode: string) => Promise<boolean>;
  /** Callback to close the dialog. */
  onClose: () => void;
  /** Leaves the focus where the closing puts it instead of on the element that opened it. */
  disableRestoreFocus?: boolean;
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

/** Dialog for creating or editing a book tag */
export default function BookTagDialog({
  open,
  tag,
  onSave,
  onClose,
  disableRestoreFocus,
}: BookTagDialogProps) {
  const { t } = useTranslation();
  const tags = useAppSelector((state) => state.tag.tags);
  const initialColorCode = tag?.colorCode ?? tagColors[0].code;
  const [colorCode, setColorCode] = useState(initialColorCode);
  const form = useNameForm({
    open,
    initialName: tag?.name ?? "",
    items: tags,
    editedId: tag?.id,
    onSave: async (name) =>
      (name === tag?.name && colorCode === tag.colorCode) || onSave(name, colorCode),
    onClose,
  });
  useResetOnOpen(open, () => setColorCode(initialColorCode));

  return (
    <Dialog open={open} onClose={onClose} disableRestoreFocus={disableRestoreFocus}>
      <DialogTitle>
        {t(tag ? "bookshelf.tag.edit-title" : "bookshelf.tag.creation.title")}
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
          label={t("bookshelf.tag.creation.name-placeholder")}
          form={form}
          takenText={t("bookshelf.tag.name-taken")}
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
            value={colorCode}
            onChange={(_e, value) => setColorCode(value)}
            sx={{ gap: 1 }}
          >
            {tagColors.map(({ id, code }) => (
              <Radio
                key={id}
                value={code}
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
          <TagPreview name={form.name} color={colorCode} />
        </Box>
      </DialogContent>
      <DialogActions sx={{ paddingBottom: 3, paddingRight: 3 }}>
        <Button onClick={onClose} sx={{ color: "text.secondary" }}>
          {t("bookshelf.tag.creation.cancel-button")}
        </Button>
        <Button onClick={form.save} variant="contained" disabled={!form.canSave}>
          {t(tag ? "bookshelf.save" : "bookshelf.tag.creation.creation-button")}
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
