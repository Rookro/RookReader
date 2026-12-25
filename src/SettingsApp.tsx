import { Box, CssBaseline, ThemeProvider } from "@mui/material";
import ErrorNotifier from "./components/ui/ErrorNotifier";
import NotificationProvider from "./components/ui/Notification/NotificationContext";
import SettingsView from "./features/Settings/components/SettingsView";
import { useSettingsChange } from "./features/Settings/hooks/useSettingsChange";
import { useAppTheme } from "./hooks/useAppTheme";
import { useWindowBackground } from "./hooks/useWindowBackground";

export default function SettingsApp() {
  const theme = useAppTheme();
  useWindowBackground(theme.palette.background.paper);
  // Each window has its own Redux store; keep this window in sync with settings
  // changed in other windows (e.g. the main window) via the backend's broadcast.
  useSettingsChange();

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <NotificationProvider>
        <ErrorNotifier />
        <Box
          sx={{
            width: "100vw",
            height: "100vh",
            bgcolor: (theme) => theme.palette.background.paper,
          }}
        >
          <SettingsView />
        </Box>
      </NotificationProvider>
    </ThemeProvider>
  );
}
