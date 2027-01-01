import { Button, Divider, List, ListSubheader, Typography } from "@mui/material";
import { Fragment, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import ConfirmDialog from "../../../../components/ui/ConfirmDialog";
import { useAppDispatch, useAppSelector } from "../../../../store/store";
import type { ShortcutsPatch } from "../../../../types/AppSettings";
import { selectResolvedShortcuts } from "../../../Shortcuts/selectors";
import {
  isDefault,
  listOf,
  RESET_ALL_PATCH,
  removeBindingPatch,
  resetCommandPatch,
  type ShortcutRef,
} from "../../../Shortcuts/shortcuts";
import { updateSettings } from "../../slice";
import SettingsPanel from "../SettingsPanel";
import ShortcutCaptureDialog from "./ShortcutCaptureDialog";
import ShortcutRow, { shortcutControlId } from "./ShortcutRow";
import { commandLabel, commandList, SHORTCUT_GROUPS, type ShortcutGroup } from "./shortcutLabels";

// The group pairs each command with its scope, which the union type cannot follow.
const refsOf = (group: ShortcutGroup): ShortcutRef[] =>
  group.commands.map((command) => ({ scope: group.scope, command }) as ShortcutRef);

const FIRST_ROW: ShortcutRef = refsOf(SHORTCUT_GROUPS[0])[0];

const sameRef = (a: ShortcutRef, b: ShortcutRef): boolean =>
  a.scope === b.scope && a.command === b.command;

// The commands a patch changes besides `ref`: those that lose an input to it.
const holdersIn = (patch: ShortcutsPatch, ref: ShortcutRef): ShortcutRef[] =>
  Object.entries(patch).flatMap(([scope, commands]) =>
    Object.keys(commands ?? {})
      .map((command) => ({ scope, command }) as ShortcutRef)
      .filter((holder) => !sameRef(holder, ref)),
  );

/**
 * The Shortcuts tab: every configurable command with its bindings, which can be added, removed
 * and reset. One change is saved at a time, each computed from the state the last one returned.
 */
export default function ShortcutsSettings() {
  const { t, i18n } = useTranslation();
  const dispatch = useAppDispatch();
  const resolved = useAppSelector(selectResolvedShortcuts);
  const [pending, setPending] = useState(false);
  const [focusRequest, setFocusRequest] = useState<string | null>(null);
  const [captureTarget, setCaptureTarget] = useState<ShortcutRef | null>(null);
  const [resetConfirm, setResetConfirm] = useState<{
    ref: ShortcutRef;
    patch: ShortcutsPatch;
    holders: ShortcutRef[];
  } | null>(null);
  const [isResetAllOpen, setIsResetAllOpen] = useState(false);

  // Runs once the controls are enabled again, since a disabled button cannot take focus.
  useEffect(() => {
    if (!pending && focusRequest !== null) {
      document.getElementById(focusRequest)?.focus();
      setFocusRequest(null);
    }
  }, [pending, focusRequest]);

  const apply = async (patch: ShortcutsPatch, focusAfter: (saved: boolean) => string) => {
    setPending(true);
    const result = await dispatch(updateSettings({ key: "shortcuts", value: patch }));
    setPending(false);
    setFocusRequest(focusAfter(updateSettings.fulfilled.match(result)));
  };

  const remove = (ref: ShortcutRef, index: number) => {
    const list = listOf(resolved, ref);
    const patch = removeBindingPatch(resolved, ref, list[index]);
    if (!patch) {
      return;
    }
    void apply(patch, (saved) => {
      if (!saved || index < list.length - 1) {
        return shortcutControlId(ref, index);
      }
      return index > 0 ? shortcutControlId(ref, index - 1) : shortcutControlId(ref);
    });
  };

  const reset = (ref: ShortcutRef) => {
    const patch = resetCommandPatch(resolved, ref);
    const holders = holdersIn(patch, ref);
    if (holders.length > 0) {
      setResetConfirm({ ref, patch, holders });
    } else {
      void apply(patch, () => shortcutControlId(ref));
    }
  };

  const isAllDefault = SHORTCUT_GROUPS.flatMap(refsOf).every((ref) => isDefault(resolved, ref));

  return (
    <SettingsPanel
      title={t("settings.shortcuts.title")}
      action={
        <Button
          variant="outlined"
          size="small"
          disabled={pending || isAllDefault}
          onClick={() => setIsResetAllOpen(true)}
        >
          {t("settings.shortcuts.reset-all")}
        </Button>
      }
    >
      {SHORTCUT_GROUPS.map((group) => (
        <List key={group.id} aria-labelledby={`shortcuts-group-${group.id}`}>
          <ListSubheader disableSticky color="primary">
            <span id={`shortcuts-group-${group.id}`}>
              {t(`settings.shortcuts.groups.${group.id}`)}
            </span>
            {(group.id === "sidePane" || group.id === "global") && (
              <Typography component="span" variant="caption" color="text.secondary" sx={{ ml: 2 }}>
                {t(`settings.shortcuts.group-notes.${group.id}`)}
              </Typography>
            )}
          </ListSubheader>
          {refsOf(group).map((ref, index) => (
            <Fragment key={ref.command}>
              {index > 0 && <Divider />}
              <ShortcutRow
                shortcut={ref}
                bindings={listOf(resolved, ref)}
                isDefault={isDefault(resolved, ref)}
                disabled={pending}
                onAdd={() => setCaptureTarget(ref)}
                onRemove={(i) => remove(ref, i)}
                onReset={() => reset(ref)}
              />
            </Fragment>
          ))}
        </List>
      ))}
      {captureTarget && (
        <ShortcutCaptureDialog
          target={captureTarget}
          resolved={resolved}
          onSave={(patch) => {
            setCaptureTarget(null);
            void apply(patch, () => shortcutControlId(captureTarget));
          }}
          onCancel={() => setCaptureTarget(null)}
        />
      )}
      {resetConfirm && (
        <ConfirmDialog
          open
          title={t("settings.shortcuts.reset-dialog.title", {
            command: commandLabel(t, resetConfirm.ref.command),
          })}
          description={t("settings.shortcuts.reset-dialog.description", {
            commands: commandList(t, i18n.language, resetConfirm.holders),
          })}
          confirmLabel={t("settings.shortcuts.reset-dialog.confirm")}
          onConfirm={() => {
            setResetConfirm(null);
            void apply(resetConfirm.patch, () => shortcutControlId(resetConfirm.ref));
          }}
          onCancel={() => setResetConfirm(null)}
        />
      )}
      <ConfirmDialog
        open={isResetAllOpen}
        title={t("settings.shortcuts.reset-all-dialog.title")}
        description={t("settings.shortcuts.reset-all-dialog.description")}
        confirmLabel={t("settings.shortcuts.reset-all-dialog.confirm")}
        onConfirm={() => {
          setIsResetAllOpen(false);
          void apply(RESET_ALL_PATCH, () => shortcutControlId(FIRST_ROW));
        }}
        onCancel={() => setIsResetAllOpen(false)}
      />
    </SettingsPanel>
  );
}
