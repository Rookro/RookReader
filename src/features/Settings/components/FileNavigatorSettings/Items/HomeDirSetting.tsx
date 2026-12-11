import FolderOutlined from "@mui/icons-material/FolderOutlined";
import HomeOutlined from "@mui/icons-material/HomeOutlined";
import { Box, IconButton, ListItem, ListItemIcon, ListItemText, TextField } from "@mui/material";
import { homeDir } from "@tauri-apps/api/path";
import { open } from "@tauri-apps/plugin-dialog";
import { error } from "@tauri-apps/plugin-log";
import { type ChangeEvent, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAppDispatch, useAppSelector } from "../../../../../store/store";
import { registerPendingEdit } from "../../../pendingEdits";
import { updateSettings } from "../../../slice";

/**
 * Home directory setting component.
 */
export default function HomeDirSetting() {
  const { t } = useTranslation();
  const fileNavigatorSettings = useAppSelector((store) => store.settings.fileNavigator);
  const dispatch = useAppDispatch();
  const [homeDirPath, setHomeDirPath] = useState<string>(fileNavigatorSettings.homeDirectory);
  const [draft, setDraft] = useState<string>(fileNavigatorSettings.homeDirectory);
  const [shownHomeDir, setShownHomeDir] = useState(fileNavigatorSettings.homeDirectory);
  if (fileNavigatorSettings.homeDirectory !== shownHomeDir) {
    setShownHomeDir(fileNavigatorSettings.homeDirectory);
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
        setHomeDirPath(directory);
        await dispatch(
          updateSettings({ key: "fileNavigator", value: { homeDirectory: directory } }),
        );
      } catch (e) {
        error(`${e}`);
      }
    },
    [dispatch],
  );

  const savePath = useCallback(
    (inputPath: string) => {
      if (inputPath && inputPath !== homeDirPath) {
        setHomeDirPath(inputPath);
        dispatch(updateSettings({ key: "fileNavigator", value: { homeDirectory: inputPath } }));
      }
    },
    [dispatch, homeDirPath],
  );

  const draftRef = useRef(draft);
  const homeDirPathRef = useRef(homeDirPath);
  const savePathRef = useRef(savePath);

  useLayoutEffect(() => {
    draftRef.current = draft;
    homeDirPathRef.current = homeDirPath;
    savePathRef.current = savePath;
  }, [draft, homeDirPath, savePath]);

  useEffect(() => {
    const input = inputRef.current;
    if (!input) {
      return;
    }
    return registerPendingEdit(input, () => {
      const currentDraft = draftRef.current;
      const currentSaved = homeDirPathRef.current;
      if (currentDraft === currentSaved) {
        return false;
      }
      if (!currentDraft) {
        draftRef.current = currentSaved;
        setDraft(currentSaved);
        return true;
      }
      homeDirPathRef.current = currentDraft;
      savePathRef.current(currentDraft);
      return true;
    });
  }, []);

  const formAction = useCallback(
    async (formData: FormData) => {
      const inputPath = formData.get("path")?.toString();
      if (inputPath) {
        savePath(inputPath);
      } else {
        setDraft(homeDirPath);
      }
    },
    [savePath, homeDirPath],
  );

  const handleChange = useCallback((e: ChangeEvent<HTMLInputElement>) => {
    setDraft(e.target.value);
  }, []);

  const handleBlur = useCallback((e: React.FocusEvent<HTMLInputElement>) => {
    e.currentTarget.form?.requestSubmit();
  }, []);

  const handleContextMenu = useCallback((e: React.MouseEvent<HTMLElement>) => {
    e.stopPropagation();
  }, []);

  return (
    <ListItem>
      <ListItemIcon>
        <HomeOutlined />
      </ListItemIcon>
      <ListItemText primary={t("settings.file-navigator.home-directory-title")} />
      <Box component="form" action={formAction} sx={{ flexGrow: 1 }}>
        <TextField
          variant="standard"
          name="path"
          inputRef={inputRef}
          value={draft}
          onChange={handleChange}
          onContextMenu={handleContextMenu}
          onBlur={handleBlur}
          size="small"
          sx={{
            width: "80%",
            marginLeft: "4px",
            marginRight: "4px",
          }}
        />
      </Box>
      <IconButton size="small" onClick={handleFolderClicked}>
        <FolderOutlined />
      </IconButton>
    </ListItem>
  );
}
