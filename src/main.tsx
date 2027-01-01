import { Channel } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { error } from "@tauri-apps/plugin-log";
import { platform } from "@tauri-apps/plugin-os";
import React from "react";
import ReactDOM from "react-dom/client";
import { Provider } from "react-redux";
import { createHashRouter, RouterProvider } from "react-router";
import App from "./App";
import { api } from "./bindings/api";
import { events } from "./bindings/bindings";
import WindowErrorBoundary from "./components/ui/ErrorBoundary/WindowErrorBoundary";
import { lookUpLastBook, startMainWindow, waitForLastBook } from "./features/MainView/startup";
import { loadAllSettings } from "./features/Settings/settingsStore";
import SettingsApp from "./SettingsApp";
import { createStore } from "./store/store";
import { installFocusVisibleShim } from "./utils/focusVisibleShim";
import { suppressNativeContextMenu } from "./utils/nativeContextMenu";
import { setPerfLogging } from "./utils/perf";
import "./i18n/config";
import "allotment/dist/style.css";

const router = createHashRouter([
  {
    path: "/",
    element: (
      <WindowErrorBoundary name="main window">
        <App />
      </WindowErrorBoundary>
    ),
  },
  {
    path: "/settings",
    element: (
      <WindowErrorBoundary name="settings window">
        <SettingsApp />
      </WindowErrorBoundary>
    ),
  },
]);

suppressNativeContextMenu(document);

const rootElement = document.getElementById("root");
if (!rootElement) {
  error("Failed to find the root element");
  throw new Error("Failed to find the root element");
}

const initializeAndRender = async () => {
  try {
    // Load the WDIO frontend bridge and expose the typed E2E helper only in E2E builds.
    // `VITE_E2E` is set by `wdio.conf.ts` onPrepare and `scripts/screenshots/capture.ts`;
    // in normal builds this branch is tree-shaken away, so neither `@wdio/tauri-plugin`
    // nor `window.__ROOKREADER_E2E__` ships to production.
    if (import.meta.env.VITE_E2E === "true") {
      await import("@wdio/tauri-plugin");
      window.__ROOKREADER_E2E__ = { api, events, Channel };
    }

    const windowLabel = getCurrentWindow().label;
    const lastBook = lookUpLastBook(windowLabel);
    const settings = await loadAllSettings();
    await waitForLastBook(lastBook, settings);
    setPerfLogging(settings.general.log.level);

    // WebKitGTK hides the keyboard highlight after a mouse click.
    if (platform() === "linux") {
      installFocusVisibleShim();
    }

    const preloadedState = {
      settings,
      view: {
        activeView: settings.startup.initialView,
        enteredByKeyboard: false,
        isFullscreen: false,
        isOverlayPanelOpen: false,
      },
    };

    const store = createStore(preloadedState);
    startMainWindow(store, windowLabel, lastBook);

    ReactDOM.createRoot(rootElement).render(
      <React.StrictMode>
        <Provider store={store}>
          <RouterProvider router={router} />
        </Provider>
      </React.StrictMode>,
    );
  } catch (err) {
    error(`Failed to initialize app: ${err}`);
  }
};

initializeAndRender();
