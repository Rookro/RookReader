import AddOutlined from "@mui/icons-material/AddOutlined";
import RestartAltOutlined from "@mui/icons-material/RestartAltOutlined";
import { Box, Chip, IconButton, ListItem, ListItemText, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { displayCombo } from "../../../Shortcuts/keyDisplay";
import type { ShortcutRef } from "../../../Shortcuts/shortcuts";
import { commandLabel } from "./shortcutLabels";

/**
 * The id of a row's `+` button, or of one of its chips.
 *
 * @param shortcut - The row's command.
 * @param chip - The chip's index; omitted for the `+` button.
 * @returns The element id.
 */
export const shortcutControlId = (shortcut: ShortcutRef, chip?: number): string =>
  `shortcut-${shortcut.scope}-${shortcut.command}-${chip === undefined ? "add" : `chip-${chip}`}`;

/** Props for {@link ShortcutRow}. */
export interface ShortcutRowProps {
  /** The row's command. */
  shortcut: ShortcutRef;
  /** The command's bindings, in canonical notation. */
  bindings: readonly string[];
  /** Whether the bindings are the command's defaults. */
  isDefault: boolean;
  /** Disables every control, while a change is being saved. */
  disabled: boolean;
  /** Opens the capture dialog. */
  onAdd: () => void;
  /** Removes the binding at an index. */
  onRemove: (index: number) => void;
  /** Restores the defaults. */
  onReset: () => void;
}

/**
 * One command of the Shortcuts tab: its bindings as chips with ×, then `+` and `↺`.
 */
export default function ShortcutRow({
  shortcut,
  bindings,
  isDefault,
  disabled,
  onAdd,
  onRemove,
  onReset,
}: ShortcutRowProps) {
  const { t } = useTranslation();
  const label = commandLabel(t, shortcut.command);

  return (
    <ListItem sx={{ flexWrap: "wrap", columnGap: 2 }}>
      <ListItemText primary={label} sx={{ flex: "1 1 35%" }} />
      <Box
        sx={{ display: "flex", alignItems: "center", gap: 2, flex: "1 1 60%", minWidth: "260px" }}
      >
        <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 0.5, flex: 1 }}>
          {bindings.length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              {t("settings.shortcuts.not-set")}
            </Typography>
          ) : (
            bindings.map((notation, index) => (
              <Chip
                key={notation}
                id={shortcutControlId(shortcut, index)}
                label={displayCombo(notation, t)}
                disabled={disabled}
                aria-disabled={disabled || undefined}
                aria-description={t("settings.shortcuts.remove-hint")}
                onDelete={() => {
                  // A disabled chip without onClick still takes the Delete key.
                  if (!disabled) {
                    onRemove(index);
                  }
                }}
              />
            ))
          )}
        </Box>
        <IconButton
          id={shortcutControlId(shortcut)}
          aria-label={t("settings.shortcuts.add", { command: label })}
          disabled={disabled}
          onClick={onAdd}
        >
          <AddOutlined />
        </IconButton>
        <IconButton
          aria-label={t("settings.shortcuts.reset", { command: label })}
          disabled={disabled || isDefault}
          onClick={onReset}
        >
          <RestartAltOutlined />
        </IconButton>
      </Box>
    </ListItem>
  );
}
