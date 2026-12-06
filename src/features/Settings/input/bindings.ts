import type { Binding } from "../../BookReader/input/bindings";

/** An action of the settings window's own keys. */
export type SettingsWindowAction = "nextTab" | "previousTab" | "close" | "closeNow";

/** The settings window's key bindings. */
export const SETTINGS_WINDOW_BINDINGS: readonly Binding<SettingsWindowAction>[] = [
  { combo: "Ctrl+Tab", action: "nextTab" },
  { combo: "Ctrl+Shift+Tab", action: "previousTab" },
  { combo: "Escape", action: "close" },
  { combo: "Ctrl+W", action: "closeNow" },
];
