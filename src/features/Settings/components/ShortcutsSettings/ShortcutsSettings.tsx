import { Button, Divider, List, ListSubheader, Typography } from "@mui/material";
import { Fragment, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import ConfirmDialog from "../../../../components/ui/ConfirmDialog";
import { useAppDispatch, useAppSelector } from "../../../../store/store";
import type { ShortcutScope, ShortcutsPatch } from "../../../../types/AppSettings";
import { selectResolvedShortcuts } from "../../../Shortcuts/selectors";
import {
  type CommandOf,
  isDefault,
  RESET_ALL_PATCH,
  removeBindingPatch,
  resetCommandPatch,
  type ShortcutRef,
} from "../../../Shortcuts/shortcuts";
import { updateSettings } from "../../slice";
import SettingsPanel from "../SettingsPanel";
import ShortcutCaptureDialog from "./ShortcutCaptureDialog";
import ShortcutRow, { shortcutControlId } from "./ShortcutRow";
import { commandLabel, commandList } from "./shortcutLabels";

type Group = {
  [S in ShortcutScope]: {
    id: "pageTurning" | S;
    scope: S;
    commands: readonly CommandOf<S>[];
  };
}[ShortcutScope];

const GROUPS: readonly Group[] = [
  {
    id: "pageTurning",
    scope: "reader",
    commands: ["pageLeft", "pageRight", "nextPage", "previousPage", "firstPage", "lastPage"],
  },
  {
    id: "reader",
    scope: "reader",
    commands: [
      "toggleSpread",
      "shiftSpread",
      "toggleDirection",
      "toggleBookmark",
      "toggleSidePane",
      "historyBack",
      "historyForward",
      "toggleLoupe",
    ],
  },
  {
    id: "sidePane",
    scope: "sidePane",
    commands: [
      "returnToReader",
      "nextSidePanel",
      "previousSidePanel",
      "fileNavigatorParentFolder",
      "fileNavigatorHome",
      "fileNavigatorBack",
      "fileNavigatorForward",
      "fileNavigatorRefresh",
      "fileNavigatorFocusPath",
    ],
  },
  { id: "bookshelf", scope: "bookshelf", commands: ["focusSearch", "goToReadingBook"] },
  {
    id: "global",
    scope: "global",
    commands: ["toggleReaderBookshelf", "openSettings", "nextArea", "previousArea"],
  },
  {
    id: "settingsWindow",
    scope: "settingsWindow",
    commands: ["nextTab", "previousTab", "close", "closeNow"],
  },
];

const FIRST_ROW: ShortcutRef = { scope: GROUPS[0].scope, command: GROUPS[0].commands[0] };

const refsOf = (group: Group): ShortcutRef[] =>
  group.commands.map((command) => ({ scope: group.scope, command }));

const sameRef = (a: ShortcutRef, b: ShortcutRef): boolean =>
  a.scope === b.scope && a.command === b.command;

// The commands a patch changes besides `ref`: those that lose an input to it.
const holdersIn = (patch: ShortcutsPatch, ref: ShortcutRef): ShortcutRef[] =>
  Object.entries(patch).flatMap(([scope, commands]) =>
    Object.keys(commands ?? {})
      .map((command) => ({ scope: scope as ShortcutScope, command }))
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

  const listOf = (ref: ShortcutRef): readonly string[] =>
    (resolved[ref.scope] as Readonly<Record<string, readonly string[]>>)[ref.command];

  const remove = (ref: ShortcutRef, index: number) => {
    const list = listOf(ref);
    void apply(removeBindingPatch(resolved, ref, list[index]), (saved) => {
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

  const isAllDefault = GROUPS.flatMap(refsOf).every((ref) => isDefault(resolved, ref));

  return (
    <SettingsPanel
      title={t("settings.shortcuts.title")}
      action={
        <Button
          variant="outlined"
          disabled={pending || isAllDefault}
          onClick={() => setIsResetAllOpen(true)}
        >
          {t("settings.shortcuts.reset-all")}
        </Button>
      }
    >
      {GROUPS.map((group) => (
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
                bindings={listOf(ref)}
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
