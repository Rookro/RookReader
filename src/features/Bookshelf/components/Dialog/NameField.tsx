import { type SxProps, TextField, type Theme } from "@mui/material";
import { isComposing } from "../../../BookReader/input/guards";
import type { NameForm } from "../../hooks/useNameForm";

/** Props for the NameField component */
export interface NameFieldProps {
  /** The label of the field. */
  label: string;
  /** The name and its check. */
  form: NameForm;
  /** The text under the field while the name is used. */
  takenText: string;
  /** Sx props for the field. */
  sx?: SxProps<Theme>;
}

/** The name field of a dialog that creates or edits a collection, a tag or a series */
export default function NameField({ label, form, takenText, sx }: NameFieldProps) {
  return (
    <TextField
      type="text"
      variant="outlined"
      label={label}
      autoFocus
      fullWidth
      value={form.name}
      onChange={(e) => form.setName(e.target.value)}
      onKeyDown={(e) => {
        if (isComposing(e.nativeEvent)) {
          if (e.key === "Escape") e.stopPropagation();
          return;
        }
        // A held Enter may come from the menu entry that opened the dialog.
        if (e.key === "Enter" && !e.repeat && form.canSave) {
          e.preventDefault();
          form.save();
        }
      }}
      error={form.isTaken}
      helperText={form.isTaken ? takenText : undefined}
      slotProps={{ formHelperText: { role: "alert" } }}
      sx={sx}
    />
  );
}
