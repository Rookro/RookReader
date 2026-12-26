import FolderOutlined from "@mui/icons-material/FolderOutlined";
import HomeOutlined from "@mui/icons-material/HomeOutlined";
import { Box, IconButton, TextField } from "@mui/material";
import { homeDir } from "@tauri-apps/api/path";
import { open } from "@tauri-apps/plugin-dialog";
import { error } from "@tauri-apps/plugin-log";
import { type ChangeEvent, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAppDispatch, useAppSelector } from "../../../../../store/store";
import { toFullPath } from "../../../../../utils/PathUtils";
import { registerPendingEdit } from "../../../pendingEdits";
import { updateSettings } from "../../../slice";
import SettingRow from "../../ui/SettingRow";

/**
 * Home directory setting component.
 */
export default function HomeDirSetting() {
  const { t } = useTranslation();
  const fileNavigatorSettings = useAppSelector((store) => store.settings.fileNavigator);
  const dispatch = useAppDispatch();
  const [homeDirPath, setHomeDirPath] = useState<string>(fileNavigatorSettings.homeDirectory);
  const [draft, setDraft] = useState<string>(fileNavigatorSettings.homeDirectory);
  const [isRefused, setIsRefused] = useState(false);
  // Whether the field was edited since the last commit, so a refused path is not pending again.
  const dirtyRef = useRef(false);
  const [shownHomeDir, setShownHomeDir] = useState(fileNavigatorSettings.homeDirectory);
  if (fileNavigatorSettings.homeDirectory !== shownHomeDir) {
    setShownHomeDir(fileNavigatorSettings.homeDirectory);
    setIsRefused(false);
    if (fileNavigatorSettings.homeDirectory) setHomeDirPath(fileNavigatorSettings.homeDirectory);
  }
  const inputRef = useRef<HTMLInputElement>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: mounted once
  useEffect(() => {
    if (homeDirPath.length < 1) {
      (async () => {
        const dir = await homeDir();
        setHomeDirPath(dir);
      })();
    }
  }, []);

  useEffect(() => {
    setDraft(homeDirPath);
  }, [homeDirPath]);

  /** Shows the saved path in place of whatever was typed. */
  const showSavedPath = useCallback((path: string) => {
    setHomeDirPath(path);
    setDraft(path);
    setIsRefused(false);
  }, []);

  const handleFolderClicked = useCallback(
    async (_e: React.MouseEvent<HTMLButtonElement>) => {
      try {
        const directory = await open({
          multiple: false,
          directory: true,
        });
        if (!directory) {
          return;
        }
        showSavedPath(directory);
        await dispatch(
          updateSettings({ key: "fileNavigator", value: { homeDirectory: directory } }),
        );
      } catch (e) {
        error(`${e}`);
      }
    },
    [dispatch, showSavedPath],
  );

  const savePath = async (typed: string) => {
    const path = await toFullPath(typed);
    // Edited meanwhile: that edit is committed on its own.
    if (dirtyRef.current) {
      return;
    }
    if (path === null) {
      setIsRefused(true);
      return;
    }
    showSavedPath(path);
    if (path !== homeDirPath) {
      dispatch(updateSettings({ key: "fileNavigator", value: { homeDirectory: path } }));
    }
  };

  /** Saves or refuses what was typed since the last commit; returns whether there was any. */
  const commitDraft = (): boolean => {
    if (!dirtyRef.current) {
      return false;
    }
    dirtyRef.current = false;
    if (draft === homeDirPath || draft.trim() === "") {
      showSavedPath(homeDirPath);
      return draft !== homeDirPath;
    }
    void savePath(draft);
    return true;
  };

  const commitDraftRef = useRef(commitDraft);
  useLayoutEffect(() => {
    commitDraftRef.current = commitDraft;
  });

  useEffect(() => {
    const input = inputRef.current;
    return input ? registerPendingEdit(input, () => commitDraftRef.current()) : undefined;
  }, []);

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    commitDraft();
  };

  const handleChange = useCallback((e: ChangeEvent<HTMLInputElement>) => {
    dirtyRef.current = true;
    setDraft(e.target.value);
  }, []);

  const handleContextMenu = useCallback((e: React.MouseEvent<HTMLElement>) => {
    e.stopPropagation();
  }, []);

  return (
    <SettingRow
      icon={<HomeOutlined />}
      primaryText={t("settings.file-navigator.home-directory-title")}
      fillWidth
    >
      {({ labelId }) => (
        <>
          <Box
            component="form"
            onSubmit={handleSubmit}
            sx={{ flex: 1, minWidth: 0, marginRight: "4px" }}
          >
            <TextField
              variant="standard"
              name="path"
              inputRef={inputRef}
              value={draft}
              onChange={handleChange}
              onContextMenu={handleContextMenu}
              onBlur={commitDraft}
              error={isRefused}
              helperText={
                isRefused &&
                t("error-message.settings.full-path-required", {
                  field: t("settings.file-navigator.home-directory-title"),
                })
              }
              size="small"
              fullWidth
              // The field's description is left to MUI, which refers to the helper text.
              slotProps={{ htmlInput: { "aria-labelledby": labelId } }}
            />
          </Box>
          <IconButton
            size="small"
            aria-label={t("settings.file-navigator.choose-home-directory")}
            onClick={handleFolderClicked}
          >
            <FolderOutlined />
          </IconButton>
        </>
      )}
    </SettingRow>
  );
}
