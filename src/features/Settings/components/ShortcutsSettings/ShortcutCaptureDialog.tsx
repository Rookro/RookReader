import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ShortcutsPatch } from "../../../../types/AppSettings";
import {
  type ClickZone,
  isClickCombo,
  mouseButtonName,
  parseCombo,
} from "../../../BookReader/input/combo";
import { isBareEscape, isComposing } from "../../../BookReader/input/guards";
import { displayCombo } from "../../../Shortcuts/keyDisplay";
import {
  addBindingPatch,
  CLICK_SCOPES,
  findCollisions,
  listOf,
  MOUSE_SCOPES,
  type ResolvedShortcuts,
  replacedInputs,
  type ShortcutRef,
} from "../../../Shortcuts/shortcuts";
import { type CaptureResult, captureInput, listKeyWarning } from "./captureFilter";
import { commandLabel, commandList } from "./shortcutLabels";

/** Props for {@link ShortcutCaptureDialog}. */
export interface ShortcutCaptureDialogProps {
  /** The command the recorded input is added to. */
  target: ShortcutRef;
  /** The current bindings. */
  resolved: ResolvedShortcuts;
  /** Called with the one patch that adds the input and takes it from the commands that hold it. */
  onSave: (patch: ShortcutsPatch) => void;
  /** Called when the dialog is dismissed. */
  onCancel: () => void;
}

type Refusal = Extract<CaptureResult, { refused: string }>["refused"];

const isClick = (notation: string): boolean => {
  const combo = parseCombo(notation);
  return combo !== null && isClickCombo(combo);
};

/**
 * Records a key, click or mouse button for a command. Mount it only while open: it prevents the
 * mouse buttons' defaults in the whole window while mounted.
 */
