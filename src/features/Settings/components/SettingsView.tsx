import CodeOutlined from "@mui/icons-material/CodeOutlined";
import FolderOutlined from "@mui/icons-material/FolderOutlined";
import InfoOutlined from "@mui/icons-material/InfoOutlined";
import KeyboardOutlined from "@mui/icons-material/KeyboardOutlined";
import MenuBookOutlined from "@mui/icons-material/MenuBookOutlined";
import SettingsOutlined from "@mui/icons-material/SettingsOutlined";
import SpeedOutlined from "@mui/icons-material/SpeedOutlined";
import { Box, Tab, Tabs } from "@mui/material";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { error } from "@tauri-apps/plugin-log";
import React, { type JSX, useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import BookshelfIcon from "../../../components/ui/BookshelfIcon";
import TabPanel from "../../../components/ui/TabPanel/TabPanel";
import { isTopDocumentRoot } from "../../../input/guards";
import { wasSettingsOpenedByKeyboard } from "../../../utils/WindowOpener";
import { useSettingsWindowKeys } from "../hooks/useSettingsWindowKeys";
import AboutPage from "./AboutPage/AboutPage";
import BookshelfSettings from "./BookshelfSettings/BookshelfSettings";
import DeveloperSettings from "./DeveloperSettings/DeveloperSettings";
import FileNavigatorSettings from "./FileNavigatorSettings/FileNavigatorSettings";
import GeneralSettings from "./GeneralSettings/GeneralSettings";
import ReaderSettings from "./ReaderSettings/ReaderSettings";
import RenderingSettings from "./RenderingSettings/RenderingSettings";
import ShortcutsSettings from "./ShortcutsSettings/ShortcutsSettings";

/**
 * Settings page component.
 */
export default function SettingsView() {
  const { t } = useTranslation();
  const [value, setValue] = React.useState(0);
  const valueRef = useRef(value);
  const pendingTabFocusRef = useRef(false);

  useLayoutEffect(() => {
    valueRef.current = value;
  }, [value]);

  const focusTab = useCallback((index: number, focusVisible?: boolean) => {
    document
      .getElementById(`settings-tab-${index}`)
      ?.focus(focusVisible === undefined ? undefined : { focusVisible });
  }, []);

  const focusSelectedTab = useCallback(
    (focusVisible?: boolean) => {
      focusTab(valueRef.current, focusVisible);
    },
    [focusTab],
  );

  useEffect(() => {
    // A fresh window would otherwise show the keyboard highlight even when opened with the mouse.
    focusSelectedTab(wasSettingsOpenedByKeyboard(window.location.hash));
  }, [focusSelectedTab]);

  useEffect(() => {
    if (pendingTabFocusRef.current) {
      pendingTabFocusRef.current = false;
      focusTab(value);
    }
  }, [value, focusTab]);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void getCurrentWindow()
      .onFocusChanged(({ payload }) => {
        if (disposed) {
          return;
        }
        if (payload && (!document.activeElement || isTopDocumentRoot(document.activeElement))) {
          focusSelectedTab(false);
        }
      })
      .then((fn) => {
        if (disposed) {
          fn();
        } else {
          unlisten = fn;
        }
      })
      .catch((e) => {
        error(`Failed to listen for settings window focus changes: ${e}`);
      });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [focusSelectedTab]);

  const handleChange = useCallback((_event: React.SyntheticEvent, newValue: number) => {
    setValue(newValue);
  }, []);

  const tabs: { id: string; icon: JSX.Element; label: string; panel: JSX.Element }[] = [
    {
      id: "general",
      icon: <SettingsOutlined />,
      label: t("settings.general.tab-name"),
      panel: <GeneralSettings />,
    },
    {
      id: "bookshelf",
      icon: <BookshelfIcon />,
      label: t("settings.bookshelf.tab-name"),
      panel: <BookshelfSettings />,
    },
    {
      id: "file-navigator",
      icon: <FolderOutlined />,
      label: t("settings.file-navigator.tab-name"),
      panel: <FileNavigatorSettings />,
    },
    {
      id: "reader",
      icon: <MenuBookOutlined />,
      label: t("settings.reader.tab-name"),
      panel: <ReaderSettings />,
    },
    {
      id: "shortcuts",
      icon: <KeyboardOutlined />,
      label: t("settings.shortcuts.tab-name"),
      panel: <ShortcutsSettings />,
    },
    {
      id: "rendering",
      icon: <SpeedOutlined />,
      label: t("settings.rendering.tab-name"),
      panel: <RenderingSettings />,
    },
    {
      id: "developer",
      icon: <CodeOutlined />,
      label: t("settings.developer.tab-name"),
      panel: <DeveloperSettings />,
    },
    {
      id: "about",
      icon: <InfoOutlined />,
      label: t("settings.about.tab-name"),
      panel: <AboutPage />,
    },
  ];

  const tabCount = tabs.length;
  const stepTab = useCallback(
    (step: 1 | -1) => {
      pendingTabFocusRef.current = true;
      setValue((v) => (v + step + tabCount) % tabCount);
    },
    [tabCount],
  );
  useSettingsWindowKeys(stepTab);

  return (
    <Box
      sx={{
        display: "flex",
        width: "100%",
        height: "100%",
      }}
      data-testid="settings-container"
    >
      <Tabs
        orientation="vertical"
        variant="scrollable"
        selectionFollowsFocus
        value={value}
        onChange={handleChange}
        aria-label={t("settings.tabs-label")}
        sx={{ flexShrink: 0, borderRight: 2, borderColor: "divider" }}
      >
        {tabs.map((tab, index) => (
          <Tab
            key={tab.id}
            id={`settings-tab-${index}`}
            aria-controls={`settings-tabpanel-${index}`}
            icon={tab.icon}
            iconPosition="start"
            label={tab.label}
            sx={{
              justifyContent: "flex-start",
              // With an icon MUI makes a tab 72 px high.
              minHeight: 48,
              maxWidth: "none",
              textTransform: "none",
              whiteSpace: "nowrap",
              "& > .MuiTab-icon": { marginRight: 1.5, fontSize: 20 },
            }}
          />
        ))}
      </Tabs>
      <Box
        sx={{
          padding: "12px",
          flex: 1,
          minWidth: 0,
          height: "100%",
          overflow: "auto",
          bgcolor: (theme) => theme.palette.background.default,
        }}
      >
        {tabs.map((tab, index) => (
          <TabPanel
            value={value}
            index={index}
            key={tab.id}
            id={`settings-tabpanel-${index}`}
            role="tabpanel"
            aria-labelledby={`settings-tab-${index}`}
          >
            {tab.panel}
          </TabPanel>
        ))}
      </Box>
    </Box>
  );
}
