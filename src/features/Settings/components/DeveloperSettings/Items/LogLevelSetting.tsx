import FilterListOutlined from "@mui/icons-material/FilterListOutlined";
import FolderOpen from "@mui/icons-material/FolderOpen";
import SourceOutlined from "@mui/icons-material/SourceOutlined";
import type { SelectChangeEvent } from "@mui/material";
import { IconButton, MenuItem, TextField } from "@mui/material";
import { appLogDir } from "@tauri-apps/api/path";
import { openPath } from "@tauri-apps/plugin-opener";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAppDispatch, useAppSelector } from "../../../../../store/store";
import type { LogLevel } from "../../../../../types/AppSettings";
import { updateSettings } from "../../../slice";
import SelectSettingItem from "../../ui/SelectSettingItem";
import SettingRow from "../../ui/SettingRow";

/**
 * Log setting component.
 */
export default function LogLevelSetting() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const generalSettings = useAppSelector((state) => state.settings.general);
  const [logDir, setLogDir] = useState<string>("");

  const handleFolderClicked = useCallback(async (_e: React.MouseEvent<HTMLButtonElement>) => {
    await openPath(await appLogDir());
  }, []);

  useEffect(() => {
    const initLogLevelSettingsView = async () => {
      const logDirPath = await appLogDir();
      setLogDir(logDirPath);
    };
    initLogLevelSettingsView();
  }, []);

  const handleLogLevelChanged = useCallback(
    async (e: SelectChangeEvent) => {
      await dispatch(
        updateSettings({ key: "general", value: { log: { level: e.target.value as LogLevel } } }),
      );
    },
    [dispatch],
  );

  return (
    <>
      <SettingRow
        icon={<SourceOutlined />}
        primaryText={t("settings.developer.log.log-directory")}
        fillWidth
      >
        {({ labelId }) => (
          <>
            <TextField
              variant="standard"
              value={logDir}
              size="small"
              slotProps={{
                input: { readOnly: true },
                htmlInput: { "aria-labelledby": labelId },
              }}
              sx={{ flex: 1, minWidth: 0, marginRight: "4px" }}
            />
            <IconButton
              size="small"
              aria-label={t("error-screen.open-log-folder")}
              onClick={handleFolderClicked}
            >
              <FolderOpen />
            </IconButton>
          </>
        )}
      </SettingRow>
      <SelectSettingItem
        icon={<FilterListOutlined />}
        primaryText={t("settings.developer.log.log-level.title")}
        secondaryText={t("settings.developer.log.log-level.description")}
        value={generalSettings.log.level}
        onChange={handleLogLevelChanged}
      >
        <MenuItem value="trace">{t("settings.developer.log.log-level.trace")}</MenuItem>
        <MenuItem value="debug">{t("settings.developer.log.log-level.debug")}</MenuItem>
        <MenuItem value="info">{t("settings.developer.log.log-level.info")}</MenuItem>
        <MenuItem value="warn">{t("settings.developer.log.log-level.warn")}</MenuItem>
        <MenuItem value="error">{t("settings.developer.log.log-level.error")}</MenuItem>
      </SelectSettingItem>
    </>
  );
}
