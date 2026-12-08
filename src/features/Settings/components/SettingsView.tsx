import { Box, Tab, Tabs } from "@mui/material";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { error } from "@tauri-apps/plugin-log";
import React, { type JSX, useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import TabPanel from "../../../components/ui/TabPanel/TabPanel";
import { wasSettingsOpenedByKeyboard } from "../../../utils/WindowOpener";
import { isTopDocumentRoot } from "../../BookReader/input/guards";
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

  const tabs: { id: string; label: string; panel: JSX.Element }[] = [
    { id: "general", label: t("settings.general.tab-name"), panel: <GeneralSettings /> },
    { id: "bookshelf", label: t("settings.bookshelf.tab-name"), panel: <BookshelfSettings /> },
    {
      id: "file-navigator",
      label: t("settings.file-navigator.tab-name"),
      panel: <FileNavigatorSettings />,
    },
    { id: "reader", label: t("settings.reader.tab-name"), panel: <ReaderSettings /> },
    { id: "shortcuts", label: t("settings.shortcuts.tab-name"), panel: <ShortcutsSettings /> },
    { id: "rendering", label: t("settings.rendering.tab-name"), panel: <RenderingSettings /> },
    { id: "developer", label: t("settings.developer.tab-name"), panel: <DeveloperSettings /> },
    { id: "about", label: t("settings.about.tab-name"), panel: <AboutPage /> },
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
        sx={{ borderRight: 2, borderColor: "divider" }}
      >
        {tabs.map((tab, index) => (
          <Tab
            key={tab.id}
            id={`settings-tab-${index}`}
            aria-controls={`settings-tabpanel-${index}`}
            label={tab.label}
          />
        ))}
      </Tabs>
      <Box
        sx={{
          padding: "12px",
          width: "100%",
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
            sx={{ minWidth: "650px" }}
          >
            {tab.panel}
          </TabPanel>
        ))}
      </Box>
    </Box>
  );
}