export default function ShortcutCaptureDialog({
  target,
  resolved,
  onSave,
  onCancel,
}: ShortcutCaptureDialogProps) {
  const { t, i18n } = useTranslation();
  // A click is recorded without its zone, which the toggle group sets.
  const [recorded, setRecorded] = useState<string | null>(null);
  const [zone, setZone] = useState<ClickZone | null>(null);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const regionRef = useRef<HTMLDivElement | null>(null);
  const attachRegion = useCallback((node: HTMLDivElement | null) => {
    regionRef.current = node;
    node?.focus();
  }, []);

  useEffect(() => {
    // The middle button would start autoscroll on Windows; on release the buttons would paste
    // or move through the webview's history. Capture phase, so no component can let them through.
    const onMouseDown = (e: MouseEvent) => {
      if (e.button === 1) {
        e.preventDefault();
      }
    };
    const onRelease = (e: MouseEvent) => {
      if (mouseButtonName(e.button)) {
        e.preventDefault();
      }
    };
    window.addEventListener("mousedown", onMouseDown, true);
    window.addEventListener("mouseup", onRelease, true);
    window.addEventListener("auxclick", onRelease, true);
    return () => {
      window.removeEventListener("mousedown", onMouseDown, true);
      window.removeEventListener("mouseup", onRelease, true);
      window.removeEventListener("auxclick", onRelease, true);
    };
  }, []);

  const apply = (result: NonNullable<CaptureResult>) => {
    if ("refused" in result) {
      setRefusal(result.refused);
      return;
    }
    setRecorded(result.notation);
    setRefusal(null);
    if (!isClick(result.notation)) {
      setZone(null);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (isComposing(e.nativeEvent)) {
      if (e.key === "Escape") {
        // MUI's Modal checks only keyCode 229, so it would close the dialog mid-composition.
        e.stopPropagation();
      }
      return;
    }
    const result = captureInput(e.nativeEvent, target.scope);
    if (!result) {
      if (isBareEscape(e)) {
        e.preventDefault();
      }
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    apply(result);
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const result = captureInput(e.nativeEvent, target.scope);
    if (!result) {
      return;
    }
    e.preventDefault();
    regionRef.current?.focus();
    apply(result);
  };

  const handleClose = (event: object, reason: "backdropClick" | "escapeKeyDown") => {
    if (reason === "escapeKeyDown") {
      // MUI's Modal only stops propagation; this keeps the window's Esc from acting on it too.
      (event as React.KeyboardEvent).preventDefault();
    }
    onCancel();
  };

  const recordedClick = recorded !== null && isClick(recorded);
  const effective = recordedClick && zone !== null ? `${recorded}@${zone}` : recorded;
  const alreadyBound = effective !== null && listOf(resolved, target).includes(effective);
  const owners =
    effective === null || alreadyBound
      ? []
      : findCollisions(resolved, target.scope, effective, target);
  const replaced = effective === null ? [] : replacedInputs(resolved, target, effective);

  return (
    <Dialog open onClose={handleClose} maxWidth="sm" fullWidth>
      <DialogTitle>
        {t("settings.shortcuts.capture.title", { command: commandLabel(t, target.command) })}
      </DialogTitle>
      <DialogContent sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
        <Box
          ref={attachRegion}
          tabIndex={0}
          role="group"
          aria-label={t("settings.shortcuts.capture.region-label")}
          aria-live="polite"
          onKeyDown={handleKeyDown}
          onMouseDown={handleMouseDown}
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            minHeight: 64,
            border: 2,
            borderStyle: "dashed",
            borderColor: "divider",
            borderRadius: 1,
            "&:focus": { borderColor: "primary.main", outline: "none" },
          }}
        >
          {effective === null ? (
            <Typography color="text.secondary">
              {CLICK_SCOPES.has(target.scope)
                ? t("settings.shortcuts.capture.prompt-click")
                : MOUSE_SCOPES.has(target.scope)
                  ? t("settings.shortcuts.capture.prompt")
                  : t("settings.shortcuts.capture.prompt-key")}
            </Typography>
          ) : (
            <Chip label={displayCombo(effective, t)} />
          )}
        </Box>
        {recordedClick && (
          <ToggleButtonGroup
            exclusive
            size="small"
            aria-label={t("settings.shortcuts.capture.area-label")}
            value={zone ?? "whole"}
            onChange={(_, value: "whole" | ClickZone | null) => {
              // Choosing the selected button again reports null.
              if (value !== null) {
                setZone(value === "whole" ? null : value);
              }
            }}
            sx={{ alignSelf: "center" }}
          >
            <ToggleButton value="whole" sx={{ textTransform: "none" }}>
              {t("settings.shortcuts.capture.area-whole")}
            </ToggleButton>
            <ToggleButton value="left" sx={{ textTransform: "none" }}>
              {t("settings.shortcuts.capture.area-left")}
            </ToggleButton>
            <ToggleButton value="right" sx={{ textTransform: "none" }}>
              {t("settings.shortcuts.capture.area-right")}
            </ToggleButton>
          </ToggleButtonGroup>
        )}
        <Typography variant="caption" color="text.secondary">
          {t("settings.shortcuts.capture.hint")}
        </Typography>
        {/* Always mounted: a live region added together with its text is not announced. */}
        <Box
          role="status"
          aria-live="polite"
          sx={{ display: "flex", flexDirection: "column", gap: 1 }}
        >
          {refusal !== null && (
            <Typography variant="body2">{t(`settings.shortcuts.capture.${refusal}`)}</Typography>
          )}
          {alreadyBound && (
            <Typography variant="body2">{t("settings.shortcuts.capture.already-bound")}</Typography>
          )}
          {replaced.length > 0 && (
            <Typography variant="body2">
              {t("settings.shortcuts.capture.replaces", {
                inputs: new Intl.ListFormat(i18n.language, { type: "conjunction" }).format(
                  replaced.map((notation) => displayCombo(notation, t)),
                ),
              })}
            </Typography>
          )}
          {owners.length > 0 && (
            <Typography variant="body2">
              {t("settings.shortcuts.capture.held-by", {
                commands: commandList(t, i18n.language, owners),
              })}
            </Typography>
          )}
        </Box>
        {effective !== null && listKeyWarning(target.scope, effective) && (
          <Alert severity="warning">{t("settings.shortcuts.capture.list-key-warning")}</Alert>
        )}
      </DialogContent>
      <DialogActions sx={{ paddingBottom: 3, paddingRight: 3 }}>
        <Button onClick={onCancel} sx={{ color: "text.secondary" }}>
          {t("common.cancel")}
        </Button>
        <Button
          variant="contained"
          disabled={effective === null || alreadyBound}
          onClick={() => {
            const patch = effective === null ? null : addBindingPatch(resolved, target, effective);
            if (patch !== null) {
              onSave(patch);
            }
          }}
        >
          {owners.length > 0
            ? t("settings.shortcuts.capture.move")
            : t("settings.shortcuts.capture.save")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
