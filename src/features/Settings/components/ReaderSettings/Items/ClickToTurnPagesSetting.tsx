import MouseOutlined from "@mui/icons-material/MouseOutlined";
import { MenuItem, type SelectChangeEvent } from "@mui/material";
import { debug } from "@tauri-apps/plugin-log";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import ConfirmDialog from "../../../../../components/ui/ConfirmDialog";
import { useAppDispatch, useAppSelector } from "../../../../../store/store";
import { selectResolvedShortcuts } from "../../../../Shortcuts/selectors";
import {
  applyClickPresetPatch,
  CLICK_PRESETS,
  type ClickPreset,
  clickPresetOf,
} from "../../../../Shortcuts/shortcuts";
import { updateSettings } from "../../../slice";
import SelectSettingItem from "../../ui/SelectSettingItem";

const isPreset = (value: unknown): value is ClickPreset =>
  typeof value === "string" && Object.hasOwn(CLICK_PRESETS, value);

/**
 * Click to turn pages setting component.
 *
 * A preset over the reader's click shortcuts: it shows the mode they match, or Custom, and
 * choosing a mode rewrites their unmodified clicks. Leaving Custom asks first.
 */
export default function ClickToTurnPagesSetting() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const resolved = useAppSelector(selectResolvedShortcuts);
  const [confirmTarget, setConfirmTarget] = useState<ClickPreset | null>(null);
  const preset = clickPresetOf(resolved);

  const apply = async (value: ClickPreset) => {
    debug(`"click to turn pages" preset changed to ${value}`);
    await dispatch(
      updateSettings({ key: "shortcuts", value: applyClickPresetPatch(resolved, value) }),
    );
  };

  const handleChange = (e: SelectChangeEvent<unknown>) => {
    const value = e.target.value;
    if (!isPreset(value)) {
      return;
    }
    if (preset === "custom") {
      setConfirmTarget(value);
    } else {
      void apply(value);
    }
  };

  return (
    <>
      <SelectSettingItem
        icon={<MouseOutlined />}
        primaryText={t("settings.reader.click-to-turn-pages.title")}
        secondaryText={t("settings.reader.click-to-turn-pages.description")}
        value={preset}
        onChange={handleChange}
      >
        <MenuItem value="anywhere">{t("settings.reader.click-to-turn-pages.anywhere")}</MenuItem>
        <MenuItem value="bySide">{t("settings.reader.click-to-turn-pages.bySide")}</MenuItem>
        {preset === "custom" && (
          <MenuItem value="custom" disabled>
            {t("settings.reader.click-to-turn-pages.custom")}
          </MenuItem>
        )}
      </SelectSettingItem>
      <ConfirmDialog
        open={confirmTarget !== null}
        title={t("settings.reader.click-to-turn-pages.confirm-title")}
        description={t("settings.reader.click-to-turn-pages.confirm-description")}
        confirmLabel={t("settings.reader.click-to-turn-pages.confirm")}
        onConfirm={() => {
          if (confirmTarget) {
            void apply(confirmTarget);
          }
          setConfirmTarget(null);
        }}
        onCancel={() => setConfirmTarget(null)}
      />
    </>
  );
}
